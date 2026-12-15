# Mermaid 支持矩阵与路由边界

> **2026-12-15 更新（含白底像素复核）**：图库列出的样例数是 **30**，不等于 30 张同源成品图都可交付。显式 `renderer=typora` 的 PNG 实测有 **27 张真实内容图 + 1 张 `info` 版本占位图**含非白像素；`mindmap` 与 `zenuml` 在该独立导出器里产生纯白，已被门禁拒收。默认 `auto` 对 `mindmap` 可转便携引擎重出真实图；ZenUML 仍需 Typora 编辑器外带渲染器。本页尺寸表是**显式 `renderer=portable` 便携引擎**的证据（`mermaid@12.4.1` + Chromium，白底蓝边的 `paper` 主题），内置矩阵 **29/29**，不包含 ZenUML。

## 能力口径：30 条与两个引擎的边界

- **30 条词法类别**：原有 22 类矩阵漏记了 `flowchart-elk`、`venn-beta`、`ishikawa-beta`、`eventmodeling`、`swimlane-beta`、`agentflow-beta`、`info`、`zenuml` 八项；它们属于图库已经列出的能力，不是新造八类。
- **Typora 1.14.18 显式同源（`renderer=typora`）**：PNG 通过魔数、尺寸和 Pillow 非白像素校验后，27 条真实内容图可收；`info` 只输出版本号，138×66、1892 bytes，上游导出器因裁后小于 3000 字节阈值返回 exit 1，但本轮新 PNG 有效，兼容层收下为 `ok:true,degraded:true` 并给 warning；它不是内容图。`mindmap` 的 3392×24560、`zenuml` 的 3392×24560 都是纯白，不能交付；前者报 `TYPORA_BLANK_OUTPUT`，后者前置报 `TYPORA_ZENUML_UNAVAILABLE`。`agentflow-beta` 的关键字必须带 `-beta`。
- **便携 `renderer=portable`**：`mermaid@12.4.1` 内置 29/29 通过（含 `mindmap`、`info` 占位），缺的是 Typora 外接的 `zenuml`，显式 portable 遇到它返回 `MERMAID_RENDER_FAILED`。ZenUML 不能用本兼容层的 `auto`/`typora` 自动绕过：本机独立 `export_html_pdf.py` 未加载编辑器外带渲染器，`auto` 同样类型化失败；Typora 编辑器 UI 里的外接能力不计作该导出器已实测可用。
- **默认 `renderer=auto` 的回退**：优先本机 Typora 导出器；PNG 被拒为纯白时改用内置 portable 重出，回执明确 `engine:"mermaid"`、`requestedRenderer:"auto"`、`fallback.reason:"TYPORA_BLANK_OUTPUT"` 与 warning，不把便携外观称作 Typora 同源。已实测 `mindmap` 输出真实彩色 PNG（1248×934，31582 bytes）。`zenuml` 不在空白回退名单内。
- **不是无限支持**：扩展商店另装的 PlantUML、D2、Kroki、Charts 等不是 Mermaid 内置引擎；Mermaid 注册表里无渲染器的内部占位也不计入「能画」。其它 30+ 图种由 HTML/其它来源实现时仍走统一入口的 `html` 分支，不冒充 Mermaid。

## 便携引擎实测矩阵（`renderer=portable`，Mermaid 12.4.1，2026-12-15）

复现：`npm run validate:mermaid -- --out out/matrix-30` → 输出每类 `.mmd`、`.svg`、`matrix.receipt.json`。该脚本直接调用便携 `renderMermaidBlocks`，显式使用便携依赖与 `paper` 主题；下表尺寸是实际 SVG viewBox（像素）。它不是默认同源路径。`zenuml` 会作为明确的外部不支持项列入回执，不计入通过数或失败数。

| 类别（Mermaid diagram type） | 典型用途 | 最小示例要点 | 实测尺寸 | 路由建议 |
| --- | --- | --- | --- | --- |
| `flowchart-v2` | 流程、系统流程、决策树 | `flowchart TD` 或 `LR`；节点标签含中文用 `["…"]` | 683×191 | 首选，最常用 |
| `sequence` | 调用时序、参与方交互 | `sequenceDiagram` + `participant` + `autonumber` | 454×329 | 首选 |
| `classDiagram` | 类图、领域模型 | `classDiagram` + `class X { +type field() }` 或关系线 | 152×276 | 首选 |
| `stateDiagram` | 状态机、生命周期 | `stateDiagram-v2`；`[*] --> State` | 182×249 | 首选 |
| `er` | 实体关系、数据库模型 | `erDiagram` + `A ||--o{ B : has` + 属性块 | 183×280（含属性时随宽度变化） | 首选 |
| `journey` | 用户体验地图 | `journey` + `section` + `任务: 5: 人` | 704×544 | 首选 |
| `gantt` | 项目排期、甘特图 | `gantt` + `dateFormat` + `axisFormat` + `section` + `任务 :a1, 2026-01-01, 30d` | 1604×152 | 首选；中文标题 OK |
| `pie` | 构成占比 | `pie showData` + `"标签" : 数值` | 583×454 | 首选；数据须精确 |
| `quadrantChart` | 矩阵/优先级四象限 | 轴与象限前缀 + `A: [x, y]`（Label 需注意字符集） | 504×504 | 首选 |
| `requirement` | 需求关系 | `requirementDiagram`；id/元素名尽量 ASCII 下划线 | 318×390 | 可用；中文元素名有语法限制 |
| `gitGraph` | Git 提交/分支图 | `gitGraph` + `commit` + `branch`/`checkout`/`merge` | 277×174 | 首选 |
| `mindmap` | 思维导图/知识树 | `mindmap` + 缩进节点 | 647×427 | 便携首选；节点用 ASCII 标识+中文标签时注意括号。显式 Typora 导出器返回纯白，`auto` 实测回退便携重出 |
| `timeline` | 里程碑、时间线 | `timeline` + `title` + 时间段 + 事件 | 899×654 | 首选 |
| `sankey` | 流向/能量分流 | `sankey-beta` + CSV：`来源,目标,值` | 604×404（英文节点） | English nodes ✅；**带空格/中文的节点可能解析失败**，失败改英文节点或走 HTML/CSS/SVG |
| `xychart` | 折线/柱状数据图 | `xychart-beta` + `x-axis` + `y-axis` + `bar`/`line` | 704×504 | 可用；轴标签中文尽量加引号；精确数据也可计算后用 |
| `block` | 块图/分层模块 | `block-beta` + `columns N` + 块/箭头 | 222×102 | 可用 |
| `packet` | 网络协议包字段 | `packet-beta` + 字段范围/标签 | 1030×145（字段多时宽） | 可用；结构图首选 |
| `kanban` | 看板、状态列 | `kanban` + 列标题 + `[卡片]` | 839×152 | 可用 |
| `architecture` | 云/组件架构 | `architecture-beta` + `group` + `service` + `in {group}` | 450×266 | 可用；图标/语法随 Mermaid 版本演进，要先试渲 |
| `radar` | 多维能力/评分 | `radar-beta` + `axis` + `curve` + `max` | 704×704 | 可用 |
| `treemap` | 层级占比 | `treemap-beta` + 缩进节点 + `: value` | 1000×375 | 可用 |
| `c4` | C4 上下文/容器图 | `C4Context` + `Person(...)` + `System(...)` + `Rel(...)` | 1152×527 | 可用；精确架构关系首选之一 |
| `flowchart-elk` | 大型流程/自动正交布局 | `flowchart-elk` 首行；其余沿用 flowchart 节点与边 | 172×320 | 可用；与普通 `flowchart` 分列，收据应报 `flowchart-elk` |
| `venn` | 集合、交集、适用条件 | `venn-beta` + `set` + `union`（可选 `title`） | 804×454 | 可用 |
| `ishikawa` | 鱼骨图/根因分析 | `ishikawa-beta` + 根问题及缩进骨层 | 394×585 | 可用；层级靠缩进 |
| `eventmodeling` | 事件建模/业务事件流 | `eventmodeling` + `tf 序号 类型 名称` | 764×474 | 可用 |
| `swimlane` | 跨角色泳道流程 | `swimlane-beta` + ASCII lane 名 + 节点边 | 212×422 | 可用；泳道标识用 ASCII，节点标签可中文 |
| `agentflow` | Agent 工作流、工具/模型节点 | 首行 `agentflow-beta`（不能省 `-beta`）；任务含 `instruction` | 239×534 | 可用；关键字与模型标识按语法写 |
| `info` | Mermaid 诊断/版本占位 | `info` | 112×41 | 可渲染但不是内容图；仅版本号，不应当作正式交付图 |
| `zenuml` | Typora 外接 ZenUML 时序图 | `zenuml` + 引号参与者 + 单 `->` 箭头 | —（便携无此渲染器） | 便携返回 `MERMAID_RENDER_FAILED`；兼容层显式 typora/auto 在独立导出器上不可用，报 `TYPORA_ZENUML_UNAVAILABLE`；不纳入已交付图 |

> “带引号中文/特殊字符”在各类别语法中宽容度不同；给 AI 的稳妥模板以 ASCII 标识符 + 引号中文标签为主。遇到 `MERMAID_RENDER_FAILED`，读回执里的 `error`/`details` 定位具体行，修正该图源码或切换 HTML 分支，不改变统一入口。

## Typora 同源实测与边界

复现：`npm run validate:typora -- --out out/typora-matrix`（慢，完整审计约数分钟；`--id info`、`--id mindmap`、`--id zenuml` 可只跑一类）。脚本把同一组 30 个 canonical 样例逐个交给 `renderDrawing({renderer:"typora",to:"png"})`：检查本轮新产物、PNG 魔数、2× 尺寸和 Pillow 非白像素；纯白或外接不可用都记失败，`info` 占位只能降级成功。回执在输出目录的 `typora-matrix.receipt.json`，每行带 `ok/error/degraded/warnings` 等实际字段。

2026-12-15 对先前导出的 30 条原始 PNG 逐张做 `ImageChops.difference` 白底审计：27 张真实内容图与 `info` 占位有 ink，`mindmap` 与 `zenuml` 纯白且 3392×24560 的 PNG SHA-256 相同。先前只看退出码、文件体积与 PNG 魔数而记的“30/30”是假成功，已作废；原始失败产物只留作本地诊断（不入库）。修复后独立实测：`out/typora-matrix-info-fixed2` → `ok:true,degraded:true`、138×66、1892 bytes；`out/typora-matrix-mindmap-fail` → `TYPORA_BLANK_OUTPUT`；`out/typora-matrix-zenuml-fail` → `TYPORA_ZENUML_UNAVAILABLE`；默认 `auto` 的 mindmap 回退见 `out/mindmap-fallback-debug/13-mindmap.png`，肉眼核验为真实彩色知识库导图。未改动用户安装的 Typora 导出器；空白 gate 与受限 `info` 降级都在兼容层。

同源的真实内容图采用本机 Typora 自定义导出器的皮肤、字号与留白，可能明显大于便携 `paper` 图；两者不能混作同一主题。`info` 只是版本占位；`zenuml` 只可能在 Typora 编辑器及其外带渲染器可用时使用，便携回退、无头导出器或纯 Mermaid 独立运行时都没有它。npm 安装的便携依赖不包含 Typora 外接脚本，本仓库也不复制该外部运行时代码。

## 新类别更新策略

Mermaid 上游发布新类别时：

1. 先升级依赖 `mermaid`（保持精确版本，重新跑 `npm test` + 矩阵脚本；不要仅升锁文件不验证）。
2. 在 `scripts/validate-mermaid-matrix.mjs` 的统一 `CASES` 为它加最小语法样例与期望类型；若是 Typora 外接/尚未内置的渲染器，显式标注 `portable:false` 与原因，不能把不支持算通过。
3. 通过的类别更新本矩阵；语法变更/不支持的提示清理规则在 `packages/cli/src/themes.js` / `browser.js` 中按实际错误调整。
4. 新类别先显式验证便携路径：`drawing-compat render file.mmd --renderer portable --to svg --out out/diagram.svg --json` 或 DSH `drawing_render({input, renderer:"portable", ...})`；再单独验证本机 Typora 同源导出是否支持 PNG/PDF/HTML；更新本页两列证据。两条路共用同一个入口与 `mermaid` 分支，不新增工具名；同源不支持时需明确告知用了便携、或转 HTML，不得悄悄混用。默认回执的 `diagrams[].diagramType` 也应识别新类别（`typora.js` 的 `diagramKind`）。

## 脚本

```powershell
node scripts/validate-mermaid-matrix.mjs
npm run validate:typora -- --out out/typora-matrix
```

便携输出 `out/matrix-30/<序号>-<类别>.{mmd,svg}` 与 `matrix.receipt.json`：29 个内置支持项全部通过，1 个外接 ZenUML 明示不支持。Typora 输出 `out/typora-matrix/` 的 PNG 与同目录回执；通过项必须有非白像素，不能用只验魔数的旧回执充当验收。便携矩阵的 receipt 和任何通过数都不能替代同源证据，反过来也一样。
