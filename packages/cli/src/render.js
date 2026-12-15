import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { DrawingCompatError, asDrawingCompatError } from './errors.js'
import { classifyInput, extractMermaidBlocks } from './detect.js'
import { resolveTheme } from './themes.js'
import { launchBrowser, renderMermaidBlocks } from './browser.js'
import { buildDiagramHtml, serializeSvgDocument } from './html.js'
import { relayRender } from './relay.js'
import { configuredRenderer, resolveTyporaSetup, renderMermaidWithTypora } from './typora.js'

const OUTPUT_EXT = { png: '.png', svg: '.svg', pdf: '.pdf', html: '.html' }

function slugify(value) {
  const s = String(value || 'diagram').normalize('NFKC').replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/gu, '')
  return s || 'diagram'
}

function inferToFromOut(out) {
  if (!out) return ''
  const ext = path.extname(out).toLowerCase()
  if (ext === '.png') return 'png'
  if (ext === '.svg') return 'svg'
  if (ext === '.pdf') return 'pdf'
  if (ext === '.html' || ext === '.htm') return 'html'
  return ''
}

function normalizeOutput(options, slug) {
  let to = String(options.to || '').toLowerCase()
  if (!to) to = inferToFromOut(options.out) || 'png'
  if (!OUTPUT_EXT[to]) throw new DrawingCompatError('UNSUPPORTED_OUTPUT', `不支持的输出格式 "${to}"；可用：png, svg, pdf, html`)
  let out = options.out ? path.resolve(options.out) : path.resolve('out', `${slug}${OUTPUT_EXT[to]}`)
  if (/[\\/]$/u.test(options.out || '') || (fs.existsSync(out) && fs.statSync(out).isDirectory())) {
    out = path.join(out, `${slug}${OUTPUT_EXT[to]}`)
  }
  const ext = path.extname(out).toLowerCase()
  if (!ext) out += OUTPUT_EXT[to]
  else if (to === 'html' && ext === '.htm') {
    // Keep the caller's .htm filename.
  } else if (ext !== OUTPUT_EXT[to]) {
    throw new DrawingCompatError(
      'OUTPUT_FORMAT_MISMATCH',
      `输出路径扩展名 ${ext || '(none)'} 与 --to ${to} 不一致；请让二者匹配，避免写到意外的格式。`,
    )
  }
  return { to, out }
}

function mkdirFor(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
}

async function screenshotGenerated(html, outPath, { scale = 2, timeoutMs = 30000, executablePath = '' }) {
  const browser = await launchBrowser({ executablePath, timeoutMs })
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: Number(scale) || 2,
    })
    const page = await context.newPage()
    await page.setContent(html, { waitUntil: 'load', timeout: timeoutMs })
    await page.evaluate(() => document.fonts?.ready).catch(() => {})
    const sheet = page.locator('#sheet')
    await sheet.waitFor({ state: 'visible', timeout: timeoutMs })
    mkdirFor(outPath)
    await sheet.screenshot({ path: outPath, timeout: timeoutMs, animations: 'disabled' })
  } finally {
    await browser.close().catch(() => {})
  }
}

async function pdfGenerated(html, outPath, { timeoutMs = 30000, executablePath = '' }) {
  const browser = await launchBrowser({ executablePath, timeoutMs })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    await page.setContent(html, { waitUntil: 'load', timeout: timeoutMs })
    await page.evaluate(() => document.fonts?.ready).catch(() => {})
    const dims = await page.evaluate(() => {
      const rect = document.querySelector('#sheet').getBoundingClientRect()
      return { width: Math.ceil(rect.width), height: Math.ceil(rect.height) }
    })
    const width = Math.max(64, Math.min(19200, dims.width))
    const height = Math.max(64, Math.min(19200, dims.height))
    await page.addStyleTag({ content: `@page { size: ${String(width)}px ${String(height)}px; margin: 0; }` })
    mkdirFor(outPath)
    await page.pdf({
      path: outPath,
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: '0', right: '0', bottom: '0', left: '0' },
      timeout: timeoutMs,
    })
  } finally {
    await browser.close().catch(() => {})
  }
}

function artifact(pathname, role, extra = {}) {
  return { path: pathname, role, bytes: fs.existsSync(pathname) ? fs.statSync(pathname).size : 0, ...extra }
}

async function renderMermaid(options, theme) {
  const inputAbs = path.resolve(options.input)
  const ext = path.extname(inputAbs).toLowerCase()
  const text = fs.readFileSync(inputAbs, 'utf8')
  const markdown = ['.md', '.markdown', '.mdown', '.mkd'].includes(ext)
  let blocks
  if (markdown) blocks = extractMermaidBlocks(text)
  else blocks = [{ source: text.replace(/^\uFEFF/u, '').trim(), startLine: 1 }]
  if (blocks.length === 0) throw new DrawingCompatError('NO_MERMAID_BLOCK', '没有找到可渲染的 Mermaid 代码块')
  for (const block of blocks) {
    if (!block.source) throw new DrawingCompatError('MERMAID_BLOCK_EMPTY', 'Mermaid 源内容为空')
  }
  const slug = slugify(path.parse(inputAbs).name)
  const { to, out } = normalizeOutput(options, slug)
  const title = options.title !== undefined && options.title !== '' ? String(options.title) : ''
  const { diagrams } = await renderMermaidBlocks(blocks, {
    theme,
    timeoutMs: options.timeoutMs,
    executablePath: options.executablePath,
  })
  const displayTitle = title || (markdown ? path.parse(inputAbs).name : '')
  const html = buildDiagramHtml({ diagrams, theme, title: displayTitle, includeSource: true })
  const dir = path.dirname(out)
  const stem = path.parse(out).name
  const multi = diagrams.length > 1
  const artifacts = []
  const written = new Set()
  const write = (filename, data) => {
    mkdirFor(filename)
    fs.writeFileSync(filename, data)
    written.add(path.resolve(filename))
  }

  // Editable Mermaid source stays next to rendered artifacts.
  const sourcePaths = []
  for (const [index, diagram] of diagrams.entries()) {
    let sourcePath
    if (!multi) sourcePath = path.join(dir, `${stem}.mmd`)
    else sourcePath = path.join(dir, `${stem}-${String(index + 1).padStart(2, '0')}.mmd`)
    if (path.resolve(sourcePath) === inputAbs) {
      sourcePaths.push(sourcePath)
    } else {
      const content = multi
        ? `%% drawing-compat: diagram ${String(index + 1)} of ${String(diagrams.length)}; extracted from ${path.basename(inputAbs)}\n${diagram.source}\n`
        : `${diagram.source}\n`
      write(sourcePath, content)
      sourcePaths.push(sourcePath)
    }
  }

  // SVG vectors: one exact file for a single diagram, numbered siblings for a collection.
  const svgPaths = []
  for (const [index, diagram] of diagrams.entries()) {
    let svgPath
    if (!multi) svgPath = to === 'svg' ? out : path.join(dir, `${stem}.svg`)
    else svgPath = path.join(dir, `${stem}-${String(index + 1).padStart(2, '0')}.svg`)
    write(svgPath, serializeSvgDocument(diagram.svg))
    svgPaths.push(svgPath)
  }

  let htmlPath = to === 'html' ? out : path.join(dir, `${stem}.html`)
  write(htmlPath, html)

  let primaryPath
  if (to === 'svg') primaryPath = svgPaths[0]
  else if (to === 'html') primaryPath = htmlPath
  else if (to === 'png') {
    primaryPath = out
    const rasterHtml = buildDiagramHtml({ diagrams, theme, title: displayTitle, includeSource: false })
    await screenshotGenerated(rasterHtml, primaryPath, {
      scale: options.scale,
      timeoutMs: options.timeoutMs,
      executablePath: options.executablePath,
    })
  } else if (to === 'pdf') {
    primaryPath = out
    await pdfGenerated(html, primaryPath, {
      timeoutMs: options.timeoutMs,
      executablePath: options.executablePath,
    })
  }
  artifacts.push(artifact(primaryPath, 'primary'))
  for (const p of svgPaths) if (path.resolve(p) !== path.resolve(primaryPath)) artifacts.push(artifact(p, 'svg'))
  if (path.resolve(htmlPath) !== path.resolve(primaryPath)) artifacts.push(artifact(htmlPath, 'html'))
  for (const p of sourcePaths) artifacts.push(artifact(p, 'source', { editable: true }))

  return {
    ok: true,
    engine: 'mermaid',
    branch: 'mermaid',
    kind: 'mermaid',
    format: to,
    editable: true,
    vector: to !== 'png',
    primaryPath,
    artifacts,
    theme: theme.id,
    title: title || path.parse(inputAbs).name,
    diagrams: diagrams.map((d, i) => ({
      index: i + 1,
      width: d.width,
      height: d.height,
      diagramType: d.diagramType || 'mermaid',
      sourceLines: d.sourceLines,
      startLine: d.startLine || null,
      svgPath: svgPaths[i],
    })),
    note: to === 'png'
      ? 'PNG 只是位图预览；矢量 SVG 与可编辑 Mermaid 源已同时归档，改图请改源后重跑。'
      : '渲染完成；源、矢量与 HTML 已同时归档。',
  }
}

async function renderHtml(options) {
  const inputAbs = path.resolve(options.input)
  if (!fs.existsSync(inputAbs)) throw new DrawingCompatError('FILE_NOT_FOUND', `找不到输入文件：${inputAbs}`)
  const slug = slugify(path.parse(inputAbs).name)
  let { to, out } = normalizeOutput(options, slug)
  if (to === 'svg') {
    throw new DrawingCompatError('HTML_UNSUPPORTED_SVG', 'HTML 页面本身不是单一 SVG。请输出 html / png / pdf；若要矢量源，请在页面生成阶段保留 SVG 或使用 Mermaid 分支。')
  }
  if (to === 'html') {
    mkdirFor(out)
    if (path.resolve(out) !== inputAbs) fs.copyFileSync(inputAbs, out)
    return {
      ok: true,
      engine: 'html',
      branch: 'html',
      kind: 'html',
      format: 'html',
      editable: true,
      vector: true,
      primaryPath: out,
      artifacts: [artifact(out, 'primary')],
      note: 'HTML 页面原样归档。',
    }
  }
  const width = Math.max(320, Number(options.width) || 1440)
  const height = Math.max(240, Number(options.height) || 900)
  const scale = Math.max(0.5, Math.min(4, Number(options.scale) || 2))
  const timeoutMs = Number(options.timeoutMs) || 30000
  const browser = await launchBrowser({ executablePath: options.executablePath, timeoutMs })
  try {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale })
    const page = await context.newPage()
    await page.goto(pathToFileURL(inputAbs).href, { waitUntil: 'load', timeout: timeoutMs })
    await page.waitForLoadState('networkidle', { timeout: Math.min(5000, timeoutMs) }).catch(() => {})
    await page.evaluate(() => document.fonts?.ready).catch(() => {})
    if (Number(options.waitMs) > 0) await page.waitForTimeout(Number(options.waitMs))
    mkdirFor(out)
    if (to === 'png') {
      if (options.selector) {
        const target = page.locator(String(options.selector)).first()
        await target.waitFor({ state: 'visible', timeout: timeoutMs })
        await target.screenshot({ path: out, timeout: timeoutMs, animations: 'disabled' })
      } else {
        await page.screenshot({ path: out, fullPage: true, timeout: timeoutMs, animations: 'disabled' })
      }
    } else if (to === 'pdf') {
      await page.emulateMedia({ media: 'print' }).catch(() => {})
      await page.pdf({
        path: out,
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        margin: { top: '10mm', right: '10mm', bottom: '10mm', left: '10mm' },
        timeout: timeoutMs,
      })
    }
    return {
      ok: true,
      engine: 'html',
      branch: 'html',
      kind: 'html',
      format: to,
      editable: false,
      vector: to === 'pdf',
      primaryPath: out,
      artifacts: [artifact(out, 'primary')],
      sourcePath: inputAbs,
      viewport: { width, height, deviceScaleFactor: scale },
      selector: options.selector || null,
      note: to === 'png' ? 'HTML 已渲染为位图预览；原 HTML 仍是可编辑源。' : 'HTML 已按打印样式导出为 PDF。',
    }
  } finally {
    await browser.close().catch(() => {})
  }
}

/**
 * Unified entry. All adapters return the same result shape with primaryPath,
 * artifacts, format, and an explicit editable/vector classification.
 */
export async function renderDrawing(options = {}) {
  try {
    const input = options.input ? path.resolve(String(options.input)) : ''
    let text = ''
    if (input) {
      if (!fs.existsSync(input)) throw new DrawingCompatError('FILE_NOT_FOUND', `找不到输入文件：${input}`)
      if (fs.statSync(input).isDirectory()) throw new DrawingCompatError('INPUT_IS_DIRECTORY', `输入是目录，不是文件：${input}`)
      const stat = fs.statSync(input)
      if (stat.size > 20 * 1024 * 1024) {
        const ext = path.extname(input).toLowerCase()
        if (!['.html', '.htm', '.xhtml'].includes(ext)) {
          throw new DrawingCompatError('INPUT_TOO_LARGE', `文本输入超过 20 MB：${String(stat.size)} bytes`)
        }
      } else {
        text = fs.readFileSync(input, 'utf8')
      }
    }
    const branch = classifyInput({ input, text, mode: options.mode || 'auto', prompt: options.prompt || '' })
    if (branch === 'relay') {
      const references = Array.isArray(options.references)
        ? options.references
        : (options.references ? [options.references] : [])
      return await relayRender({
        prompt: options.prompt || '',
        out: options.out || '',
        references,
        relayUrl: options.relayUrl || '',
        model: options.model || '',
        size: options.size || '',
        quality: options.quality || '',
        timeoutMs: Number(options.relayTimeoutMs) || Number(options.timeoutMs) || 300000,
      })
    }
    if (!input) throw new DrawingCompatError('INPUT_REQUIRED', 'mermaid/html 分支需要输入文件路径')
    if (branch === 'mermaid') {
      const renderer = configuredRenderer(options)
      if (renderer !== 'portable') {
        const setup = resolveTyporaSetup()
        if (setup.available) {
          try {
            return await renderMermaidWithTypora(options, setup, input, [])
          } catch (error) {
            if (renderer === 'auto' && error instanceof DrawingCompatError && error.code === 'TYPORA_BLANK_OUTPUT') {
              const portableOptions = { ...options, input }
              if (!portableOptions.out && options.outDir) {
                const to = String(options.to || 'png').toLowerCase()
                portableOptions.out = path.join(path.resolve(String(options.outDir)), `${path.parse(input).name}${OUTPUT_EXT[to] || '.png'}`)
              }
              try {
                const result = await renderMermaid(portableOptions, resolveTheme(options.theme || 'paper'))
                result.warnings = [...(result.warnings || []), `Typora 独立导出器对 ${error.details?.diagramType || '该图类'} 返回纯白 PNG；auto 模式已切换到便携 Mermaid 重新渲染，样式与 Typora 同源不同，空白 Typora 产物未作为结果交付。`]
                result.requestedRenderer = 'auto'
                result.fallback = { from: 'typora', reason: error.code, diagramType: error.details?.diagramType || '' }
                return result
              } catch {
                throw error
              }
            }
            throw error
          }
        }
        if (renderer === 'typora') {
          throw new DrawingCompatError('TYPORA_NOT_AVAILABLE', '找不到本机 Typora 的自定义导出器。请确认 Typora 的 mermaid-export-menu.js / ROOT 与 export_html_pdf.py 可用，或设置 DRAWING_COMPAT_TYPORA_ROOT；临时便携模式可显式传 renderer=portable。', { setup })
        }
        const theme = resolveTheme(options.theme || 'paper')
        const result = await renderMermaid({ ...options, input }, theme)
        result.warnings = [...(result.warnings || []), '未检测到本机 Typora 导出器，已回退到便携 Mermaid；样式与 Typora 不保证逐像素一致。']
        return result
      }
      const theme = resolveTheme(options.theme || 'paper')
      return await renderMermaid({ ...options, input }, theme)
    }
    if (branch === 'html') return await renderHtml({ ...options, input })
    throw new DrawingCompatError('UNSUPPORTED_BRANCH', `未知分支 "${branch}"；可用：mermaid, html, relay`)
  } catch (error) {
    const wrapped = asDrawingCompatError(error)
    if (!(error instanceof DrawingCompatError)) {
      wrapped.code = wrapped.code || 'RENDER_FAILED'
    }
    throw wrapped
  }
}
