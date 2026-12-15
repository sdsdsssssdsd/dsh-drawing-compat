# drawing-compat · 绘图兼容层

> 让不同 AI Agent 用同一个入口处理图：Mermaid 默认复用本机 Typora 的真实导出器，HTML 页面用 Chromium 导出，原有的 `image-relay` 保留为位图参考分支。

仓库：<https://github.com/sdsdsssssdsd/dsh-drawing-compat>

## 统一入口

- **DSH 宿主**：原生工具 `drawing_render`，由 `dsh-image-relay` 插件注册，与旧 relay 设置面板同包保留。
- **其他 AI / CLI / 脚本**：`drawing-compat render <input> … --json`；或 `node packages/cli/bin/drawing-compat.mjs render … --json`。
- **三条内容分支**：`mermaid`（结构化图示）、`html`（页面/信息图）、`relay`（生成式位图参考）。
- **可编辑优先**：Mermaid 的原 `.mmd` / `.md` 与 HTML 的原 `.html` 是源；改源重跑。位图模型不替代结构图与精确数据图。

## Mermaid：默认优先本机 Typora 同源

当前机器上的 Typora 在 `resources/mermaid-export-menu.js` 配置了导出项目根，菜单的“导出 Mermaid”调用其中的 `export_html_pdf.py`。本仓库的 `packages/cli/src/typora.js` 读取同一 ROOT/Python，把输入先交给**同一个导出器**，而不是仿画 Typora 样式。PNG 还要通过像素非白校验；纯白文件不算交付：

| 项目 | Typora 同源默认行为 |
| --- | --- |
| 引擎 | `engine:"typora"`, `renderer:"typora-exact"`；Typora Mermaid 运行时与本地 `github.css` 决定实际样式和度量 |
| 格式 | `png`（默认，2× 设备像素）、`pdf`（单图裁剪的矢量导出）、`html`（Typora 页面，内嵌 Mermaid 源码和运行时，打开后渲染为 SVG，不是磁盘上的静态 SVG） |
| 多图 Markdown | `index` / `--index` 从 1 起，默认 1；一次一幅。要全部则逐个调用并给出各自 `out_dir` |
| 默认产物目录 | 输入旁的 `mermaid-export/`，与 Typora 菜单相同；`out_dir` / `--out-dir` 指定其他根目录，`out` / `--out` 必须是目录，不是单个文件名 |
| 输出结构 | `<root>/png/<name>@2x[-vN].png`、`<root>/<name>[-vN].pdf`、`<root>/<name>.html`、`_manifest.tsv`；`_fig/` 与 `_pdf/` 是 Typora 的工作文件/中间导出，版本号、归档规则由导出器管理 |
| 不可用选项 | 独立 `svg` 返回 `TYPORA_FORMAT_UNSUPPORTED`；非 2× `scale` 返回 `TYPORA_FIXED_SCALE`；主题固定由 Typora/github.css 决定，其他 `theme` 仅 warning 并忽略 |

环境要求：Node ≥ 20；同源导出需要本机 Typora 的自定义导出项目及 Python（当前 `python` 可解析，配合 Pillow 做 PNG 白底检测）。发现顺序：`DRAWING_COMPAT_TYPORA_EXPORTER` / `DRAWING_COMPAT_TYPORA_ROOT` → Typora 安装的菜单脚本里 `ROOT`。Windows 可由注册表 App Paths 找到 Typora 安装。没有导出器，或同源 PNG 经校验为纯白时，`renderer=auto` 会转到便携实现重出并在 `warnings` + `fallback` 明示；`renderer=typora` 则报 `TYPORA_NOT_AVAILABLE` / `TYPORA_BLANK_OUTPUT` 等类型化错误，不替换结果。

### 最小示例

```powershell
git clone https://github.com/sdsdsssssdsd/dsh-drawing-compat.git
cd dsh-drawing-compat
npm install
npm test

# 裸 .mmd → 输入旁的 mermaid-export/：Typora 同源 2× PNG + HTML，保留源
node packages\cli\bin\drawing-compat.mjs render examples\flow.mmd --json

# Markdown 第 2 幅 → PDF，指定根目录；仍有同次导出的 HTML
node packages\cli\bin\drawing-compat.mjs render examples\diagrams.md --index 2 --to pdf --out-dir out\design --json

# 也可把第 2 幅导出为 HTML
node packages\cli\bin\drawing-compat.mjs render examples\diagrams.md --index 2 --to html --out-dir out\design-html --json

npm run test:smoke
npm run doctor
```

在 DSH 中参数对应 `input`、`mode:"mermaid"`、`to:"png"|"pdf"|"html"`、可选 `index`、`out_dir`。省略 `out` 与 `out_dir` 时写输入旁 `mermaid-export/`。省略 `to` 默认 PNG。`title` 仅用于给裸 `.mmd` 生成的临时 Markdown 加题，不修改原文件。原 `.mmd`/`.md` 是可编辑源；PNG/PDF/HTML 都可从同一源重出。

### 显式便携引擎（非 Typora 同源）

仓库仍保留离线 Mermaid 12.4.1 + Chromium 的 `portable` 实现，给独立 SVG、自定义 `theme`/缩放、多图集合或 Typora 语法未覆盖的新图型使用；缺导出器或同源 PNG 纯白时，`auto` 也会回退到它。它**不**冒充 Typora 外观：显式选 `portable`，或由 `auto` 回退时在回执中写 `engine:"mermaid"`、`warnings` 与 `fallback`：

```powershell
drawing-compat render examples\flow.mmd --renderer portable --to svg --out out\flow.svg --theme paper --json
```

便携路径产出 SVG/PNG/PDF/HTML 及兄弟源文件；`npm run validate:mermaid` 实测 `mermaid@12.4.1` 的 **29/29 个内置图库条目**通过，缺少 Typora 外接的 ZenUML。另一个容易高估的数字是 30：图库有 30 条样例，但显式 `renderer=typora` 的 PNG 逐张做白底像素审计后，只能收下 **27 张真实内容图 + 1 张 `info` 版本占位图**（138×66，回执 `ok:true, degraded:true`）；`mindmap` 的 3392×24560 与 ZenUML 的 3392×24560 都是纯白，不能算图。`mindmap` 现在报 `TYPORA_BLANK_OUTPUT`，默认 `auto` 实测可转便携重出真实彩色 PNG（1248×934）；ZenUML 在本机独立导出器加载不到 Typora 编辑器外带的渲染器，前置报 `TYPORA_ZENUML_UNAVAILABLE`，`auto` 同样不伪造成功。两个引擎的结果分开记录，详见 [Mermaid 支持矩阵](docs/MERMAID-SUPPORT.md)。

## HTML 与 relay 分支

| 分支 | 输入 | 输出 |
| --- | --- | --- |
| `html` | `.html`/`.htm`；可加 `selector` 只导某区域，`width/height/scale/waitMs` 控制窗口 | `to=html` 归档源；`png`（默认整页）或 `pdf`（打印），同时保留源拷贝。该分支不走 Typora 目录 |
| `relay` | `mode:"relay"` + `prompt`，可选 `references` / `model` / `size` / `quality` | 通过本机 `http://127.0.0.1:8747` 出位图；默认写工作区 `out/relay-<时间戳>.png`；仅用于插画/氛围/位图参考 |

HTML 有明确 `mode=html` 或 `.html` 后缀便路由；否则 `.mmd/.mermaid/.md` 为 Mermaid。只给 prompt 时用 `mode=relay`。

## 回执、证据与限制

CLI `--json` 与 DSH 工具返回同一套结构。Typora 成功回执示例：

```json
{
  "ok": true,
  "branch": "mermaid",
  "kind": "mermaid",
  "engine": "typora",
  "renderer": "typora-exact",
  "format": "png",
  "vector": false,
  "editable": true,
  "primaryPath": "<输入目录>\\mermaid-export\\png\\flow@2x-v2.png",
  "outputDir": "<输入目录>\\mermaid-export",
  "artifacts": [
    {"role": "primary", "path": "…@2x-v2.png", "bytes": 49525},
    {"role": "html", "path": "…\\flow.html", "bytes": 133313},
    {"role": "source", "path": "…\\flow.mmd", "bytes": 413}
  ],
  "typora": {"sameExporterAsTyporaMenu": true, "theme": "github.css", "pngScale": 2}
}
```

实际字段以回执为准。模型不保证每次都新增版本号；目录名/文件名由 Typora 自身决定。PNG 是可重导出的位图交付物，不是矢量；`editable:true` 指保留 Mermaid 源。HTML 同源导出是活页面，须打开后由 Typora 内嵌运行时渲染。

错误为类型化对象（`error.code/details`）：无 Typora、Python 不可用、导出失败或超时、产物缺失、索引越界、格式/缩放不支持、输出路径不是目录等都不会伪装成功。环境体检 `drawing-compat doctor --json` 报 `typora.available/root/exporter/python`、`mermaidBackend` 与 relay 状态；relay `/healthz` HTTP 200 只说明服务可达，不代表已实际付费生图。

## 让各 AI 发现统一入口

`npm run install:agents` 由 `packages/cli/scripts/install-integrations.mjs` 把同一规则块和技能写入 DSH、Claude Code、Codex、Gemini CLI、Cursor、Windsurf、Cline、Roo、Kiro 以及通用 `~/.agents/skills`；本仓库的代理适配文件也从同一源生成。已有指令文件先在原目录备份为 `.bak-drawing-compat-<时间戳>`；重复运行幂等，`npm run agents:check` / `drawing-compat integrations --check --json` 检漂移。只写全局或项目用 `--global-only` / `--project-only`。

这项机制提供文件发现与统一指令，不等于每个第三方客服或闭源网页版已自动读取；已打开会话是否刷新技能取决于宿主缓存。真实调用证据需要检查具体宿主、工具回执和落盘产物。

## DSH 插件与迁移

`packages/dsh-image-relay` 是兼容保留原包名与 relay 端点的 DSH 插件：

- `POST /v1/images/generations`、`POST /v1/images/edits`、`GET /v1/models`、`GET /healthz`、`:8747`、设置面板、多通道与凭据引用均保留。
- `lib/drawing-tool.js` 用真实 `@deepseek-ai/dsh-tools` `defineTool` 注册 `drawing_render`，输入 `input/mode/to/renderer/index/out/out_dir/theme/title/scale/width/height/selector/wait_ms/prompt/references/...`；从工作区解析相对路径并调用同一核心库。
- 安装到 DSH profile 时让插件依赖指向本仓库包；修改宿主配置/重载按宿主约定执行。`doctor` 可核对在线工具与版本，但在线状态、工具表与一次真实调用的回执是不同证据。

凭据只从既有 DSH 配置/环境引用读取，不进仓库。详见 [插件 README](packages/dsh-image-relay/README.md)。

## 工程与验证

```text
packages/cli/                    npm 包 drawing-compat：render/detect/doctor/relay/integrations
packages/cli/src/typora.js       本机 Typora 导出器的同源桥
packages/cli/src/render.js       统一路由；便携 Mermaid、HTML、relay
packages/dsh-image-relay/        DSH 插件：旧 relay + drawing_render
skills/drawing-compat/SKILL.md   所有宿主共享的使用规则
docs/ARCHITECTURE.md             架构与回执契约
docs/MERMAID-SUPPORT.md          便携矩阵与 Typora 同源差异
scripts/validate-mermaid-matrix.mjs   便携引擎矩阵（29 内置通过，1 外接不支持）
scripts/validate-typora-matrix.mjs    Typora 同源按需实测（30 个样例）
```

- `npm test`：检测/错误、真实 Chromium 便携路径、真实 Typora 导出集成（PNG 与直接调用导出器逐字节对照、PDF、HTML、固定目录与类型化错误）、HTML、relay mock、安装器幂等性/备份、真实 DSH tool schema/execute。
- `npm run test:smoke`：本机 Typora 可用时走默认同源 PNG 并验证魔数/尺寸/目录；无 Typora 才走便携 SVG 并说明回退。
- `npm run validate:mermaid`：便携路径 29 个内置图类实际渲染；`zenuml` 单列为外部不支持。
- `npm run validate:typora -- --out out/typora-matrix`：显式同源路径按需审计 30 条样例，检查 PNG 魔数、尺寸、新产物及非白像素；纯白/外接不可用是失败，`info` 占位只能降级成功。耗时约数分钟；可用 `--id info`、`--id mindmap`、`--id zenuml` 单测。
- relay 自动测试只走本地 mock，不调用付费生图；真实 relay 仅健康探测。

许可证与第三方来源见 [LICENSE](LICENSE) 和 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
