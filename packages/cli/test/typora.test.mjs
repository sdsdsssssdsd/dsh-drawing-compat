import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { renderDrawing } from '../src/render.js'
import { DrawingCompatError } from '../src/errors.js'
import { diagramKind, resolveTyporaSetup } from '../src/typora.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const examples = path.resolve(here, '../../../examples')
const setup = resolveTyporaSetup()
const skip = !setup.available && '本机未发现 Typora 自定义导出器；同源集成用例不适用'
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'drawing-compat-typora-test-'))
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

test('Typora同源：默认裸.mmd走mermaid-export，PNG 2×与直接调用Typora导出器逐字节一致', { skip, timeout: 120000 }, async () => {
  const dir = tempDir()
  try {
    const wrappedDir = path.join(dir, 'wrapped')
    const baselineDir = path.join(dir, 'baseline')
    fs.mkdirSync(wrappedDir)
    fs.mkdirSync(baselineDir)
    const mmd = fs.readFileSync(path.join(examples, 'flow.mmd'), 'utf8').replace(/^\uFEFF/u, '').trim()
    const input = path.join(wrappedDir, 'flow.mmd')
    fs.writeFileSync(input, fs.readFileSync(path.join(examples, 'flow.mmd')))
    const r = await renderDrawing({ input, timeoutMs: 90000 })
    assert.equal(r.ok, true)
    assert.equal(r.engine, 'typora')
    assert.equal(r.renderer, 'typora-exact')
    assert.equal(r.degraded, undefined)
    assert.equal(r.typora.exporterExitCode, 0)
    assert.equal(r.format, 'png')
    assert.equal(r.editable, true)
    assert.equal(r.vector, false)
    assert.equal(r.theme, 'typora:github.css')
    assert.equal(r.typora.sameExporterAsTyporaMenu, true)
    assert.equal(r.typora.pngScale, 2)
    assert.equal(r.outputDir, path.join(wrappedDir, 'mermaid-export'))
    assert.equal(path.dirname(r.primaryPath), path.join(wrappedDir, 'mermaid-export', 'png'))
    assert.match(path.basename(r.primaryPath), /^flow@2x(?:-v\d+)?\.png$/u)
    assert.ok(fs.readFileSync(r.primaryPath).subarray(0, 8).equals(PNG_MAGIC))
    const png = fs.readFileSync(r.primaryPath)
    assert.equal(png.readUInt32BE(16), 1760)
    assert.equal(png.readUInt32BE(20), 432)
    assert.equal(r.diagrams[0].width, 1760)
    assert.equal(r.diagrams[0].height, 432)
    assert.equal(r.diagrams[0].index, 1)
    assert.equal(r.diagrams[0].count, 1)
    assert.deepEqual(r.artifacts.map((a) => a.role), ['primary', 'html', 'source'])
    assert.ok(fs.existsSync(path.join(wrappedDir, 'mermaid-export', 'flow.html')))
    assert.ok(fs.existsSync(path.join(wrappedDir, 'mermaid-export', '_manifest.tsv')))

    // Negative control: call the local Typora exporter directly on the
    // equivalent Markdown, with the same heading/source used for the .mmd wrapper.
    const baselineMd = path.join(baselineDir, 'flow.md')
    fs.writeFileSync(baselineMd, `# flow\n\n\`\`\`mermaid\n${mmd}\n\`\`\`\n`, 'utf8')
    const baselineOut = path.join(baselineDir, 'mermaid-export')
    execFileSync(setup.python, [setup.exporter, baselineMd, '--only', 'png', '--index', '1', '--out-dir', baselineOut], {
      cwd: setup.root,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
      encoding: 'utf8',
      windowsHide: true,
      timeout: 90000,
      maxBuffer: 8 * 1024 * 1024,
    })
    const baselinePngs = fs.readdirSync(path.join(baselineOut, 'png')).filter((name) => /^flow@2x(?:-v\d+)?\.png$/u.test(name))
    assert.ok(baselinePngs.length >= 1)
    const baselinePng = path.join(baselineOut, 'png', baselinePngs.sort().at(-1))
    assert.equal(sha256(r.primaryPath), sha256(baselinePng), 'wrapper PNG 必须与 Typora 直接导出的 PNG 字节一致')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('Typora同源：Markdown --index 选择、PDF与HTML格式、固定输出目录', { skip, timeout: 180000 }, async () => {
  const dir = tempDir()
  try {
    const input = path.join(examples, 'diagrams.md')
    const pdfRoot = path.join(dir, 'pdf-out')
    const pdf = await renderDrawing({ input, to: 'pdf', index: 2, outDir: pdfRoot, renderer: 'typora', timeoutMs: 90000 })
    assert.equal(pdf.engine, 'typora')
    assert.equal(pdf.format, 'pdf')
    assert.equal(pdf.vector, true)
    assert.equal(pdf.editable, true)
    assert.equal(pdf.diagrams[0].index, 2)
    assert.equal(pdf.diagrams[0].count, 4)
    assert.equal(pdf.diagrams[0].diagramType, 'sequence')
    assert.equal(path.dirname(pdf.primaryPath), pdfRoot)
    assert.match(path.basename(pdf.primaryPath), /^diagrams(?:-v\d+)?\.pdf$/u)
    assert.equal(fs.readFileSync(pdf.primaryPath).subarray(0, 5).toString('ascii'), '%PDF-')
    assert.ok(pdf.artifacts.some((a) => a.role === 'html' && a.path === path.join(pdfRoot, 'diagrams.html')))
    assert.ok(pdf.artifacts.some((a) => a.role === 'source' && a.path === input))
    assert.match(fs.readFileSync(path.join(pdfRoot, '_manifest.tsv'), 'utf8'), /\tpdf\tdiagrams\.md\t/u)

    const htmlRoot = path.join(dir, 'html-out')
    const html = await renderDrawing({ input, to: 'html', index: 1, outDir: htmlRoot, renderer: 'typora', timeoutMs: 90000 })
    assert.equal(html.engine, 'typora')
    assert.equal(html.format, 'html')
    assert.equal(html.vector, true)
    assert.equal(html.editable, true)
    assert.equal(html.primaryPath, path.join(htmlRoot, 'diagrams.html'))
    assert.ok(fs.statSync(html.primaryPath).size > 50000)
    const text = fs.readFileSync(html.primaryPath, 'utf8')
    // Typora's HTML export embeds the Mermaid source in <pre class="mermaid">
    // and loads its bundled Mermaid runtime when opened; it is not a frozen
    // SVG snapshot on disk. Assert the actual live-source contract.
    assert.match(text, /<pre class="mermaid">/u)
    assert.match(text, /mmStartMermaid\(\)/u)
    assert.match(text, /请求路由|绘图兼容层/u)
    assert.ok(html.artifacts.some((a) => a.role === 'source' && a.path === input))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('Typora同源：SVG/自定义缩放/非法序号/单文件输出路径给出类型化错误', { skip, timeout: 30000 }, async () => {
  const input = path.join(examples, 'flow.mmd')
  await assert.rejects(() => renderDrawing({ input, to: 'svg' }), (e) => e instanceof DrawingCompatError && e.code === 'TYPORA_FORMAT_UNSUPPORTED')
  await assert.rejects(() => renderDrawing({ input, scale: 1, renderer: 'typora' }), (e) => e.code === 'TYPORA_FIXED_SCALE')
  await assert.rejects(() => renderDrawing({ input, index: 9, renderer: 'typora' }), (e) => e.code === 'DIAGRAM_INDEX_OUT_OF_RANGE')
  await assert.rejects(() => renderDrawing({ input, renderer: 'typora', out: path.join(os.tmpdir(), 'not-allowed.png') }), (e) => e.code === 'OUTPUT_PATH_MUST_BE_DIRECTORY')
  await assert.rejects(() => renderDrawing({ input, renderer: 'something-else' }), (e) => e.code === 'UNSUPPORTED_RENDERER')
})

test('Typora同源：扩展图类的首行识别覆盖 ELK、维恩、鱼骨、事件、泳道、Agent、info、ZenUML', () => {
  const cases = {
    'flowchart-elk\n  A --> B': 'flowchart-elk',
    'venn-beta\n  set A["A"]': 'venn',
    'ishikawa-beta\n  问题': 'ishikawa',
    'eventmodeling\n  tf 01 ui UI': 'eventmodeling',
    'swimlane-beta\n  lane1\n  A --> B': 'swimlane',
    'agentflow-beta TB\n  flow x["x"]\n  end': 'agentflow',
    'info': 'info',
    'zenuml\n  "A"->"B": hello': 'zenuml',
    'flowchart TD\n  A --> B': 'flowchart',
    'unknownDiagram\n  x': 'mermaid',
  }
  for (const [source, expected] of Object.entries(cases)) assert.equal(diagramKind(source), expected)
})

test('Typora同源：info 占位图按窄规则接受有效小 PNG，并明确标为 degraded', { skip, timeout: 90000 }, async () => {
  const dir = tempDir()
  try {
    const input = path.join(dir, 'info.mmd')
    fs.writeFileSync(input, 'info\n', 'utf8')
    const r = await renderDrawing({ input, to: 'png', renderer: 'typora', outDir: dir, timeoutMs: 60000 })
    assert.equal(r.ok, true)
    assert.equal(r.engine, 'typora')
    assert.equal(r.degraded, true)
    assert.equal(r.typora.exporterExitCode, 1)
    assert.equal(r.diagrams[0].diagramType, 'info')
    assert.equal(r.diagrams[0].width, 138)
    assert.equal(r.diagrams[0].height, 66)
    assert.equal(fs.statSync(r.primaryPath).size, 1892)
    assert.ok(fs.readFileSync(r.primaryPath).subarray(0, 8).equals(PNG_MAGIC))
    assert.ok(r.warnings.some((line) => /占位/.test(line) && /degraded=true/.test(line)))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('Typora同源：mindmap 纯白 PNG 不被当成成功，auto 自动回退便携 Mermaid', { skip, timeout: 150000 }, async () => {
  const dir = tempDir()
  try {
    const input = path.join(dir, 'mindmap.mmd')
    fs.writeFileSync(input, 'mindmap\n  root((知识库))\n    输入\n      读书\n      访谈\n    加工\n      卡片\n    输出\n      文章\n', 'utf8')
    const r = await renderDrawing({ input, to: 'png', outDir: dir, timeoutMs: 90000 })
    assert.equal(r.ok, true)
    assert.equal(r.engine, 'mermaid')
    assert.equal(r.requestedRenderer, 'auto')
    assert.deepEqual(r.fallback, { from: 'typora', reason: 'TYPORA_BLANK_OUTPUT', diagramType: 'mindmap' })
    assert.ok(r.warnings.some((line) => /纯白 PNG/.test(line) && /回退|切换/.test(line)))
    assert.equal(path.dirname(r.primaryPath), dir)
    assert.ok(r.artifacts.some((a) => a.role === 'svg'))
    assert.ok(r.artifacts.some((a) => a.role === 'source'))
    assert.ok(fs.readFileSync(r.primaryPath).subarray(0, 8).equals(PNG_MAGIC))
    assert.ok(fs.statSync(r.primaryPath).size > 10000)
    assert.ok(r.artifacts.every((a) => !a.path.includes('@2x-v2')), '空白 Typora 产物不应混入回退结果')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('Typora同源：ZenUML 不把空白退出 0 伪装成成功', { skip, timeout: 15000 }, async () => {
  const dir = tempDir()
  try {
    const zen = path.join(dir, 'zenuml.mmd')
    fs.writeFileSync(zen, 'zenuml\n  "A"->"B": hello\n', 'utf8')
    for (const renderer of ['typora', 'auto']) {
      await assert.rejects(() => renderDrawing({ input: zen, renderer }), (e) => e.code === 'TYPORA_ZENUML_UNAVAILABLE')
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
