---
name: drawing-compat
description: 绘图兼容层（drawing-compat）统一入口。只要用户说“画图、绘图、做个图、流程图、架构图、时序图、状态机、类图、ER 图、甘特图、时间线、思维导图、信息图、可视化页面、示意图、配图”，或需要把 Mermaid / HTML 渲染成 SVG、PNG、PDF、HTML，先用本技能。结构化图示优先走 Mermaid 或 HTML 可编辑分支，位图参考稿才走 image-relay。
---

# drawing-compat：所有 AI 共用的绘图分支入口

> 这份技能是教学与路由规则，不替代真实产物证据。任何宿主、任何模型只要读到本文件，就按这里选择分支并调用同一个入口。

## 一句话规则

**画图先找 `drawing-compat`，不要先找 `generate_image`。**

- 在 DSH 宿主里：调用原生工具 `drawing_render`（由 `dsh-image-relay` 兼容层插件注册，和 `generate_image` 同属一个插件）。
- 其他 AI / CLI / 脚本：调用同仓里的可执行入口 `drawing-compat render … --json`；若暂未在 PATH，使用 `node <repo>/packages/cli/bin/drawing-compat.mjs render … --json`（`<repo>` 是本仓库根目录）。
- 一个入口、三条分支：`mermaid`（可编辑结构图） / `html`（页面与信息图） / `relay`（旧 image-relay 位图参考）。**不要按工具品牌选，按图的内容选。**

## 路由三分法

| 用户要的图 | 分支 | 入口参数 | 主交付 | 可编辑 |
| --- | --- | --- | --- | --- |
| 流程、架构、时序、状态、类、ER、甘特、时间线、思维导图、象限、需求、Git、饼/环、用户旅程、桑基、XY、块、网络包、看板、雷达、树图、C4 等结构化图示 | `mermaid` | `.mmd` / 含 `mermaid` 围栏的 `.md`，`mode=mermaid` 或 `auto` | SVG/PDF/HTML/PNG **且同时保留 `.mmd` 源与 `.svg` 矢量** | 是：改源码重跑，改 `.mmd` 一行重出全部 |
| 自定义信息图、页面排版、带卡片/表格/样式的可视化、需要精确像素布局或 HTML/CSS 的图 | `html` | `.html`，`mode=html`，`to=png|pdf|html` | HTML（源）或 PNG/PDF 导出；可用 `selector` 只截图某个区域 | HTML 是源；PNG 只是预览，PDF 保留矢量 |
| 氛围图、封面背景、海报背景、照片风插画、位图参考稿、需要旧 relay 模型 | `relay` | `mode=relay`，`prompt="…"`，可加参考图 | PNG/JPG/WebP 位图，relay 保存到文件 | 否，只作参考/非科研终稿 |

**能力边界**：

- Mermaid 分支覆盖 Mermaid 12.4.1 能画的类别；当前已实渲验证 22 种（见 `docs/MERMAID-SUPPORT.md`）。Mermaid 新版本新增的语法，先 `drawing-compat doctor` 或在 `skills/drawing-compat` 下写最小样例试渲；渲染失败会返回 `MERMAID_RENDER_FAILED`，不要假装成功。
- 当前 Mermaid 的 `sankey-beta` 节点名用 ASCII 英文可稳定渲染；中文节点名可能触发解析错误，改用英文标签或在 HTML 分支画带中文的定制桑基图。
- HTML 页面里的远程 CDN、字体、登录态与交互依赖不保证离线可用；交付可移植页面时使用内联 CSS/SVG/本地资源，并实际导出检查。
- `relay` 需要本机 image-relay 健康（默认 `http://127.0.0.1:8747`，`drawing-compat doctor` 可查）。它产出的位图不是可编辑图；流程/论文/报告图中的结构、精确数据不要只用位图交差。

## 调用模板

### DSH 原生工具（已加载本插件的宿主）

```json
{"input":"examples/flow.mmd","mode":"mermaid","to":"svg","theme":"paper","title":"绘图兼容层路由"}
```

```json
{"input":"diagrams/architecture.html","mode":"html","to":"png","selector":"#board","width":1440,"height":900,"scale":2}
```

```json
{"mode":"relay","prompt":"abstract paper-cut poster background, blue and white","references":["refs/style.png"]}
```

工具名固定为 `drawing_render`。返回值 `ok/engine/branch/kind/format/primaryPath/artifacts` 是落盘证据；在回复中给出 `primaryPath` 和源代码路径。

### 任意 AI 的终端入口

```powershell
# 结构化图示：.mmd 或带 ```mermaid 围栏的 .md；输出 SVG 并同时归档源 + HTML + SVG
drawing-compat render examples/flow.mmd --to svg --out out/flow.svg --title "绘图兼容层路由" --json

# 同一份源重出 PNG（用于聊天预览/网页）；矢量与源码仍然同时生成
drawing-compat render examples/flow.mmd --to png --out out/flow.png --theme paper --json

# 一份 Markdown 多个 mermaid 围栏 → 编号 SVG/源 + 一份离线 HTML + PDF/PNG 集合
drawing-compat render examples/diagrams.md --to pdf --out out/diagrams.pdf --json

# HTML 信息图分支：selector 只截取目标区域
drawing-compat render path/to/board.html --mode html --to png --out out/board.png --selector "#board" --width 1440 --height 900 --json

# 位图参考稿分支（只有这一类才用 prompt；默认沿用已有 relay 模型和凭据）
drawing-compat render --mode relay --prompt "a soft watercolor of a bridge, poster background" --out out/bg.png --json
drawing-compat render --mode relay --prompt "turn this into blue ink style" --reference refs/sketch.png --out out/style.png --json

# 体检 / 检测分支
drawing-compat doctor --json
drawing-compat detect examples/flow.mmd --json
```

PowerShell 里 JSON 输出可用 `| ConvertFrom-Json`；不要把机器可读的 `--json` 输出误当自然语言。命令退出码非 0 或 `ok:false` 时，读 `error.code` 并修复输入/环境，不要宣称图已生成。

### JavaScript API

```js
import { renderDrawing } from 'drawing-compat/render'

const result = await renderDrawing({
  input: 'examples/diagrams.md', // 或 in-memory? 先落成 .md/.mmd/.html 文件
  mode: 'auto',                  // mermaid | html | relay | auto
  to: 'svg',                     // png | svg | pdf | html
  out: 'out/diagrams.svg',
  theme: 'paper',
  title: '系统图',
})
if (!result.ok) throw new Error('render failed')
console.log(result.primaryPath, result.artifacts)
```

`renderDrawing` 的 `artifacts` 是 `{role,path,bytes,...}` 数组；一定包含 `primary`，Mermaid 分支还包含 `html` 与 `source`（多图时给多个编号的 `.mmd` 与 `.svg`）；当主产物是 `png`/`pdf` 时还会有独立的 `svg` 条目（主产物为 `svg` 时它本身就是 `primary`）。`format` 为 `png` 时仍保留 `editable:true` 的 Mermaid 源与矢量兄弟文件。

## 不同用户意图的选法

1. **“画一个流程图/架构图/时序图/状态机/类图/ER 图”**：Mermaid 分支，`theme=paper`，`to=svg` 或 `pdf`；不要用通用位图模型画精确节点/连线。
2. **“要好看一点/像海报一样的流程或数据信息图”**：优先 HTML 分支（CSS/SVG 可控制排版）；只有背景/插画位图部分用 relay，不让位图模型画坐标轴、节点文字和精确数字。
3. **“把 Typora 风格 Mermaid 或已有 Mermaid 渲染出来”**：把 Mermaid 源码写入 `.mmd` 或 Markdown 的 `mermaid` 围栏，Mermaid 分支渲染；主题 `paper`/`neutral`/`forest`/`dark` 可选，`paper` 适合白底论文。
4. **“把一张 HTML 页面渲染成图”**：`mode=html`。有整页就 `to=png`（默认全页）；只要某个卡片/图表就加 `selector:"#id"`；要打印用 `pdf`。`to=html` 是归档/复制源文件。
5. **“更新 Mermaid 新类别，看能不能用这种可编辑绘制”**：先查 `docs/MERMAID-SUPPORT.md` 的已实测矩阵；有能力就通过统一入口的 Mermaid 分支画，语法不支持则退化到 HTML/CSS/SVG 手工布局，最后才考虑 relay 位图参考，且说明降级。
6. **“参考图/氛围图/封面”**：`relay` 分支；有现有图片做参考时传 `references`。

## 交付与证据

- 每次真实渲染后检查 `primaryPath` 存在、文件大小 > 0；PNG 校验头与尺寸，SVG/HTML 里应含 `<svg`，PDF 以 `%PDF-` 开头（本仓库测试已覆盖）。
- 面向用户交付时说明：**可编辑源**（`.mmd` 或 `.html`）和**主产物**路径；需要预览时给 PNG，但不要说 PNG 是唯一产物。
- 发现修图需求：让用户/自己改 `.mmd` 或 `.html` 源文件，再以同入口重跑；不要用位图重绘假装修改了源图。
- 完整机器证据可保存 `--json` 回执，如 `out/receipt.json`（本仓库 `out/` 默认不提交）。
- 工具失败时报告 `error.code` 与下一步（如缺 Mermaid 围栏、浏览器不可用、relay 999 无可用渠道），不要空口说完成。

## 仓库、文档与自检

- 统一入口 CLI：`packages/cli/bin/drawing-compat.mjs`
- DSH 工具：`packages/dsh-image-relay/lib/drawing-tool.js`（注册到 `tools` 服务）
- 旧 relay 位图：`packages/dsh-image-relay/lib/{server,index}.js` → `http://127.0.0.1:8747`
- 架构与需求：`docs/ARCHITECTURE.md`；Mermaid 支持矩阵：`docs/MERMAID-SUPPORT.md`
- 自动测试：`npm test`；冒烟：`npm run test:smoke`；环境体检：`drawing-compat doctor --json`
- 全局接入（各 AI 宿主技能/规则）：`npm run install:agents`（只追加/更新 `drawing-compat` 标记块，旧文件有备份）；检查：`drawing-compat integrations --check` 或 `npm run install:agents -- --check`。

本仓库 `AGENTS.md`、各宿主适配文件与全局安装都由同一份规则生成，**所有 AI 学到的入口是同一个**：`drawing_render`（DSH）或 `drawing-compat render`（通用 CLI）。
