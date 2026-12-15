# drawing-compat · 绘图兼容层

> 一套让 **所有 AI Agent** 用同一个入口画图的兼容层：结构化图示优先输出可编辑的 Mermaid 矢量，页面与信息图走 HTML 渲染，原有的 `image-relay` 保留为位图参考分支。

仓库：<https://github.com/sdsdsssssdsd/dsh-drawing-compat>

## 为什么需要它

以前画图分散在三处：Typora 里的 Mermaid 渲染、浏览器里的 HTML、以及 `generate_image` / `image-relay` 的位图生成。对 AI 来说，每一处都要单独知道怎么调用；对用户来说，流程图拿到的常常是一张不可编辑的位图。

v2.0.0 把三者并入同一个工程：

1. **一个入口**：DSH 里的原生工具 `drawing_render`，其他宿主/脚本统一用 `drawing-compat render …`。两条路进入同一份 `renderDrawing` 实现。
2. **三条内容分支**：`mermaid` / `html` / `relay`，按“用户要的是什么图”选择，而不是按工具品牌选择。
3. **可编辑优先**：Mermaid 与 HTML 分支是源文件驱动，改源码再跑一条命令即可重出全部格式；PNG 只是预览。
4. **所有 AI 都能发现**：同一份规则可以写入主流 Agent 宿主的全局技能/指令位置和本仓库适配文件，新会话就会默认按此路由。
5. **旧 `image-relay` 全部迁入**：本地 OpenAI 兼容图像服务、插件、设置面板、凭据引用与 `drawing_render` 同在一个 CLI 包和一个 DSH 插件里。

## 三条分支

| 分支 | 适合什么 | 输入 | 输出与可编辑性 |
| --- | --- | --- | --- |
| `mermaid` | 流程图、架构图、时序图、状态机、类图、ER、甘特、时间线、思维导图、桑基、雷达、C4 等 | `.mmd` / `.mermaid`，或带 ```` ```mermaid ```` 围栏的 Markdown；一个 Markdown 可以有多张 | 可编辑 `.mmd` 源 + `.svg` 矢量 + 离线 `.html`；主产物可选 `svg` / `pdf` / `png` / `html`。选 `png` 也同时保留源与矢量。 |
| `html` | 自定义信息图、网页卡片、精确排版的数据展示、带样式的流程图 | `.html` | 源 `.html` 可直接改；导出整页或 `--selector` 指定区域为 PNG/PDF；要矢量可手写内联 SVG。 |
| `relay` | 封面背景、氛围图、海报底图、位图参考稿、插画草稿、参考图改风格 | `--prompt`，可选 `--reference` | 经本机 `image-relay` 出 PNG/WebP/JPG 位图；不可编辑，不用于替代结构化矢量终稿。 |

能力边界与实测矩阵见 [Mermaid 支持矩阵](docs/MERMAID-SUPPORT.md)。当前固定 Mermaid **12.4.1**，22 种图已实际渲染验证；新类别如果 Mermaid 上游支持，入口无需改路由即可渲染，失败会返回带类型的错误而不是假成功。

## 一分钟上手

环境：Node.js ≥ 20、npm；Mermaid / HTML 分支需要本机 Chrome 或 Edge（可用 `BROWSER` / `--browser` 指定路径）。Windows 已验证，浏览器发现逻辑也兼容常见 Linux/macOS 路径。

```powershell
git clone https://github.com/sdsdsssssdsd/dsh-drawing-compat.git
cd dsh-drawing-compat
npm install
npm test

# 统一入口：Mermaid 流程图 → 可编辑 SVG（同时归档源与 HTML）
node packages\cli\bin\drawing-compat.mjs render examples\flow.mmd `
  --mode mermaid --to svg --out out\flow.svg --theme paper `
  --title "绘图兼容层路由" --json

# 同一份 Markdown 里 4 张图 → 一份 PDF + 4 份 SVG + 4 份 mmd 源 + 一份 HTML
node packages\cli\bin\drawing-compat.mjs render examples\diagrams.md `
  --to pdf --out out\diagrams.pdf --json

# 体检：Mermaid 包、浏览器、离线 HTML 引擎、relay 可达性
node packages\cli\bin\drawing-compat.mjs doctor --json
```

实时聊天里需要发预览图时，把 `--to svg` 换成 `--to png --scale 2`；生成的 `out\flow.mmd` 与 `out\flow.svg` 仍是可编辑兄弟产物。PNG 不是唯一交付物。

工作区示例预览：

![Mermaid 流程图示例：统一入口三路分支](out/flow.png)

> 示例 PNG 位于被 `.gitignore` 忽略的 `out/`；干净克隆里运行上面的命令即可复现。源在 [examples/flow.mmd](examples/flow.mmd)。

### 让它成为一个命令

```powershell
npm link
drawing-compat --version
drawing-compat doctor --json
```

打包后：`npm pack --workspace drawing-compat` 可生成可安装 tarball；`dsh-image-relay` 也可单独 `npm pack --workspace dsh-image-relay`。

## 一个入口，三条分支怎么选

```mermaid
flowchart LR
    R["用户要一张图"] --> Q{"图的内容是什么？"}
    Q -- "流程 / 架构 / 时序 / 状态 / 类 / ER / 时间线等" --> M["mermaid：写 .mmd 源并渲染"]
    Q -- "自定义页面 / 信息图 / 精确布局" --> H["html：写 .html + CSS/SVG"]
    Q -- "氛围 / 插画 / 位图参考 / 改参考风格" --> I["relay：prompt 或参考图"]
    M --> E["可编辑 SVG / PDF / PNG + 源文件"]
    H --> P["HTML 源 + 区域 PNG / PDF"]
    I --> B["位图参考稿（不可编辑）"]
```

规则：

- 有结构化图示语义就走 **Mermaid**；要更自由的版式与样式走 **HTML**；要生成式位图才走 **relay**。
- Mermaid 新语法先在能力矩阵里确认，直接用统一入口试渲最小样例；成功就纳入可用类别。失败保留错误码，不退化成“假装画好了”，需要定制时走 HTML/CSS/SVG 手工布局。
- 论文、报告的精确数据与结构不交给生成式位图模型画；relay 只定参考构图或做非科研装饰图。

详细参数见 [架构与接口](docs/ARCHITECTURE.md)、完整 Agent 技能见 [skills/drawing-compat/SKILL.md](skills/drawing-compat/SKILL.md)。

## 接入所有 AI：同一份规则，各处可发现

在仓库根执行一次：

```powershell
npm run install:agents
drawing-compat integrations --check
```

安装器只写带 `<!-- drawing-compat:start -->` / `<!-- drawing-compat:end -->` 标记的幂等块；已有指令文件先在同目录生成 `.bak-drawing-compat-<时间戳>` 备份，再追加或替换这个块，块外内容保持不动。重复执行不会重复追加，`--check` 有漂移会以非 0 退出。

| 范围 | 写入位置 | 作用 |
| --- | --- | --- |
| 通用技能发现 | `~/.agents/skills/drawing-compat/SKILL.md` | 支持 Agent Skills 的宿主自动发现完整方法 |
| DSH | `~/.dsh/skills/drawing-compat/SKILL.md` + `~/.dsh/AGENTS.md` | 新会话读技能与全局指令，知道原生工具 `drawing_render` 与通用 CLI |
| Claude Code | `~/.claude/skills/drawing-compat/SKILL.md` + `~/.claude/CLAUDE.md` | Claude 的全局技能和全局规则 |
| Codex | `~/.codex/skills/drawing-compat/SKILL.md` + `~/.codex/AGENTS.md` | Codex 全局技能与指令 |
| Gemini CLI | `~/.gemini/skills/drawing-compat/SKILL.md` + `~/.gemini/GEMINI.md` | Gemini 全局规则 |
| Cursor / Windsurf / Cline / Roo / Kiro | `~/.cursor/rules`、`~/.windsurf/rules`、`~/.clinerules`、`~/.roo/rules`、`~/.kiro/steering` | 编辑器 Agent 全局规则 |
| 本仓库 | `AGENTS.md`、`CLAUDE.md`、`GEMINI.md`、`.github/copilot-instructions.md` 及各自 rules 目录 | 任何打开本仓的 Agent 从项目内就能发现入口 |

只写全局或只写项目：`npm run install:agents -- --global-only` / `--project-only`。写入其他主目录测试：`drawing-compat integrations --home <目录> --root <仓库> --check --json`。

> “让所有 AI 知道”落地为：规则文件已写入各宿主约定发现的位置 + CLI 在 PATH 中 + 仓库根有 `AGENTS.md`/技能。已经打开的旧会话是否立即读取技能取决于宿主缓存；新会话默认生效。第三方闭源网页版无法被改本地文件影响，需要在其自定义指令/项目知识中粘贴同一规则块。

## DSH 插件：原生 `drawing_render`

`packages/dsh-image-relay` 同时包含：

- 旧 `image-relay` 位图服务：`POST /v1/images/generations`、`POST /v1/images/edits`、`GET /v1/models`、`GET /healthz`，监听 `127.0.0.1:8747`；设置面板、凭据引用、多通道配置原样保留。
- 新 `drawing_render` 工具：与 `generate_image` 同一个 DSH 插件生态，但由 `tools` 服务注册，是进入 `renderDrawing` 的原生入口。返回 `{ok, branch, engine, kind, format, primaryPath, artifacts, editable, …}`。

工具参数（schema 由 `packages/dsh-image-relay/lib/drawing-tool.js` 定义）：

| 参数 | 说明 |
| --- | --- |
| `input` | `.mmd` / `.mermaid` / 含 mermaid 围栏的 `.md` / `.html`，相对当前工作区解析；`mode=relay` 可省 |
| `mode` | `auto`（默认）/ `mermaid` / `html` / `relay` |
| `to` | `svg` / `png` / `pdf` / `html`；省略按输出后缀或分支默认 |
| `out` | 输出路径；省略落在当前工作区 `out/` |
| `theme` / `title` | Mermaid 主题（默认 `paper`）/图题 |
| `scale` / `width` / `height` / `selector` / `waitMs` | 截图倍率与 HTML 区域渲染 |
| `prompt` / `references` | 仅 relay：提示词与参考图路径数组；沿用已配置 relay 模型与凭据 |

本机安装/更新 DSH 插件需要把插件链接进 profile 并重启 DSH（重启会中断当前会话，须先说明影响）。离线验证命令：

```powershell
npm test
# 其中 drawing_render definition… 测试加载真实 @deepseek-ai/dsh-tools，
# 验证 schema、workspace-relative 解析、工具 execute 真正产出 SVG/HTML/源。
```

卸载/回滚：本仓库不改上游 `@deepseek-ai/*` 文件；DSH profile 的链接修改前备份即可回退。未启用插件时其他宿主仍可用 CLI。

### image-relay 配置

配置在 `~/.dsh/profiles/<profile>/cordis.patch.yml`（`<profile>` 例如 `desktop`）覆盖：

```yaml
- id: image-relay
  config:
    enabled: true
    baseUrl: https://api.zhangsan.shop
    model: auto-image
    credentialRef: DSH_IMAGE_RELAY_KEY
    port: 8747
    timeoutMs: 300000
```

密钥只放 `~/.dsh/.credentials.yaml` 的 `refs.DSH_IMAGE_RELAY_KEY`，或同名环境变量；仓库与配置里没有明文。`channelsJson` 可配置多通道（格式与原插件一致）。详细说明见 [packages/dsh-image-relay/README.md](packages/dsh-image-relay/README.md)。

## 回执与产物

`renderDrawing` 返回统一结构，CLI `--json` 直接输出：

```json
{
  "ok": true,
  "branch": "mermaid",
  "engine": "mermaid",
  "format": "svg",
  "primaryPath": "E:\\绘图兼容层\\out\\evidence.svg",
  "editable": true,
  "artifacts": [
    {"role": "primary", "path": "…\\out\\evidence.svg", "bytes": 21418},
    {"role": "html", "path": "…\\out\\evidence.html", "bytes": 23880},
    {"role": "source", "path": "…\\out\\evidence.mmd", "bytes": 413}
  ]
}
```

- Mermaid 单图 `to=svg`：`primary` 是 SVG，另有 `html`、`source`。`to=png` / `pdf` 时另有独立 `svg`、`html`、`source`。
- 多图：编号 `-01`… 的源与 SVG、集合 HTML、集合 PDF/PNG 为主产物；`diagrams[]` 提供每图 `diagramType`、`width`、`height`、`sourceLines`。
- HTML 分支：`to=png|pdf` 时主产物是截图/打印件，另有 `source` 是原 HTML 拷贝；`to=html` 主产物是 HTML。
- 所有产物路径为绝对路径；输入相对路径按调用时 cwd（DSH 工具按工作区）解析。

## 工程结构

```text
drawing-compat/
├─ packages/
│  ├─ cli/                     # npm 包 drawing-compat
│  │  ├─ bin/drawing-compat.mjs
│  │  ├─ src/{render,detect,browser,doctor,html,relay,themes,errors}.js
│  │  ├─ scripts/install-integrations.mjs
│  │  └─ test/*.test.mjs
│  └─ dsh-image-relay/         # DSH 插件：旧 relay + 新 drawing_render
│     ├─ lib/{index,server,client,drawing-tool}.js
│     ├─ cordis.patch.yml
│     ├─ README.md / INSTALL.md
│     └─ test/drawing-tool.test.mjs
├─ skills/drawing-compat/SKILL.md   # 所有宿主共享的方法论
├─ examples/{flow.mmd,diagrams.md}
├─ docs/{ARCHITECTURE.md,MERMAID-SUPPORT.md}
└─ scripts/validate-mermaid-matrix.mjs
```

## 测试与可复现验证

```powershell
npm test                  # 16 个用例：Mermaid 多格式、HTML、relay、安装器、DSH 工具
npm run test:smoke        # 真实端到端冒烟，生成 SVG 并检查 relay 健康状况
node scripts/validate-mermaid-matrix.mjs   # 22 类 Mermaid 实际渲染矩阵，全部输出到 out/matrix/
npm run doctor
```

测试不会真正调用付费生图：relay 分支用本地 mock HTTP 服务器验证 `generate`（base64→文件）与 `edits`（multipart 参考图）路径；真实 relay 只做健康检查。Mermaid / HTML 测试真实启动本机 Chromium 渲染，不是字符串快照。

## License 与来源

本仓库以 MIT 许可发布（见 [LICENSE](LICENSE)）。`packages/dsh-image-relay` 的旧位图 relay、设置面板与凭据逻辑来自本机已有的 `image-relay` 插件工程，迁入后保持原功能；Mermaid、Playwright 等第三方依赖遵循各自许可，见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 友链式声明：这不是“又一个图像模型”

drawing-compat 不训练模型、不替代 Mermaid 或 Chromium。它是一个路由、渲染、归档、可发现性层：把已经好用的图（Typora-style Mermaid、HTML）变成任何 AI 都能稳定调用的工具，把不擅长画精确结构的位图模型留在它该在的参考稿车道上。
