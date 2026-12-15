import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { chromium } from 'playwright-core'
import { DrawingCompatError } from './errors.js'

const require = createRequire(import.meta.url)

export function findBrowser(explicit = '') {
  const env = process.env
  const candidates = [
    explicit,
    env.DRAWING_COMPAT_BROWSER,
    env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    env.CHROME_PATH,
  ].filter(Boolean)
  if (process.platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean)
    for (const root of roots) {
      candidates.push(
        path.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.join(root, 'Chromium', 'Application', 'chrome.exe'),
      )
    }
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    )
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge',
      '/snap/bin/chromium',
    )
  }
  try {
    const bundled = chromium.executablePath()
    if (bundled) candidates.push(bundled)
  } catch {
    // No downloaded Playwright browser is fine; a local browser is enough.
  }
  const seen = new Set()
  for (const candidate of candidates) {
    const resolved = path.resolve(candidate)
    if (seen.has(resolved)) continue
    seen.add(resolved)
    try {
      if (fs.statSync(resolved).isFile()) return resolved
    } catch {
      // Try the next candidate.
    }
  }
  throw new DrawingCompatError(
    'BROWSER_NOT_FOUND',
    '没有找到本机 Chrome / Edge / Chromium。请安装其中之一，或用 DRAWING_COMPAT_BROWSER 指定浏览器可执行文件路径。',
  )
}

export function mermaidScriptPath() {
  try {
    return require.resolve('mermaid/dist/mermaid.min.js')
  } catch {
    const pkg = require.resolve('mermaid/package.json')
    return path.join(path.dirname(pkg), 'dist', 'mermaid.min.js')
  }
}

export async function launchBrowser({ executablePath = '', timeoutMs = 30000 } = {}) {
  const executable = findBrowser(executablePath)
  try {
    return await chromium.launch({
      executablePath: executable,
      headless: true,
      timeout: timeoutMs,
      args: ['--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check'],
    })
  } catch (error) {
    throw new DrawingCompatError('BROWSER_LAUNCH_FAILED', `浏览器启动失败（${executable}）：${String(error?.message || error)}`)
  }
}

function cleanError(error) {
  const raw = String(error?.message || error || 'Mermaid 渲染失败')
  return raw
    .replace(/^Error:\s*/u, '')
    .replace(/\n\s*at\s+[\s\S]*$/u, '')
    .trim()
    .slice(0, 1600)
}

/**
 * Render one or more Mermaid sources through the same pinned official Mermaid
 * runtime. Returns standalone SVG markup with stable pixel dimensions.
 */
export async function renderMermaidBlocks(blocks, { theme, timeoutMs = 30000, executablePath = '' }) {
  if (!Array.isArray(blocks) || blocks.length === 0) {
    throw new DrawingCompatError('NO_MERMAID_BLOCK', '没有可渲染的 Mermaid 源块')
  }
  const browser = await launchBrowser({ executablePath, timeoutMs })
  const context = await browser.newContext({
    viewport: { width: 1600, height: 1200 },
    deviceScaleFactor: 1,
    colorScheme: theme.darkMode ? 'dark' : 'light',
  })
  const page = await context.newPage()
  const diagnostics = []
  page.on('pageerror', (error) => diagnostics.push(String(error?.message || error)))
  try {
    await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"><div id="host"></div></body></html>')
    await page.addScriptTag({ path: mermaidScriptPath() })
    const runtime = await page.evaluate(() => ({
      available: typeof globalThis.mermaid === 'object',
      version: globalThis.mermaid?.version || globalThis.mermaid?.versionString || '',
    }))
    if (!runtime.available) throw new DrawingCompatError('MERMAID_RUNTIME_MISSING', 'Mermaid 浏览器运行时没有加载')

    const rendered = []
    for (const [index, block] of blocks.entries()) {
      let result
      try {
        result = await page.evaluate(async ({ source, theme, index }) => {
          const mermaid = globalThis.mermaid
          const host = document.getElementById('host')
          host.replaceChildren()
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: 'strict',
            theme: theme.mermaidTheme,
            darkMode: Boolean(theme.variables?.darkMode),
            themeVariables: theme.variables,
            fontFamily: theme.variables?.fontFamily,
            flowchart: { useMaxWidth: false, htmlLabels: true, curve: 'basis' },
            sequence: { useMaxWidth: false },
            gantt: { useMaxWidth: false },
            class: { useMaxWidth: false },
            state: { useMaxWidth: false },
            er: { useMaxWidth: false },
            journey: { useMaxWidth: false },
            timeline: { useMaxWidth: false },
            mindmap: { useMaxWidth: false },
            gitGraph: { useMaxWidth: false },
            sankey: { useMaxWidth: false },
            xyChart: { useMaxWidth: false },
            block: { useMaxWidth: false },
            packet: { useMaxWidth: false },
            radar: { useMaxWidth: false },
            architecture: { useMaxWidth: false },
            kanban: { useMaxWidth: false },
          })
          let diagramType = ''
          try {
            diagramType = await mermaid.detectType(source)
          } catch {
            // Type detection is diagnostic only; parse below is authoritative.
          }
          let parsed
          try {
            parsed = await mermaid.parse(source)
          } catch (error) {
            throw new Error(String(error?.message || error))
          }
          if (parsed === false) throw new Error('Mermaid parse returned false')
          const renderId = `drawing-compat-${String(index + 1)}`
          let output
          try {
            output = await mermaid.render(renderId, source)
          } catch (error) {
            throw new Error(String(error?.message || error))
          }
          if (!output?.svg) throw new Error('Mermaid returned no SVG')
          host.innerHTML = output.svg
          const svg = host.querySelector('svg')
          if (!svg) throw new Error('Mermaid output did not contain an SVG element')
          let box = null
          try {
            box = svg.getBBox()
          } catch {
            box = null
          }
          const viewBox = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number)
          let x = 0
          let y = 0
          let width = 0
          let height = 0
          if (viewBox.length === 4 && viewBox.every(Number.isFinite) && viewBox[2] > 0 && viewBox[3] > 0) {
            ;[x, y, width, height] = viewBox
          } else if (box && box.width > 0 && box.height > 0) {
            x = box.x
            y = box.y
            width = box.width
            height = box.height
            svg.setAttribute('viewBox', `${x} ${y} ${width} ${height}`)
          }
          const pad = 2
          width = Math.max(1, Math.ceil(width + pad * 2))
          height = Math.max(1, Math.ceil(height + pad * 2))
          if ((svg.getAttribute('viewBox') || '').trim() === '') {
            svg.setAttribute('viewBox', `${x - pad} ${y - pad} ${width} ${height}`)
          } else {
            svg.setAttribute('viewBox', `${x - pad} ${y - pad} ${width} ${height}`)
          }
          svg.setAttribute('width', String(width))
          svg.setAttribute('height', String(height))
          svg.setAttribute('style', `width:${String(width)}px;height:${String(height)}px;max-width:none;display:block;`)
          svg.setAttribute('role', 'img')
          svg.setAttribute('aria-label', `Mermaid ${diagramType || 'diagram'} ${String(index + 1)}`)
          if (!svg.hasAttribute('xmlns')) svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
          return {
            svg: new XMLSerializer().serializeToString(svg),
            width,
            height,
            diagramType,
            sourceLines: source.split(/\r?\n/).length,
          }
        }, { source: block.source, theme, index })
      } catch (error) {
        const detail = cleanError(error)
        throw new DrawingCompatError(
          'MERMAID_RENDER_FAILED',
          `第 ${String(index + 1)} 个 Mermaid 图渲染失败：${detail}`,
          { blockIndex: index + 1, line: block.startLine, diagnostics },
        )
      }
      rendered.push({
        index: index + 1,
        ...result,
        source: block.source,
        startLine: block.startLine,
      })
    }
    return { runtime, diagrams: rendered, diagnostics }
  } finally {
    await browser.close().catch(() => {})
  }
}
