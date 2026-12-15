import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { findBrowser, mermaidScriptPath } from './browser.js'
import { relayStatus } from './relay.js'
import { sniffKind, extractMermaidBlocks } from './detect.js'
import { resolveTyporaSetup } from './typora.js'

const require = createRequire(import.meta.url)

function packageVersion(name) {
  try {
    const pkgPath = require.resolve(`${name}/package.json`)
    return JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version
  } catch {
    try {
      return JSON.parse(fs.readFileSync(path.join(process.cwd(), 'node_modules', name, 'package.json'), 'utf8')).version
    } catch {
      return ''
    }
  }
}

export async function doctor({ relayUrl = '', json = false } = {}) {
  const report = {
    ok: true,
    node: process.version,
    platform: `${process.platform}-${process.arch}`,
    versions: {
      drawingCompat: packageVersion('drawing-compat') || '2.0.0',
      mermaid: packageVersion('mermaid'),
      playwrightCore: packageVersion('playwright-core'),
    },
    mermaid: { runtimePath: '', bytes: 0 },
    browser: { path: '', available: false },
    relay: {},
    typora: {},
    mermaidBackend: '',
    recommendedBranch: '',
  }
  try {
    const runtime = mermaidScriptPath()
    report.mermaid = { runtimePath: runtime, bytes: fs.statSync(runtime).size }
  } catch (error) {
    report.ok = false
    report.mermaid.error = String(error?.message || error)
  }
  try {
    report.browser = { path: findBrowser(), available: true }
  } catch (error) {
    report.ok = false
    report.browser = { path: '', available: false, error: String(error?.message || error) }
  }
  report.relay = await relayStatus({ relayUrl })
  const typora = resolveTyporaSetup()
  report.typora = {
    available: typora.available,
    root: typora.root,
    exporter: typora.exporter,
    python: typora.python,
    pngScale: 2,
    theme: 'github.css',
  }
  report.mermaidBackend = typora.available ? 'typora-exact' : 'portable'
  if (report.mermaid.bytes > 0 && report.browser.available) report.recommendedBranch = `mermaid=${report.mermaidBackend}; html=ready; relay=` + (report.relay.ok ? 'available' : 'unavailable')
  else report.recommendedBranch = 'repair-required'
  if (json) console.log(JSON.stringify(report, null, 2))
  else {
    console.log(`drawing-compat ${report.versions.drawingCompat}`)
    console.log(`  Node          ${report.node}`)
    console.log(`  Mermaid       ${report.versions.mermaid || '?'} (${report.mermaid.bytes || 0} bytes${report.mermaid.runtimePath ? `, ${report.mermaid.runtimePath}` : ''})`)
    console.log(`  playwright    ${report.versions.playwrightCore || '?'}`)
    console.log(`  Browser       ${report.browser.available ? report.browser.path : 'NOT FOUND'}`)
    console.log(`  image-relay   ${report.relay.ok ? `OK · ${report.relay.url}` : `OFFLINE · ${report.relay.url}${report.relay.error ? ' · ' + report.relay.error : ''}`}`)
    console.log(`  vector lane   ${report.mermaid.bytes > 0 && report.browser.available ? 'READY' : 'NOT READY'}`)
    console.log(`  Mermaid 默认  ${typora.available ? `Typora 同源（github.css · PNG 2×） · ${typora.exporter}` : 'portable fallback（未发现本机 Typora 导出器）'}`)
    if (typora.available) console.log(`  Typora        root=${typora.root} · python=${typora.python}`)
    console.log(`  raster lane   ${report.relay.ok ? 'READY' : 'OFFLINE (optional for vector diagrams)'}`)
  }
  return report
}

export function detect({ input, mode = 'auto', prompt = '', json = false } = {}) {
  if (!input && String(prompt || '').trim()) {
    const result = { kind: 'relay', branch: 'relay', reason: 'prompt without a diagram file' }
    if (json) console.log(JSON.stringify(result, null, 2))
    else console.log('relay (prompt given, no structured diagram file)')
    return result
  }
  const file = path.resolve(String(input || ''))
  if (!input || !fs.existsSync(file)) throw new Error(`找不到输入文件：${file}`)
  const text = fs.readFileSync(file, 'utf8')
  const kind = sniffKind(file, text)
  const mermaidBlocks = kind === 'mermaid' && !file.toLowerCase().endsWith('.mmd')
    ? extractMermaidBlocks(text).length || 1
    : 1
  const branch = mode !== 'auto' ? mode : (kind === 'markdown' ? 'unknown' : kind)
  const result = { input: file, kind, branch, mermaidBlocks }
  if (json) console.log(JSON.stringify(result, null, 2))
  else console.log(`${file}\n  kind: ${kind}\n  branch: ${branch}\n  mermaid blocks: ${String(mermaidBlocks)}`)
  return result
}
