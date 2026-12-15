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
  const out = path.join(dir, 'flow.svg')
  const render = JSON.parse(run(['render', 'examples/flow.mmd', '--to', 'svg', '--out', out, '--title', '绘图兼容层路由', '--json']))
  if (!render.ok || render.branch !== 'mermaid' || !render.editable) throw new Error('unexpected render result')
  const bytes = fs.statSync(out).size
  if (bytes < 1000) throw new Error('rendered SVG is empty')
  const svg = fs.readFileSync(out, 'utf8')
  if (!svg.includes('<svg')) throw new Error('rendered file is not SVG')
  console.log(JSON.stringify({ ok: true, smoke: 'drawing-compat', vector: { bytes, width: render.diagrams?.[0]?.width, height: render.diagrams?.[0]?.height }, artifacts: render.artifacts.length, relayReachable: doctor.relay?.ok ?? false }, null, 2))
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}
