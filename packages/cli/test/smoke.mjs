#!/usr/bin/env node
// Fast end-to-end smoke: local environment + one real vector render.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../../..')
const bin = path.join(root, 'packages', 'cli', 'bin', 'drawing-compat.mjs')

function run(args) {
  const r = spawnSync(process.execPath, [bin, ...args], { cwd: root, encoding: 'utf8' })
  if (r.status !== 0) {
    console.error(r.stdout)
    console.error(r.stderr)
    throw new Error(`CLI failed (${r.status}): drawing-compat ${args.join(' ')}`)
  }
  return r.stdout
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drawing-compat-smoke-'))
try {
  const doctor = JSON.parse(run(['doctor', '--json']))
  if (!doctor.ok || !doctor.mermaid?.bytes || !doctor.browser?.available) throw new Error('doctor reported missing Mermaid runtime or browser')
  let render
  if (doctor.mermaidBackend === 'typora-exact') {
    const input = path.join(dir, 'flow.mmd')
    fs.copyFileSync(path.join(root, 'examples', 'flow.mmd'), input)
    render = JSON.parse(run(['render', input, '--json']))
    if (!render.ok || render.branch !== 'mermaid' || render.renderer !== 'typora-exact' || !render.editable) throw new Error('unexpected Typora render result')
    const expectedDir = path.join(dir, 'mermaid-export', 'png')
    if (path.dirname(render.primaryPath) !== expectedDir || !/^flow@2x(?:-v\d+)?\.png$/u.test(path.basename(render.primaryPath))) throw new Error(`Typora directory contract mismatch: ${render.primaryPath}`)
    const png = fs.readFileSync(render.primaryPath)
    if (!png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) throw new Error('rendered file is not PNG')
    if (!fs.existsSync(path.join(dir, 'mermaid-export', 'flow.html'))) throw new Error('Typora HTML export missing')
    console.log(JSON.stringify({ ok: true, smoke: 'drawing-compat', mermaidBackend: doctor.mermaidBackend, png: { bytes: png.length, width: png.readUInt32BE(16), height: png.readUInt32BE(20) }, artifacts: render.artifacts.length, relayReachable: doctor.relay?.ok ?? false }, null, 2))
  } else {
    const out = path.join(dir, 'flow.svg')
    render = JSON.parse(run(['render', 'examples/flow.mmd', '--to', 'svg', '--out', out, '--title', '绘图兼容层路由', '--json']))
    if (!render.ok || render.branch !== 'mermaid' || !render.editable) throw new Error('unexpected portable render result')
    const bytes = fs.statSync(out).size
    if (bytes < 1000) throw new Error('portable SVG is empty')
    console.log(JSON.stringify({ ok: true, smoke: 'drawing-compat', mermaidBackend: doctor.mermaidBackend, vector: { bytes, width: render.diagrams?.[0]?.width, height: render.diagrams?.[0]?.height }, artifacts: render.artifacts.length, relayReachable: doctor.relay?.ok ?? false }, null, 2))
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}
