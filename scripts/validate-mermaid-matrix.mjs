#!/usr/bin/env node
// Reproducible capability evidence for drawing-compat's PORTABLE Mermaid branch.
// Each supported case goes through the SAME browser renderer used by
// renderDrawing({renderer:'portable'}). The default Typora-exact branch has its
// own on-demand validation script, validate-typora-matrix.mjs.
// Usage: node scripts/validate-mermaid-matrix.mjs [--out out/matrix]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { renderMermaidBlocks } from '../packages/cli/src/browser.js'

// The 30-case capability vocabulary is shared with the local Typora gallery.
// ZenUML is a Typora-bundled external renderer, not part of Mermaid's package,
// so it is listed here but deliberately excluded from the portable run.
// Minimal, readable cases exercise parser + layout + SVG emission. Chinese
// labels are retained where they are part of the actual usable syntax.
export const CASES = [
  { id: 'flowchart', type: 'flowchart-v2', source: `flowchart LR
 A["开始"] --> B{"判断"}
 B -->|"是"| C["完成"]
 B -->|"否"| A` },
  { id: 'sequence', type: 'sequence', source: `sequenceDiagram
 autonumber
 participant U as 用户
 participant A as Agent
 U->>A: 请求绘图
 A-->>U: 返回 SVG` },
  { id: 'class', type: 'classDiagram', source: `classDiagram
 class Animal {
  +String name
  +eat()
 }
 class Duck
 Animal <|-- Duck` },
  { id: 'state', type: 'stateDiagram', source: `stateDiagram-v2
 [*] --> Idle
 Idle --> Running: start
 Running --> Idle: stop
 Idle --> [*]` },
  { id: 'er', type: 'er', source: `erDiagram
 CUSTOMER ||--o{ ORDER : places
 CUSTOMER { string name PK }
 ORDER { string id PK }` },
  { id: 'journey', type: 'journey', source: `journey
 title 一天交付
 section 设计
  收集需求: 4: 用户
 section 交付
  查看结果: 5: 用户, Agent` },
  { id: 'gantt', type: 'gantt', source: `gantt
 title 项目计划
 dateFormat YYYY-MM-DD
 section 设计
  需求: a1, 2026-01-01, 3d
 section 实现
  编码: after a1, 5d` },
  { id: 'pie', type: 'pie', source: `pie title 图像分支占比
 "Mermaid" : 55
 "HTML" : 30
 "relay" : 15` },
  { id: 'quadrant', type: 'quadrantChart', source: `quadrantChart
 title 适用性评估
 x-axis 低 --> 高
 y-axis 低 --> 高
 quadrant-1 优先采用
 quadrant-2 适合试验
 quadrant-3 位图参考
 quadrant-4 制作页面
 Mermaid: [0.85, 0.8]
 HTML: [0.75, 0.55]` },
  { id: 'requirement', type: 'requirement', source: `requirementDiagram
 requirement editable_artifact {
   id: 1
   text: The diagram shall keep editable source
   risk: low
   verifymethod: inspection
 }
 element delivery {
   type: artifact
 }
 editable_artifact - satisfies -> delivery` },
  { id: 'gitgraph', type: 'gitGraph', source: `gitGraph
 commit id: "init"
 branch feature
 checkout feature
 commit id: "mermaid"
 checkout main
 merge feature` },
  { id: 'mindmap', type: 'mindmap', source: `mindmap
 root((绘图兼容层))
  Mermaid
   流程图
   时序图
  HTML
   信息图
  Relay
   参考稿` },
  { id: 'timeline', type: 'timeline', source: `timeline
 title 绘图兼容层演进
 1.x : image-relay
 2.0 : 统一入口 : Mermaid : HTML : 位图参考` },
  { id: 'sankey', type: 'sankey', source: `sankey-beta

User,Flowchart,40
User,Infographic,25
User,Raster-ref,10
Flowchart,SVG,40
Infographic,PNG,25` },
  { id: 'xychart', type: 'xychart', source: `xychart-beta
 title "渲染产出"
 x-axis ["一月", "二月", "三月"]
 y-axis "交付数量" 0 --> 100
 bar [40, 65, 90]
 line [35, 60, 85]` },
  { id: 'block', type: 'block', source: `block-beta
 columns 3
 a["输入"] b["检测"] c["渲染"]
 d["SVG"]:2 e["PNG"]` },
  { id: 'packet', type: 'packet', source: `packet-beta
 title TCP 数据包
 0-15: "Source Port"
 16-31: "Destination Port"
 32-63: "Sequence Number"` },
  { id: 'kanban', type: 'kanban', source: `kanban
 title 绘图流水线
 column 待处理
   需求分析
   选择分支
 column 进行中
   渲染图表
 column 已完成
   验收产物` },
  { id: 'architecture', type: 'architecture', source: `architecture-beta
 group api(cloud)[Drawing API]
 service db(database)[Source] in api
 service server(server)[Renderer] in api
 db:R -- L:server` },
  { id: 'radar', type: 'radar', source: `radar-beta
 axis a["流程图"], b["时序图"], c["ER图"], d["页面"]
 curve mermaid["Mermaid"]{90, 95, 88, 40}
 curve html["HTML"]{50, 55, 40, 98}` },
  { id: 'treemap', type: 'treemap', source: `treemap-beta
"绘图兼容层"
  "Mermaid"
    "flowchart": 40
    "sequence": 30
  "HTML": 20
  "Relay": 10` },
  { id: 'c4', type: 'c4', source: `C4Context
 title 绘图兼容层系统上下文
 Person(user, "用户 / AI Agent", "提交绘图请求")
 System(entry, "drawing-compat", "统一绘图入口")
 System_Ext(relay, "image-relay", "位图参考分支")
  Rel(user, entry, "render / drawing_render")
  Rel(entry, relay, "位图请求")` },
  { id: 'flowchart-elk', type: 'flowchart-elk', source: `flowchart-elk
 A["需求评审"] --> B["开发"]
 B --> C["测试"]
 C --> D["发布"]` },
  { id: 'venn', type: 'venn', source: `venn-beta
 title "什么是好需求"
 set Desirable["用户想要"]
 set Feasible["技术可行"]
 set Viable["商业可行"]
 union Desirable,Feasible,Viable["该做"]` },
  { id: 'ishikawa', type: 'ishikawa', source: `ishikawa-beta
 效果不好
   流程
     评审太晚
   工具
     缺自动化
   人
     新人上手慢` },
  { id: 'eventmodeling', type: 'eventmodeling', source: `eventmodeling

 tf 01 ui CartUI
 tf 02 cmd AddItem
 tf 03 evt ItemAdded` },
  { id: 'swimlane', type: 'swimlane', source: `swimlane-beta
 lane1
 lane2
 A[点击下单] --> B[请求接口]` },
  { id: 'agentflow-beta', type: 'agentflow', source: `agentflow-beta TB
  weekday[/"工作日 09:00"/]@{ trigger: "schedule", cron: "0 9 * * 1-5" }

  flow triage["问题分诊"]@{ model: "claude-sonnet-4-5" }
    read["读取问题"]@{ instruction: "列出昨天以来新开的 issue。" }
    kind{"有 bug 吗?"}
    label["打标签"]@{ instruction: "给 bug 加上优先级标签。" }
    read --> kind
    kind -- yes --> label
  end

  weekday --> triage` },
  { id: 'info', type: 'info', source: `info` },
  { id: 'zenuml', type: 'zenuml', portable: false, reason: 'ZenUML is an external renderer bundled with Typora, not part of mermaid@12.4.1', source: `zenuml
  "小明"->"小红": 稿子好了吗?
  "小红"->"小明": 周五给你` },
]

export async function runPortableMatrix({ root, outDir }) {
fs.mkdirSync(outDir, { recursive: true })
const rows = []
let failed = 0
let passed = 0
let skipped = 0
for (let i = 0; i < CASES.length; i++) {
  const c = CASES[i]
  const base = `${String(i + 1).padStart(2, '0')}-${c.id}`
  fs.writeFileSync(path.join(outDir, `${base}.mmd`), c.source + '\n', 'utf8')
  const row = { id: c.id, expectedType: c.type, source: `${base}.mmd`, ok: false }
  if (c.portable === false) {
    skipped++
    Object.assign(row, { ok: null, supported: false, reason: c.reason })
    rows.push(row)
    console.log(`SKIP ${String(i + 1).padStart(2, '0')} ${c.id.padEnd(13)} external renderer not bundled in portable Mermaid`)
    continue
  }
  try {
    const rendered = await renderMermaidBlocks([{ source: c.source }], { theme: 'paper', timeoutMs: 30000 })
    const d = rendered.diagrams[0]
    if (!d || !d.svg || !d.svg.includes('<svg')) throw new Error('renderer produced no SVG')
    const svgFile = `${base}.svg`
    fs.writeFileSync(path.join(outDir, svgFile), d.svg, 'utf8')
    Object.assign(row, { ok: true, diagramType: d.diagramType, width: d.width, height: d.height, svgBytes: Buffer.byteLength(d.svg), svg: svgFile })
    passed++
    console.log(`PASS ${String(i + 1).padStart(2, '0')} ${c.id.padEnd(13)} type=${d.diagramType.padEnd(14)} ${d.width}x${d.height} ${row.svgBytes} bytes`)
  } catch (error) {
    failed++
    row.error = { code: error?.code || 'ERROR', message: String(error?.message || error) }
    console.log(`FAIL ${String(i + 1).padStart(2, '0')} ${c.id.padEnd(13)} ${row.error.code}: ${row.error.message.slice(0, 500)}`)
  }
  rows.push(row)
}
const receipt = {
  ok: failed === 0,
  engine: 'mermaid',
  mermaidVersion: JSON.parse(fs.readFileSync(path.join(root, 'node_modules/mermaid/package.json'), 'utf8')).version,
  theme: 'paper',
  total: CASES.length,
  supportedByPortable: CASES.length - skipped,
  passed,
  failed,
  unsupported: rows.filter((row) => row.supported === false),
  rows,
}
fs.writeFileSync(path.join(outDir, 'matrix.receipt.json'), JSON.stringify(receipt, null, 2) + '\n', 'utf8')
console.log(`\nMermaid ${receipt.mermaidVersion} portable: ${receipt.passed}/${receipt.supportedByPortable} supported passed; ${receipt.unsupported.length} external unsupported (${receipt.unsupported.map((row) => row.id).join(', ')}) -> ${path.relative(root, outDir)}`)
return receipt
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
if (invokedDirectly) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const outIndex = process.argv.indexOf('--out')
  const outDir = path.resolve(root, outIndex >= 0 ? process.argv[outIndex + 1] : 'out/matrix')
  const receipt = await runPortableMatrix({ root, outDir })
  process.exitCode = receipt.failed ? 1 : 0
}
