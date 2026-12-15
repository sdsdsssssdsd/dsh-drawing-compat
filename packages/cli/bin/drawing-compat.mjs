#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { renderDrawing } from '../src/render.js'
import { doctor, detect } from '../src/doctor.js'
import { relayStatus } from '../src/relay.js'
import { applyIntegrations } from '../scripts/install-integrations.mjs'

const VERSION = '2.0.0'
const HELP = `drawing-compat ${VERSION} — 所有 AI 共用的统一绘图入口

分支（自动按输入判定）：
  mermaid   .mmd/.mermaid，或 Markdown 中的 \`\`\`mermaid 围栏；默认直接调用本机 Typora
            的同一导出器（github.css，PNG 2× / PDF / HTML），目录同样用 mermaid-export
  html      .html/.htm 页面；输出 HTML/PNG/PDF
  relay     文字 prompt 或参考图，经本机 image-relay 出位图参考稿

用法：
  drawing-compat render <文件> [选项]
  drawing-compat render --prompt "…" [--out 图.png]        # relay 位图参考稿
  drawing-compat detect <文件>
  drawing-compat doctor [--json]
  drawing-compat relay status
  drawing-compat integrations [--check] [--json] [--global-only|--project-only]

render 选项：
  --mode auto|mermaid|html|relay   强制分支或自动路由（默认 auto）
  --renderer auto|typora|portable  Mermaid：默认 auto（有本机 Typora 导出器就同源调用；没有才回退）
  --to png|pdf|html                默认 Mermaid→png（Typora 2×）；html 分支另有 svg 拒绝提示
  --out <路径>                     单文件输出（portable Mermaid / HTML / relay）
  --out-dir <目录>                 Mermaid 导出根；默认 <输入所在目录>/mermaid-export
                                   （与 Typora 菜单一致；里面 png/ 存 @2x.png，另出 HTML/PDF、_manifest.tsv）
  --index <序号>                   Markdown 中选第几幅 Mermaid（从 1 开始；与 Typora 右键所选的图对应）
  --theme paper|neutral|forest|dark|default|base  portable 主题；Typora 同源固定本机皮肤
  --title <文字>                    裸 .mmd 转 Markdown 时的标题
  --scale <数字>                    portable PNG 设备像素比；Typora 同源 PNG 固定 2×
  --width/--height <像素>           HTML 分支视口（默认 1440×900）
  --selector <CSS>                  HTML 分支只截某个元素
  --wait-ms <毫秒>                  HTML 截图前额外等待
  --prompt <文字>                   relay 位图提示词
  --reference <图片>                relay 参考图（可重复；走 /v1/images/edits）
  --relay-url <URL>                 默认 http://127.0.0.1:8747
  --model/--size/--quality          relay 可选参数
  --json                            机器可读结果

示例：
  drawing-compat render examples/flow.mmd                     # → examples/mermaid-export/{png,html,...}
  drawing-compat render examples/diagrams.md --to pdf --index 2 --out-dir out/typora-pdf
  drawing-compat render examples/flow.mmd --renderer portable --to svg --out out/flow.svg
  drawing-compat render page.html --to png --out out/page.png --selector .figure
  drawing-compat render --prompt "论文机制图参考构图" --out out/ref.png
`

function fail(message, code = 'CLI_ERROR') {
  const error = new Error(message)
  error.code = code
  throw error
}

async function main() {
  const argv = process.argv.slice(2)
  if (argv.length === 0 || ['-h', '--help', 'help'].includes(argv[0])) {
    console.log(HELP)
    return 0
  }
  if (['-v', '--version', 'version'].includes(argv[0])) {
    console.log(VERSION)
    return 0
  }
  let command = argv[0]
  let rest = argv.slice(1)
  const known = new Set(['render', 'detect', 'doctor', 'relay', 'integrations', 'help'])
  if (!known.has(command)) {
    // Friendly shorthand: drawing-compat <file> [options] means render.
    rest = argv
    command = 'render'
  }
  if (command === 'relay') {
    const sub = rest[0] || 'status'
    if (sub !== 'status') fail(`未知 relay 子命令：${sub}`)
    let values
    try {
      ;({ values } = parseArgs({ args: rest.slice(1), options: { 'relay-url': { type: 'string' }, json: { type: 'boolean' }, timeout: { type: 'string' } }, allowPositionals: false }))
    } catch (error) { fail(error.message) }
    const status = await relayStatus({ relayUrl: values['relay-url'] || '', timeoutMs: Number(values.timeout) || 2500 })
    console.log(JSON.stringify(status, null, 2))
    return status.ok ? 0 : 2
  }
  if (command === 'integrations') {
    let values
    try {
      ;({ values } = parseArgs({
        args: rest,
        options: {
          check: { type: 'boolean', default: false },
          json: { type: 'boolean', default: false },
          'global-only': { type: 'boolean', default: false },
          'project-only': { type: 'boolean', default: false },
          home: { type: 'string' },
          root: { type: 'string' },
        },
        allowPositionals: false,
      }))
    } catch (error) { fail(error.message) }
    if (values['global-only'] && values['project-only']) fail('--global-only 与 --project-only 只能选一个')
    const report = applyIntegrations({
      check: values.check,
      home: values.home,
      root: values.root,
      scope: values['global-only'] ? 'global' : values['project-only'] ? 'project' : 'all',
    })
    if (values.json) console.log(JSON.stringify(report, null, 2))
    else {
      console.log(`drawing-compat integrations${report.check ? '（检查模式）' : ''}：${JSON.stringify(report.summary)}`)
      for (const r of report.results) console.log(`${r.action.padEnd(12)} ${r.id.padEnd(28)} ${r.bytes} bytes ${r.path}${r.backup ? `\n             备份: ${r.backup}` : ''}`)
    }
    if (report.check && report.results.some((r) => r.action === 'would-change')) return 1
    return 0
  }
  if (command === 'doctor') {
    let values
    try {
      ;({ values } = parseArgs({ args: rest, options: { json: { type: 'boolean' }, 'relay-url': { type: 'string' } }, allowPositionals: false }))
    } catch (error) { fail(error.message) }
    const report = await doctor({ relayUrl: values['relay-url'] || '', json: values.json })
    return report.ok ? 0 : 1
  }
  if (command === 'detect') {
    let values, positionals
    try {
      ;({ values, positionals } = parseArgs({
        args: rest,
        options: { json: { type: 'boolean' }, mode: { type: 'string', default: 'auto' }, prompt: { type: 'string' } },
        allowPositionals: true,
      }))
    } catch (error) { fail(error.message) }
    const input = positionals[0]
    if (!input && !values.prompt) fail('detect 需要一个文件，或 --prompt')
    detect({ input, mode: values.mode, prompt: values.prompt, json: values.json })
    return 0
  }

  let values, positionals
  try {
    ;({ values, positionals } = parseArgs({
      args: rest,
      options: {
        mode: { type: 'string', default: 'auto' },
        to: { type: 'string' },
        out: { type: 'string' },
        theme: { type: 'string' },
        renderer: { type: 'string' },
        'out-dir': { type: 'string' },
        index: { type: 'string' },
        title: { type: 'string' },
        scale: { type: 'string' },
        width: { type: 'string' },
        height: { type: 'string' },
        selector: { type: 'string' },
        'wait-ms': { type: 'string' },
        'timeout-ms': { type: 'string' },
        'relay-timeout-ms': { type: 'string' },
        prompt: { type: 'string' },
        reference: { type: 'string', multiple: true },
        image: { type: 'string', multiple: true },
        'relay-url': { type: 'string' },
        model: { type: 'string' },
        size: { type: 'string' },
        quality: { type: 'string' },
        browser: { type: 'string' },
        json: { type: 'boolean', default: false },
      },
      allowPositionals: true,
    }))
  } catch (error) { fail(error.message) }
  if (positionals.length > 1) fail('只接受一个输入文件；批量渲染请逐个调用或让上层脚本循环')
  const input = positionals[0]
  if (!input && !values.prompt) fail('缺少输入：给一个 .mmd/.md/.html 文件，或用 --prompt 走 relay 位图分支')
  if (values.mode === 'relay' && !values.prompt) fail('relay 分支需要 --prompt')
  if (!input && values.mode === 'mermaid') fail('mermaid 分支需要输入文件')
  const result = await renderDrawing({
    input,
    mode: values.mode,
    to: values.to,
    out: values.out,
    theme: values.theme,
    renderer: values.renderer,
    outDir: values['out-dir'],
    index: values.index,
    title: values.title,
    scale: values.scale ? Number(values.scale) : undefined,
    width: values.width ? Number(values.width) : undefined,
    height: values.height ? Number(values.height) : undefined,
    selector: values.selector,
    waitMs: values['wait-ms'] ? Number(values['wait-ms']) : undefined,
    timeoutMs: values['timeout-ms'] ? Number(values['timeout-ms']) : undefined,
    relayTimeoutMs: values['relay-timeout-ms'] ? Number(values['relay-timeout-ms']) : undefined,
    prompt: values.prompt,
    references: [...(values.reference || []), ...(values.image || [])],
    relayUrl: values['relay-url'],
    model: values.model,
    size: values.size,
    quality: values.quality,
    executablePath: values.browser,
  })
  if (values.json) {
    console.log(JSON.stringify(result, null, 2))
  } else {
    console.log(`✅ ${result.branch} → ${result.format}  ${result.primaryPath}`)
    if (result.diagrams?.length) console.log(`   Mermaid 图数量：${result.diagrams.length}（${result.diagrams.map((d) => `${d.width}×${d.height}`).join(', ')}）`)
    if (result.artifacts?.length > 1) {
      console.log('   同栈产物：')
      for (const a of result.artifacts) if (a.role !== 'primary') console.log(`   - [${a.role}] ${a.path} (${a.bytes} bytes)`)
    }
    if (result.note) console.log(`   ${result.note}`)
  }
  return 0
}

try {
  process.exitCode = await main()
} catch (error) {
  const payload = { ok: false, code: error?.code || 'ERROR', error: String(error?.message || error) }
  if (process.argv.includes('--json')) console.error(JSON.stringify(payload, null, 2))
  else {
    console.error(`❌ [${payload.code}] ${payload.error}`)
    if (error?.details) console.error(JSON.stringify(error.details, null, 2))
  }
  process.exitCode = 1
}
