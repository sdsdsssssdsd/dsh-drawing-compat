import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { DrawingCompatError } from './errors.js'
import { extractMermaidBlocks } from './detect.js'

const execFileAsync = promisify(execFile)
const MARKDOWN_EXT = new Set(['.md', '.markdown', '.mdown', '.mkd'])
const SUPPORTED = new Set(['png', 'pdf', 'html'])

function existingFile(file) {
  try {
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

function registryTyporaExe() {
  if (process.platform !== 'win32') return ''
  try {
    const out = execFileSync('reg.exe', [
      'query',
      'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\Typora.exe',
      '/ve',
    ], { encoding: 'utf8', windowsHide: true, timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] })
    const m = out.match(/REG_SZ\s+(.+?)\s*$/m)
    return m ? m[1].trim() : ''
  } catch {
    return ''
  }
}

function resourceCandidates(env) {
  const out = []
  const add = (value) => {
    if (!value) return
    const resolved = path.resolve(value)
    if (!out.includes(resolved)) out.push(resolved)
  }
  if (env.TYPORA_HOME) add(path.join(env.TYPORA_HOME, 'resources'))
  if (process.platform === 'win32') {
    const exe = registryTyporaExe()
    if (exe) add(path.join(path.dirname(exe), 'resources'))
    const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Programs') : '']
    for (const root of roots) if (root) add(path.join(root, 'Typora', 'resources'))
  } else if (process.platform === 'darwin') {
    add('/Applications/Typora.app/Contents/Resources')
  } else {
    add('/opt/Typora/resources')
    add('/usr/share/typora/resources')
  }
  return out
}

/**
 * Locate this machine's Typora exporter. The custom menu is the source of
 * truth: read its ROOT constant rather than guessing or copying its Python
 * implementation into this package.
 */
export function resolveTyporaSetup(env = process.env) {
  let root = ''
  let resourcesDir = ''
  let exporter = ''
  const explicitRoot = String(env.DRAWING_COMPAT_TYPORA_ROOT || '').trim()
  const explicitExporter = String(env.DRAWING_COMPAT_TYPORA_EXPORTER || '').trim()
  if (explicitExporter) {
    exporter = path.resolve(explicitExporter)
    root = path.dirname(exporter)
  } else if (explicitRoot) {
    root = path.resolve(explicitRoot)
    exporter = path.join(root, 'export_html_pdf.py')
  } else {
    for (const resources of resourceCandidates(env)) {
      const menu = path.join(resources, 'mermaid-export-menu.js')
      if (!existingFile(menu)) continue
      try {
        const text = fs.readFileSync(menu, 'utf8')
        const match = text.match(/var\s+ROOT\s*=\s*"((?:\\.|[^"])*)"/)
        if (!match) continue
        root = path.resolve(JSON.parse(`"${match[1]}"`))
        resourcesDir = resources
        exporter = path.join(root, 'export_html_pdf.py')
        if (existingFile(exporter)) break
      } catch {
        // Try the next installed Typora location.
      }
    }
  }
  const python = String(env.DRAWING_COMPAT_PYTHON || env.PYTHON || 'python').trim() || 'python'
  return {
    available: Boolean(exporter && existingFile(exporter)),
    root,
    exporter,
    resourcesDir,
    menuPath: resourcesDir ? path.join(resourcesDir, 'mermaid-export-menu.js') : '',
    python,
    theme: 'github.css',
    pngScale: 2,
  }
}

function configuredRenderer(options) {
  const value = String(options.renderer || process.env.DRAWING_COMPAT_RENDERER || 'auto').toLowerCase()
  if (!['auto', 'typora', 'portable'].includes(value)) {
    throw new DrawingCompatError('UNSUPPORTED_RENDERER', `不支持的 Mermaid 渲染器 "${value}"；可用：auto, typora, portable`)
  }
  return value
}

export { configuredRenderer }

function readManifest(file) {
  try {
    return fs.readFileSync(file)
  } catch {
    return Buffer.alloc(0)
  }
}

function appendedManifestRows(before, after) {
  if (after.length <= before.length) return []
  if (before.length && !after.subarray(0, before.length).equals(before)) return []
  return after.subarray(before.length).toString('utf8').split(/\r?\n/u).filter(Boolean).map((line) => line.split('\t')).filter((cols) => cols.length >= 4)
}

function pngDimensions(file) {
  try {
    const buffer = fs.readFileSync(file)
    if (buffer.length < 24 || !buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return {}
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
  } catch {
    return {}
  }
}

async function pngInkBounds(file, python) {
  const program = [
    'import json,sys',
    'from PIL import Image,ImageChops',
    'im=Image.open(sys.argv[1]).convert("RGB")',
    'bbox=ImageChops.difference(im,Image.new("RGB",im.size,"white")).getbbox()',
    'print(json.dumps({"width":im.width,"height":im.height,"inkBounds":bbox}))',
  ].join('\n')
  try {
    const result = await execFileAsync(python, ['-c', program, file], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 20000,
      maxBuffer: 1024 * 1024,
    })
    return JSON.parse(String(result.stdout || '').trim().split(/\r?\n/u).at(-1))
  } catch (error) {
    throw new DrawingCompatError('TYPORA_PNG_INSPECTION_FAILED', `Typora 导出后无法检查 PNG 是否含可见内容：${String(error?.message || error)}`, {
      python,
      file,
      stderr: String(error?.stderr || '').slice(-2000),
    })
  }
}

function freshArtifacts(dir, prefix, ext) {
  try {
    return fs.readdirSync(dir).filter((name) => name.startsWith(prefix) && name.toLowerCase().endsWith(ext)).map((name) => path.join(dir, name))
  } catch {
    return []
  }
}

export function diagramKind(source) {
  const line = source.split(/\r?\n/u).map((s) => s.trim()).find((s) => s && !s.startsWith('%%'))
  if (!line) return 'mermaid'
  if (/^flowchart-elk\b/i.test(line)) return 'flowchart-elk'
  if (/^flowchart\b|^graph\b/i.test(line)) return 'flowchart'
  if (/^sequenceDiagram\b/i.test(line)) return 'sequence'
  if (/^classDiagram/i.test(line)) return 'class'
  if (/^stateDiagram/i.test(line)) return 'state'
  if (/^erDiagram/i.test(line)) return 'er'
  if (/^(?:mindmap|timeline|kanban|pie|quadrantChart|gitGraph|journey|gantt|requirementDiagram|sankey-beta|xychart-beta|block-beta|packet-beta|architecture-beta|radar-beta|treemap-beta|C4)/i.test(line)) return line.split(/\s+/u)[0]
  const newer = line.match(/^(venn|ishikawa|eventmodeling|swimlane|agentflow|info|zenuml)(?:-beta)?\b/i)
  if (newer) return newer[1].toLowerCase()
  return 'mermaid'
}

function validateIndex(raw, total) {
  const index = raw === undefined || raw === null || raw === '' ? 1 : Number(raw)
  if (!Number.isInteger(index) || index < 1 || index > total) {
    throw new DrawingCompatError('DIAGRAM_INDEX_OUT_OF_RANGE', `图序号 ${String(raw)} 超出范围；该输入有 ${String(total)} 幅 Mermaid 图，--index 从 1 开始`)
  }
  return index
}

async function runExporter(setup, markdownPath, index, to, outDir, timeoutMs) {
  const args = [setup.exporter, markdownPath, '--only', to, '--index', String(index), '--out-dir', outDir]
  try {
    const result = await execFileAsync(setup.python, args, {
      cwd: setup.root || path.dirname(setup.exporter),
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
      encoding: 'utf8',
      windowsHide: true,
      timeout: timeoutMs,
      maxBuffer: 8 * 1024 * 1024,
    })
    return { stdout: String(result.stdout || ''), stderr: String(result.stderr || '') }
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new DrawingCompatError('TYPORA_PYTHON_NOT_FOUND', `找不到运行 Typora 导出器所需的 Python：${setup.python}`, { python: setup.python, exporter: setup.exporter })
    }
    const timedOut = error?.killed === true || error?.code === 'ETIMEDOUT'
    throw new DrawingCompatError(timedOut ? 'TYPORA_EXPORT_TIMEOUT' : 'TYPORA_EXPORT_FAILED', timedOut ? `Typora 导出超时（${String(timeoutMs)} ms）` : `Typora 导出失败：${String(error?.message || error)}`, {
      exporter: setup.exporter,
      python: setup.python,
      exitCode: typeof error?.code === 'number' ? error.code : null,
      stdout: String(error?.stdout || '').slice(-4000),
      stderr: String(error?.stderr || '').slice(-4000),
    })
  }
}

/**
 * Mermaid branch with exact local Typora parity. Do not reimplement any
 * typography here: invoke the same exporter that Typora's editor menu calls.
 */
export async function renderMermaidWithTypora(options, setup, inputAbs, warnings = []) {
  const ext = path.extname(inputAbs).toLowerCase()
  const text = fs.readFileSync(inputAbs, 'utf8')
  const markdown = MARKDOWN_EXT.has(ext)
  const blocks = markdown
    ? extractMermaidBlocks(text)
    : [{ source: text.replace(/^\uFEFF/u, '').trim(), startLine: 1 }]
  if (blocks.length === 0) throw new DrawingCompatError('NO_MERMAID_BLOCK', '没有找到可渲染的 Mermaid 代码块')
  for (const block of blocks) if (!block.source) throw new DrawingCompatError('MERMAID_BLOCK_EMPTY', 'Mermaid 源内容为空')
  const index = validateIndex(options.index ?? options.diagramIndex, blocks.length)

  let to = String(options.to || '').toLowerCase()
  if (!to) {
    const inferred = options.out ? path.extname(String(options.out)).toLowerCase().replace(/^\./u, '') : ''
    to = ['png', 'pdf', 'html'].includes(inferred) ? inferred : 'png'
  }
  if (to === 'svg') {
    throw new DrawingCompatError('TYPORA_FORMAT_UNSUPPORTED', '本机 Typora 菜单仅导出 PNG（2×）、PDF、HTML，不导出独立 SVG。要保持与 Typora 同源，请使用 png/pdf/html；需要旧便携 SVG 分支请显式传 renderer=portable。')
  }
  if (!SUPPORTED.has(to)) throw new DrawingCompatError('UNSUPPORTED_OUTPUT', `Typora 同源导出不支持 "${to}"；可用：png, pdf, html`)
  if (options.scale !== undefined && options.scale !== '' && Number(options.scale) !== 2) {
    throw new DrawingCompatError('TYPORA_FIXED_SCALE', `Typora 的 PNG 固定为 2× 设备像素；不能改为 ${String(options.scale)}。需要自定义缩放请显式传 renderer=portable。`)
  }
  if (options.theme !== undefined && options.theme !== '' && !['typora', 'github', 'github.css'].includes(String(options.theme).toLowerCase())) {
    warnings.push(`Typora 同源渲染固定使用本机 github.css；已忽略 theme=${String(options.theme)}。自定义主题请显式传 renderer=portable。`)
  }

  const inputDir = path.dirname(inputAbs)
  let outDir = ''
  if (options.outDir) outDir = path.resolve(String(options.outDir))
  else if (options.out) {
    const raw = String(options.out)
    const resolved = path.resolve(raw)
    const dirLike = /[\\/]$/u.test(raw) || !path.extname(raw) || (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory())
    if (!dirLike) {
      throw new DrawingCompatError('OUTPUT_PATH_MUST_BE_DIRECTORY', `Typora 模式以目录为输出根（和 Typora 的 --out-dir 相同），不接受单文件路径 --out ${raw}。请用 --out-dir <目录>，或改 renderer=portable。`)
    }
    outDir = resolved
  } else outDir = path.join(inputDir, 'mermaid-export')
  fs.mkdirSync(outDir, { recursive: true })

  let stagedDir = ''
  let markdownPath = inputAbs
  if (!markdown) {
    stagedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drawing-compat-typora-'))
    markdownPath = path.join(stagedDir, `${path.parse(inputAbs).name}.md`)
    const heading = options.title ? String(options.title).replace(/[\r\n]+/gu, ' ') : path.parse(inputAbs).name
    fs.writeFileSync(markdownPath, `# ${heading}\n\n\`\`\`mermaid\n${blocks[0].source}\n\`\`\`\n`, 'utf8')
  } else if (options.title) {
    warnings.push('Markdown 输入的标题取自文档本身；Typora 同源导出忽略 title 覆盖。')
  }

  const manifest = path.join(outDir, '_manifest.tsv')
  const beforeManifest = readManifest(manifest)
  const stem = path.parse(markdownPath).name
  const beforePng = new Set(freshArtifacts(path.join(outDir, 'png'), stem, '.png'))
  const beforePdf = new Set(freshArtifacts(outDir, stem, '.pdf'))
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 180000
  let exporterExitCode = 0
  let partialExportError = null
  const selected = blocks[index - 1]
  const selectedKind = diagramKind(selected.source)
  if (selectedKind === 'zenuml') {
    throw new DrawingCompatError('TYPORA_ZENUML_UNAVAILABLE', 'ZenUML 依赖 Typora 编辑器外带的渲染器；本机自定义菜单调用的独立导出器没有加载它，实测退出码为 0 但 PNG 为纯白。兼容层不把这个结果算作成功；请在 Typora 编辑器内使用其 ZenUML 渲染，或改用其他图类。', { diagramType: selectedKind })
  }
  try {
    let stdout = ''
    let stderr = ''
    try {
      ;({ stdout, stderr } = await runExporter(setup, markdownPath, index, to, outDir, timeoutMs))
    } catch (error) {
      // Typora's `info` is a tiny version placeholder, not a business
      // diagram. The upstream exporter creates a valid PNG and then rejects
      // it with exit 1 because its cropped file is under 3000 bytes. Keep the
      // upstream untouched; accept only this narrow, explicitly degraded
      // case after confirming a fresh, structurally valid PNG is present.
      const canPromotePlaceholder = error?.code === 'TYPORA_EXPORT_FAILED'
        && error?.details?.exitCode === 1
        && to === 'png'
        && selectedKind === 'info'
      if (!canPromotePlaceholder) throw error
      stdout = error.details.stdout || ''
      stderr = error.details.stderr || ''
      exporterExitCode = 1
      partialExportError = error
    }
    const rows = appendedManifestRows(beforeManifest, readManifest(manifest)).filter((cols) => cols[1] === to)
    let primaryPath = ''
    if (to === 'html') primaryPath = path.join(outDir, `${stem}.html`)
    else if (rows.length) primaryPath = path.resolve(rows.at(-1).at(-1))
    if (!primaryPath || !existingFile(primaryPath)) {
      const parent = to === 'png' ? path.join(outDir, 'png') : outDir
      const before = to === 'png' ? beforePng : beforePdf
      const fresh = freshArtifacts(parent, stem, `.${to}`).filter((p) => !before.has(p))
      fresh.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
      primaryPath = fresh[0] || primaryPath
    }
    if (!primaryPath || !existingFile(primaryPath) || fs.statSync(primaryPath).size === 0) {
      if (partialExportError) throw partialExportError
      throw new DrawingCompatError('TYPORA_OUTPUT_MISSING', `Typora 导出器退出 0，但未找到预期的 ${to.toUpperCase()} 产物`, { outDir, stem, to, stdout: stdout.slice(-3000), stderr: stderr.slice(-3000) })
    }

    const dimensions = to === 'png' ? pngDimensions(primaryPath) : {}
    if (partialExportError) {
      if (!dimensions.width || !dimensions.height) throw partialExportError
      warnings.push('info 是 Mermaid 的版本占位诊断，不是业务图。Typora 同源导出器写出了有效的小尺寸 PNG，但因裁切文件小于其 3000 字节阈值返回 exit 1；已接收本轮新生成的结构有效占位图并标记 degraded=true。需要真实可编辑图时请改用实际图类。')
    }
    if (to === 'png') {
      const inspected = await pngInkBounds(primaryPath, setup.python)
      if (!inspected.inkBounds) {
        throw new DrawingCompatError('TYPORA_BLANK_OUTPUT', `Typora 独立导出器返回了纯白 PNG（${String(dimensions.width)}×${String(dimensions.height)}），不能作为成功图交付；diagramType=${selectedKind}。`, {
          primaryPath,
          ...dimensions,
          diagramType: selectedKind,
          exporterExitCode,
          stdout: stdout.slice(-3000),
          stderr: stderr.slice(-3000),
        })
      }
    }

    const htmlPath = path.join(outDir, `${stem}.html`)
    const artifacts = [{ path: primaryPath, role: 'primary', bytes: fs.statSync(primaryPath).size }]
    if (to !== 'html' && existingFile(htmlPath)) artifacts.push({ path: htmlPath, role: 'html', bytes: fs.statSync(htmlPath).size })
    artifacts.push({ path: inputAbs, role: 'source', editable: true, bytes: fs.statSync(inputAbs).size })
    return {
      ok: true,
      ...(partialExportError ? { degraded: true } : {}),
      engine: 'typora',
      renderer: 'typora-exact',
      branch: 'mermaid',
      kind: 'mermaid',
      format: to,
      editable: true,
      vector: to === 'pdf' || to === 'html',
      primaryPath,
      artifacts,
      theme: 'typora:github.css',
      title: options.title || path.parse(inputAbs).name,
      diagrams: [{
        index,
        count: blocks.length,
        ...dimensions,
        diagramType: selectedKind,
        sourceLines: selected.source.split(/\r?\n/u).length,
        startLine: selected.startLine || null,
      }],
      outputDir: outDir,
      typora: {
        sameExporterAsTyporaMenu: true,
        exporter: setup.exporter,
        python: setup.python,
        root: setup.root,
        theme: 'github.css',
        pngScale: 2,
        exporterExitCode,
        index,
        outDir,
      },
      warnings,
      note: `已由本机 Typora 的同一导出器渲染（github.css、${to === 'png' ? 'PNG 2×、' : ''}第 ${String(index)}/${String(blocks.length)} 幅）；目录命名遵循 Typora：${outDir}。`,
    }
  } finally {
    if (stagedDir) fs.rmSync(stagedDir, { recursive: true, force: true })
  }
}
