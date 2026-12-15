import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderDrawing } from '../src/render.js'
import { DrawingCompatError } from '../src/errors.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const examples = path.resolve(here, '../../../examples')
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'drawing-compat-render-'))
}

test('mermaid unified branch: SVG + HTML + editable source, multi-diagram collection', async () => {
  const dir = tempDir()
  try {
    const input = path.join(dir, 'collection.md')
    fs.writeFileSync(input, [
      '# collection',
      '```mermaid',
      'flowchart LR',
      '  A[输入] --> B[渲染]',
      '```',
      '```mermaid',
      'sequenceDiagram',
      '  participant U as 用户',
      '  participant R as drawing-compat',
      '  U->>R: 画流程图',
      '  R-->>U: SVG',
      '```',
    ].join('\n'))
    const out = path.join(dir, 'collection.svg')
    const r = await renderDrawing({ input, out, renderer: 'portable', theme: 'paper', title: '集合测试', timeoutMs: 30000 })
    assert.equal(r.ok, true)
    assert.equal(r.branch, 'mermaid')
    assert.equal(r.format, 'svg')
    assert.equal(r.editable, true)
    assert.equal(r.vector, true)
    // A collection always uses numbered siblings; the first diagram is primary.
    assert.equal(r.primaryPath, path.join(dir, 'collection-01.svg'))
    assert.equal(r.diagrams.length, 2)
    assert.equal(r.diagrams[0].diagramType, 'flowchart-v2')
    assert.match(r.diagrams[1].diagramType, /sequence/i)
    assert.deepEqual(r.artifacts.map((a) => a.role), ['primary', 'svg', 'html', 'source', 'source'])
    for (const artifact of r.artifacts) assert.ok(fs.statSync(artifact.path).size > 0)
    assert.match(fs.readFileSync(r.primaryPath, 'utf8'), /<svg[\s>]/)
    assert.ok(fs.existsSync(path.join(dir, 'collection-02.svg')))
    assert.ok(fs.existsSync(path.join(dir, 'collection-01.mmd')))
    assert.ok(fs.existsSync(path.join(dir, 'collection.html')))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('mermaid → PNG keeps editable vector sibling and PNG magic + dimensions', async () => {
  const dir = tempDir()
  try {
    const out = path.join(dir, 'flow-preview.png')
    const r = await renderDrawing({ input: path.join(examples, 'flow.mmd'), to: 'png', out, renderer: 'portable', title: '绘图兼容层路由', timeoutMs: 30000, scale: 1 })
    assert.equal(r.format, 'png')
    assert.equal(r.primaryPath, out)
    assert.equal(r.vector, false)
    assert.equal(r.editable, true)
    assert.equal(fs.readFileSync(out).subarray(0, 8).equals(PNG_MAGIC), true)
    const png = fs.readFileSync(out)
    const width = png.readUInt32BE(16)
    const height = png.readUInt32BE(20)
    assert.ok(width > 500 && height > 150, `unexpected PNG dimensions ${width}x${height}`)
    assert.ok(r.artifacts.some((a) => a.role === 'svg' && a.path.endsWith('.svg')))
    assert.ok(r.artifacts.some((a) => a.role === 'source' && a.path.endsWith('.mmd')))
    assert.ok(r.artifacts.some((a) => a.role === 'html'))
    const html = fs.readFileSync(r.artifacts.find((a) => a.role === 'html').path, 'utf8')
    assert.match(html, /<details class="source"/)
    const vector = fs.readFileSync(r.artifacts.find((a) => a.role === 'svg').path, 'utf8')
    assert.match(vector, /<svg[\s>]/)
    assert.match(vector, /绘图兼容层|drawing/i)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('mermaid → PDF starts with %PDF and keeps source + SVG', async () => {
  const dir = tempDir()
  try {
    const out = path.join(dir, 'flow.pdf')
    const r = await renderDrawing({ input: path.join(examples, 'flow.mmd'), to: 'pdf', out, renderer: 'portable', timeoutMs: 30000 })
    assert.equal(r.format, 'pdf')
    assert.equal(r.editable, true)
    assert.equal(fs.readFileSync(out).subarray(0, 5).toString('ascii'), '%PDF-')
    assert.ok(fs.statSync(out).size > 5000)
    assert.ok(r.artifacts.some((a) => a.role === 'source'))
    assert.ok(r.artifacts.some((a) => a.role === 'html'))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('HTML branch: editable HTML copy, selector PNG, PDF, and explicit SVG refusal', async () => {
  const dir = tempDir()
  try {
    const input = path.join(dir, 'infographic.html')
    fs.writeFileSync(input, `<!doctype html><html><head><meta charset="utf-8"><style>
      body{margin:0;background:#fff;font-family:"Microsoft YaHei",sans-serif} main{padding:36px;width:860px;background:#f4f7fb} h1{color:#173a6a}
    </style></head><body><main id="board"><h1>HTML 信息图分支</h1><p>离线页面 · 可编辑源 · 可截图 / PDF</p></main></body></html>`)
    const htmlCopy = path.join(dir, 'copy.html')
    const a = await renderDrawing({ input, to: 'html', out: htmlCopy })
    assert.equal(a.branch, 'html')
    assert.equal(a.editable, true)
    assert.equal(a.primaryPath, htmlCopy)
    assert.equal(fs.readFileSync(htmlCopy, 'utf8'), fs.readFileSync(input, 'utf8'))

    const pngOut = path.join(dir, 'board.png')
    const b = await renderDrawing({ input, to: 'png', out: pngOut, selector: '#board', width: 1000, height: 700, scale: 1, timeoutMs: 30000 })
    assert.equal(b.format, 'png')
    assert.equal(b.editable, false)
    assert.equal(b.selector, '#board')
    assert.deepEqual(b.viewport, { width: 1000, height: 700, deviceScaleFactor: 1 })
    assert.equal(fs.readFileSync(pngOut).subarray(0, 8).equals(PNG_MAGIC), true)
    const width = fs.readFileSync(pngOut).readUInt32BE(16)
    assert.ok(width >= 860 && width <= 960, `selector PNG width should follow the 860px board, got ${width}`)

    const pdfOut = path.join(dir, 'board.pdf')
    const c = await renderDrawing({ input, to: 'pdf', out: pdfOut, timeoutMs: 30000 })
    assert.equal(c.format, 'pdf')
    assert.equal(c.vector, true)
    assert.equal(fs.readFileSync(pdfOut).subarray(0, 5).toString('ascii'), '%PDF-')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('errors: missing file, no Mermaid fence, mismatched extension are typed', async () => {
  await assert.rejects(() => renderDrawing({ input: 'Z:/definitely-missing.mmd' }), (e) => e instanceof DrawingCompatError && e.code === 'FILE_NOT_FOUND')
  const dir = tempDir()
  try {
    const plain = path.join(dir, 'plain.md')
    fs.writeFileSync(plain, '# no diagrams here')
    await assert.rejects(() => renderDrawing({ input: plain }), (e) => e.code === 'NO_MERMAID_BLOCK')
    const badOut = path.join(dir, 'wrong.pdf')
    await assert.rejects(() => renderDrawing({ input: path.join(examples, 'flow.mmd'), to: 'png', out: badOut, renderer: 'portable' }), (e) => e.code === 'OUTPUT_FORMAT_MISMATCH')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
