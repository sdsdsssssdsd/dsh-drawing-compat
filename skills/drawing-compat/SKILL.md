---
name: drawing-compat
description: 绘图兼容层（drawing-compat）统一入口。用户说“画图、绘图、做个图、流程图、架构图、时序图、状态机、类图、ER 图、甘特图、时间线、思维导图、信息图、可视化页面、示意图、配图”，或要把 Mermaid / HTML 渲染导出时先用本技能。Mermaid 默认优先调用本机 Typora 的同一导出器（github.css、PNG 2×/PDF/HTML、mermaid-export 目录）；纯白 PNG 不算成功，auto 可转便携重出并明示回退；独立 SVG/自定义主题用 renderer=portable；位图参考才走 relay。
---

# drawing-compat：所有 AI 共用的绘图入口

**画图先走 `drawing-compat`，不要先拿通用位图模型画结构图。**

- DSH 宿主：原生工具 `drawing_render`（由 `dsh-image-relay` 注册）。
- 其他 AI / CLI / 脚本：`drawing-compat render <输入> … --json`；PATH 暂无时用 `node <repo>/packages/cli/bin/drawing-compat.mjs render … --json`。
- 一个入口、三条内容分支：`mermaid` / `html` / `relay`。Mermaid 下默认优先 `typora-exact`，另提供 `portable` 便携引擎；回退只由 `auto` 在缺导出器或同源 PNG 经校验纯白时发生，并在 `warnings/fallback` 明示，不把便携结果冒充 Typora 同源。
- 图库覆盖口径（2026-12-15 白底像素审计）：图库列出 **30 条样例**，不是 30 条都能作为同源成品图。显式 `renderer=typora` 的 PNG 中 **27 条真实内容图**有非白 ink；`info` 只输出版本号（138×66，回执 `ok:true,degraded:true`，不是内容图）；`mindmap` 与 Typora 外接 `zenuml` 在该独立导出器里返回纯白，分别报 `TYPORA_BLANK_OUTPUT` 与 `TYPORA_ZENUML_UNAVAILABLE`。默认 `auto` 实测能把 mindmap 转 portable 重出真实 PNG；ZenUML 自动路由同样不成功，需在 Typora 编辑器用其外带渲染器。便携内置矩阵为 29/29（含 mindmap 与 info 占位，不含 ZenUML）。`agentflow-beta` 必须保留 `-beta`；`flowchart-elk`、`venn-beta`、`ishikawa-beta`、`eventmodeling`、`swimlane-beta`、`agentflow-beta` 等较新类别都走同一 `mermaid` 分支，不另加工具名。

## 1. Mermaid（默认 = 本机 Typora 同源）

**同一份导出实现，不重画皮肤、不复制 Typora 源码。** 本机 Typora 的 `mermaid-export-menu.js` 配置了 `ROOT` 与编辑器内“导出 Mermaid”菜单调用的 `export_html_pdf.py`。兼容层读取该 `ROOT`，把 `.mmd`（临时包成 Markdown）或原 `.md` 交给同一 Python 导出器执行，因此主题 `github.css`、Typora Mermaid 引擎/选项和图表度量随本机 Typora 版本走。

| 项 | Typora 同源默认行为 |
| --- | --- |
| 导出格式 | **PNG、PDF、HTML**。PNG 固定 2× 设备像素，且在兼容层再过一道非白像素门禁；PDF 为适合单图的矢量/裁剪版；HTML 是 Typora 页面，含 `<pre class="mermaid">` 源码与 `mmStartMermaid()`，打开时由内嵌 Mermaid 运行时渲染为 SVG，磁盘上不是冻结的 `<svg>` 快照 |
| 多图选择 | 输入 `.md` 默认取第 1 幅；`index=N` / `--index N` 从 1 起，对应 Typora 菜单所选图。一次调用只导出所选的一幅；要全部就逐个 index 调用 |
| 默认目录 | `<输入文件所在目录>/mermaid-export/`，与 Typora 菜单的 `exportDir(file)` 相同；自定义根用 `out_dir` / `--out-dir` |
| 目录树 | 根下 `png/<文档名>@2x[-vN].png`、`<文档名>.html`、`<文档名>[-vN].pdf`、`_manifest.tsv`；`_fig/`、`_pdf/` 是 Typora 导出器自己的工作/中间文件。版本后缀、历史归档也由 Typora 自己管理 |
| 可编辑 | 是；`.mmd` 原件或 Markdown 中的 Mermaid 围栏就是源。改源重跑。PNG 只是位图交付，不是唯一工件 |
| 独立 SVG | **默认不生成**。本机 Typora 菜单无 SVG 选项；默认传 `to=svg` 会返回 `TYPORA_FORMAT_UNSUPPORTED`，不会悄悄改用别的渲染器 |

调用示例：

```json
{"input":"diagrams/system.mmd","mode":"mermaid","to":"png"}
```
→ 默认在 `diagrams/mermaid-export/` 输出；`to` 可省略（默认 `png`），也可为 `pdf` / `html`。

```json
{"input":"docs/design.md","mode":"mermaid","index":2,"to":"pdf","out_dir":"exports/design-pdf"}
```
→ 取 Markdown 第 2 幅图，以 Typora 同源导出到 `exports/design-pdf/`。

CLI 等价：
```powershell
drawing-compat render diagrams\system.mmd --json
drawing-compat render docs\design.md --index 2 --to pdf --out-dir exports\design-pdf --json
drawing-compat doctor --json   # typora.available / mermaidBackend / root / exporter / python
```

### portable 引擎（仅在明确需要时）

`renderer=portable` / `--renderer portable` 是仓库自带的离线 Mermaid 12.4.1 + Chromium 分支，支持 `to=png|svg|pdf|html`、自定义 `theme`（`paper` 等）、多图集合、显式文件 `out` 位图缩放。图库口径实测 29/29 个内置条目可渲染，包括 `mindmap`、`venn`、`ishikawa`、`eventmodeling`、`swimlane`、`agentflow` 与占位 `info`；**不支持 Typora 外接的 `zenuml`**（会类型化失败，不另切引擎）。它**不保证与 Typora 同皮肤或同度量**，回执会明确 `engine:"mermaid"` 而非 `engine:"typora"`。下列情况选它：

- 用户要独立 SVG 文件或自定义主题/缩放；
- 本机没有 Typora 自定义导出器时的自动回退（回执 `warnings` 会写明，不能宣称与 Typora 同源）；
- `auto` 下 Typora 导出的 PNG 经像素校验为纯白时的自动回退（mindmap 已实测成功；回执有 `engine:"mermaid"`、`requestedRenderer:"auto"`、`fallback.reason:"TYPORA_BLANK_OUTPUT"` 与 warning，空白原件不作为结果交付）；
- 当前输入用了 Typora 自带 Mermaid 版本尚不支持、而较新 Mermaid 能渲染的语法（先告知这是便携回退）。

```powershell
drawing-compat render examples\flow.mmd --renderer portable --to svg --out out\flow.svg --theme paper --json
```

`renderer=auto` 是默认：发现本机 Typora 导出器就先同源；没有才便携回退并显式警告。对 PNG，同源结果还必须是真实非白图；纯白被拒后 `auto` 转便携重出并明示来源变化。`renderer=typora` 要求必须同源：缺导出器给 `TYPORA_NOT_AVAILABLE`，纯白给 `TYPORA_BLANK_OUTPUT`。自动发现顺序：环境变量 `DRAWING_COMPAT_TYPORA_ROOT`（导出器项目根）或 `DRAWING_COMPAT_TYPORA_EXPORTER`（Python 文件）→ Typora 安装的 `resources/mermaid-export-menu.js` 中 `ROOT`（Windows 从注册表 App Paths 定位 Typora）。`DRAWING_COMPAT_PYTHON` 可选指定解释器，默认 `python`；同源 PNG 检查使用同一解释器的 Pillow。

同源错误均为类型化：`TYPORA_FORMAT_UNSUPPORTED`、`TYPORA_FIXED_SCALE`、`DIAGRAM_INDEX_OUT_OF_RANGE`、`OUTPUT_PATH_MUST_BE_DIRECTORY`、`TYPORA_NOT_AVAILABLE`、`TYPORA_PYTHON_NOT_FOUND`、`TYPORA_EXPORT_FAILED`、`TYPORA_EXPORT_TIMEOUT`、`TYPORA_OUTPUT_MISSING`、`TYPORA_BLANK_OUTPUT`、`TYPORA_ZENUML_UNAVAILABLE`、`TYPORA_PNG_INSPECTION_FAILED`。`info` 是唯一窄例外：本轮新 PNG 结构有效、为该版本占位时，即使上游因裁后小于其 3000 字节阈值而 exit 1 也收下，但必须标记 `degraded:true`、`typora.exporterExitCode:1` 并给 warning；它不是正常成功。`zenuml` 在本机独立导出器不可用，显式同源在启动前报错；`auto` 不会把 portable 对它的失败伪装成功。`theme` 非 Typora 值只给 warning 并忽略；`title` 仅用于裸 `.mmd` 临时转 Markdown，不改写源文件。

## 2. HTML 页面分支

| 项 | 行为 |
| --- | --- |
| 输入 | `.html`/`.htm`，`mode=html` 或 auto |
| 格式 | `html`（原样归档/复制）、`png`（整页，或用 `selector` 只截元素）、`pdf`（打印样式） |
| 参数 | `out` 单文件路径；`width/height/wait_ms/scale/selector` 同旧版。该分支不是 Mermaid，不受 Typora 导出器目录规则约束 |
| 可编辑 | 原 HTML 是源；PNG 是位图，PDF 保留矢量文字/路径（受页面内容影响） |

```json
{"input":"diagrams/architecture.html","mode":"html","to":"png","selector":"#board","width":1440,"height":900,"scale":2}
```

## 3. relay 位图分支

封面、氛围图、海报背景、照片风插画、位图参考稿才用：`mode=relay`、`prompt`、可选 `references`/`model`/`size`/`quality`。默认本地 `http://127.0.0.1:8747`，由插件保存到 `out`（默认工作区 `out/relay-<时间戳>.png`）；不把精确结构/数据图只做成位图。

```json
{"mode":"relay","prompt":"abstract paper-cut poster background, blue and white","references":["refs/style.png"]}
```

## 返回与验收

- 统一回执核心字段：`ok/engine/branch/kind/format/editable/vector/primaryPath/artifacts/note`。Typora 同源回执还带 `renderer:"typora-exact"`、`outputDir`、`typora:{sameExporterAsTyporaMenu,exporter,python,root,theme,pngScale,index,outDir,exporterExitCode}`、`artifacts` 至少含 `primary` + `source`（PNG/PDF 另含 `html` 角色），以及 `warnings`。`info` 降级成功另有 `degraded:true`；`auto` 空白回退另有 `requestedRenderer:"auto"` 与 `fallback:{from:"typora",reason:"TYPORA_BLANK_OUTPUT",diagramType}`。
- Typora 同源验收：`primaryPath` 在用户/默认导出根的 Typora 规则位置；PNG 验 PNG 魔数、2× IHDR 尺寸，并用 Pillow `ImageChops.difference` 确认存在非白 ink（纯白一律失败；`info` 占位降级单列）；PDF 以 `%PDF-` 开头；HTML 验 Typora 活源码结构 `<pre class="mermaid">` + `mmStartMermaid()`；源文件存在且可编辑。正常样例 `examples/flow.mmd` 默认 PNG 1760×432、49525 bytes，与直接执行 Typora 导出器得到的 PNG **SHA-256 逐字节一致**。仅凭大小/魔数/退出码判成功不够：旧 `mindmap` 与 `zenuml` 纯白曾被误计通过。
- portable 验收：SVG 含 `<svg`；PNG 验魔数/尺寸；PDF `%PDF-`；回执带 SVG/HTML/源兄弟产物。仓库 `npm test` 覆盖真实 Chromium 便携路径、真实 Typora 导出、`info` 降级、`mindmap` auto 空白回退与 ZenUML 类型化错误；`npm run test:smoke` 的本机基础样例走默认 Typora 同源 PNG。
- `artifacts` 里每条都有实际落盘 `path/bytes/role`；交付时报告 `primaryPath`、可编辑源与导出目录。不要把 PNG 称作可编辑矢量，不要把便携回退称作 Typora 同源，也不要宣称生产环境所有 agent 都已实测调用——全局规则/skill 的发现与插件在线状态分别看 `drawing-compat doctor`、`drawing-compat integrations --check` 与宿主工具表。

## 仓库入口

- CLI：`packages/cli/bin/drawing-compat.mjs`；Typora 桥：`packages/cli/src/typora.js`；便携路径：`packages/cli/src/render.js` / `browser.js`。
- DSH 插件：`packages/dsh-image-relay/lib/drawing-tool.js`（注册 `drawing_render`），同时保留原 relay 灰度设置面板与 8747 服务。
- 文档：`README.md`、`docs/ARCHITECTURE.md`、`docs/MERMAID-SUPPORT.md`。
- 自检：`npm test`、`npm run test:smoke`、`drawing-compat doctor --json`、`drawing-compat integrations --check --json`。
- 全局接入：`npm run install:agents` 从 `packages/cli/scripts/install-integrations.mjs` 的同一规则块更新 DSH/Claude/Codex/Gemini 等适配文件，原有文件先备份；`--check` 检漂移。
