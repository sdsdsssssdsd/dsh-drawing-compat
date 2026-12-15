#!/usr/bin/env node
// On-demand evidence for the DEFAULT Typora-exact Mermaid branch.
// This invokes the real local Typora exporter once per gallery category and
// validates a fresh, non-empty PNG. It is intentionally not part of npm test:
// a full run takes several minutes and requires the local Typora setup.
// Usage: node scripts/validate-typora-matrix.mjs [--out out/typora-matrix] [--id venn]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderDrawing } from '../packages/cli/src/render.js'
import { resolveTyporaSetup } from '../packages/cli/src/typora.js'
import { CASES } from './validate-mermaid-matrix.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const arg = (name, fallback = '') => {
  const at = process.argv.indexOf(name)
  return at >= 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback
}
const outDir = path.resolve(root, arg('--out', 'out/typora-matrix'))
const only = arg('--id')
const selected = only ? CASES.filter((item) => item.id === only) : CASES
if (selected.length === 0) throw new Error(`Unknown --id ${only}; expected one of ${CASES.map((item) => item.id).join(', ')}`)
fs.mkdirSync(outDir, { recursive: true })
const setup = resolveTyporaSetup()
const available = Boolean(setup.available)
if (!available) console.error('Typora exporter not found; set DRAWING_COMPAT_TYPORA_ROOT or DRAWING_COMPAT_TYPORA_EXPORTER.')

const rows = []
let passed = 0
for (const [position, item] of selected.entries()) {
  const index = CASES.findIndex((entry) => entry.id === item.id) + 1
  const base = `${String(index).padStart(2, '0')}-${item.id}`
  const input = path.join(outDir, `${base}.mmd`)
  fs.writeFileSync(input, item.source + '\n', 'utf8')
  const row = {
    id: item.id,
    ok: false,
    expectedType: item.type,
    placeholder: item.id === 'info',
    externalRenderer: item.id === 'zenuml',
    source: `${base}.mmd`,
  }
  const started = Date.now()
  try {
    if (!available) throw new Error('Typora exporter unavailable')
    const rendered = await renderDrawing({
      input,
      to: 'png',
      renderer: 'typora',
      outDir,
      timeoutMs: Number(arg('--timeout-ms', '120000')),
    })
    const primary = rendered.artifacts?.find((artifact) => artifact.role === 'primary')
    if (!primary?.path) throw new Error('Receipt did not include a primary artifact')
    const png = fs.readFileSync(primary.path)
    const signature = png.subarray(0, 8).toString('hex')
    const width = png.length >= 24 ? png.readUInt32BE(16) : 0
    const height = png.length >= 24 ? png.readUInt32BE(20) : 0
    const valid = rendered.ok === true
      && rendered.engine === 'typora'
      && rendered.renderer === 'typora-exact'
      && signature === '89504e470d0a1a0a'
      && width > 0 && height > 0
    if (!valid) throw new Error('Expected a non-empty PNG from typora-exact')
    Object.assign(row, {
      ok: true,
      diagramType: rendered.diagrams?.[0]?.diagramType,
      renderer: rendered.renderer,
      primary: path.relative(outDir, primary.path),
      bytes: png.length,
      width,
      height,
      degraded: rendered.degraded === true,
      warnings: rendered.warnings || [],
      artifacts: rendered.artifacts.map((artifact) => artifact.role),
    })
    passed++
    console.log(`PASS ${base.padEnd(20)} type=${String(row.diagramType).padEnd(15)} ${width}x${height} ${png.length} bytes`)
  } catch (error) {
    row.error = { code: error?.code || 'ERROR', message: String(error?.message || error) }
    console.log(`FAIL ${base.padEnd(20)} ${row.error.code}: ${row.error.message.slice(0, 500)}`)
  }
  row.ms = Date.now() - started
  rows.push(row)
  // Incremental receipt: a long local run leaves usable progress on disk.
  fs.writeFileSync(path.join(outDir, 'typora-matrix.receipt.json'), JSON.stringify({
    ok: false, complete: false, engine: 'typora', renderer: 'typora-exact', theme: 'github.css',
    total: selected.length, passed, failed: rows.length - passed, rows,
  }, null, 2) + '\n', 'utf8')
}

const receipt = {
  ok: available && passed === selected.length,
  complete: true,
  engine: 'typora',
  renderer: 'typora-exact',
  format: 'png',
  pngScale: 2,
  theme: 'github.css',
  total: selected.length,
  passed,
  failed: selected.length - passed,
  notes: [
    'Each passing row is a fresh PNG from the same local Typora exporter used by the Typora menu, with non-white ink verified by the compatibility layer.',
    'info is a diagnostic placeholder that only prints the Mermaid version; its row is accepted as degraded=true because the upstream exporter returns exit 1 for the valid 1892-byte PNG.',
    'This explicit typora-exact matrix records honest upstream gaps: mindmap is a pure-white PNG from the standalone exporter (auto mode falls back to portable Mermaid), and zenuml needs the external renderer bundled with the Typora editor rather than this exporter.',
  ],
  rows,
}
fs.writeFileSync(path.join(outDir, 'typora-matrix.receipt.json'), JSON.stringify(receipt, null, 2) + '\n', 'utf8')
console.log(`\nTypora-exact PNG: ${passed}/${selected.length} passed -> ${path.relative(root, outDir)}`)
process.exitCode = receipt.ok ? 0 : 1
