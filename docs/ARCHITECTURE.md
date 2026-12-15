# 架构与接口

## 总览

```mermaid
flowchart TD
    U["用户 / 任意 AI"] --> D["DSH 原生 drawing_render"]
    U --> C["通用 CLI drawing-compat render"]
    D --> R["renderDrawing(options)"]
    C --> R
    R --> K{"detect / mode"}
    K -- "mmd / mermaid fence" --> M["Mermaid 12.4.1 in Chromium"]
    K -- ".html" --> H["Chromium 打开本地 HTML"]
    K -- "prompt / relay" --> L["image-relay HTTP 127.0.0.1:8747"]
    M --> M1["SVG 矢量"]
    M --> M2["独立离线 HTML"]
    M --> M3["源 .mmd 归档"]
    M1 --> Z["产物回执 artifacts + primaryPath"]
    H --> Z
    L --> Z
```

## 分层

| 层 | 文件 | 责任 |
| --- | --- | --- |
| 技能/规则 | `skills/drawing-compat/SKILL.md` | 教 Agent 如何从用户意图选分支、调用入口、验收和交付；安装器分发到各宿主。 |
| 宿主适配 | `packages/dsh-image-relay/lib/drawing-tool.js` | 用 DSH `tools` 服务注册 `drawing_render`；把工具参数映射为 `renderDrawing`，相对路径按工作区解析。 |
| 稳定入口 | `packages/cli/bin/drawing-compat.mjs` | `render` / `detect` / `doctor` / `relay status` / `integrations`；文本与 `--json` 输出；typed error 退出码 1。 |
| 统一实现 | `packages/cli/src/render.js` | `renderDrawing(options)`：输入归一化、分支检测、产物命名与归档、回执。 |
| 分支实现 | `src/detect.js`, `src/browser.js`, `src/html.js`, `src/relay.js`, `src/themes.js` | Mermaid 围栏解析、浏览器发现与真实渲染、离线性 HTML 包装、OpenAI 兼容 relay 客户端。 |
| 旧 relay 服务 | `packages/dsh-image-relay/{lib,server.js,cordis.patch.yml}` | 在 DSH 宿主里监听 8747，把中转站 `/v1/chat/completions` 响应里的图链接转成标准 `/v1/images/*` 响应。保留原面板与配置。 |
| 可发现性 | `packages/cli/scripts/install-integrations.mjs` | 同一规则/技能的 CANONICAL 分发、marker 幂等更新、备份、`--check`。 |

## `renderDrawing(options)` 选项

从 `drawing-compat/render` 导入：

```js
import { renderDrawing } from 'drawing-compat/render'
const receipt = await renderDrawing({ input: 'examples/flow.mmd', to: 'png', theme: 'paper' })
```

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `input` | string | — | `.mmd`/`.mermaid`/`.md`/`.markdown` 或 `.html`；`mode=relay` 时可省略。 |
| `mode` | `auto|mermaid|html|relay` | `auto` | `auto` 下：有 `prompt` 且无 input → relay；后缀 `.html/.htm` → html；`.mmd/.mermaid` 或含 mermaid 围栏 → mermaid；否则报 `UNKNOWN_INPUT`。 |
| `to` | `png|svg|pdf|html` | 按输出后缀，否则 `png` | 主产物格式。mermaid 分支支持全部；html 分支支持 `html|png|pdf`；relay 输出位图（不接受 `to` 之外的强制矢量）。 |
| `out` | string | `out/<slug>.<ext>` | 主产物或目录；同栈产物放在主产物同目录。 |
| `theme` | `paper|neutral|forest|dark|default|base` | `paper` | Mermaid 主题别名：`paper`/`default`/`base` 都走 Mermaid `base` 并覆盖为白底蓝线论文风；`neutral`/`forest`/`dark` 透传。 |
| `title` | string | — | 图题，写入 Mermaid HTML wrapper；不影响 Mermaid 图自身节点。 |
| `scale` | number | 2 | PNG 设备像素比。 |
| `width`,`height` | number | 1440,900 | HTML 分支视口尺寸（Mermaid PNG 按实际图尺寸乘 `scale`）。 |
| `selector` | string | — | HTML 分支仅截图/打印该 CSS 选择器区域；不存在报 `SELECTOR_NOT_FOUND`。 |
| `waitMs` | number | 0 | 截图/打印前额外等待渲染的毫秒数。 |
| `timeoutMs` | number | 实现默认 | 浏览器导航/等待总超时。 |
| `relayUrl` | string | `http://127.0.0.1:8747` | relay 服务根地址（不带 `/v1`）；DSH 工具自动用当前配置的端口。 |
| `prompt` | string | — | relay 提示词。 |
| `references` | string[] | — | relay 参考图路径，逐张读入 multipart 发 `/v1/images/edits`。 |
| `model`,`size`,`quality` | string | relay 配置 | 仅 relay 请求参数；默认沿用 `image26` / 已配置模型，CLI 不强行指定模型。 |
| `executablePath` | string | 自动 | 浏览器可执行文件；也读 `BROWSER` 环境变量。 |

## 回执

成功时 `ok:true`，字段：

```json
{
  "ok": true,
  "branch": "mermaid|html|relay",
  "engine": "mermaid|chromium|image-relay",
  "kind": "mermaid|html|relay",
  "format": "svg|png|pdf|html|webp|jpg…",
  "vector": true,
  "editable": true,
  "primaryPath": "/abs/path/to/primary",
  "artifacts": [{"role": "primary|svg|html|source|pdf|png", "path": "/abs/path", "bytes": 123}],
  "diagrams": [{"index": 1, "diagramType": "flowchart-v2", "width": 556, "height": 530, "sourceLines": 5, "startLine": 6, "svgPath": "…"}],
  "warnings": []
}
```

- `artifacts` 永远包含 `primary`；每个文件写入后用 `stat.size` 回填 `bytes`。
- Mermaid `to=svg` 时 `primary` 是 SVG；`to=png/pdf` 时 `primary` 是位图/文档，独立 `svg` 角色同时列出。`source` 每个图一份 `.mmd`，多图编号 `-01` 起。
- `engine=mermaid` 代表渲染引擎；`vector` 对 Mermaid svg/pdf/HTML 分支为真；relay 位图为假。
- 错误：抛出的 Error 带 `.code` 与 `.details`；CLI `--json` 把 `{ok:false,code,error}` 打到 stderr 并 exit 1。常见：`FILE_NOT_FOUND`、`NO_MERMAID_BLOCK`、`MERMAID_RENDER_FAILED`、`BROWSER_NOT_FOUND`、`BROWSER_LAUNCH_FAILED`、`HTML_SELECTOR_NOT_FOUND`、`RELAY_UNREACHABLE`、`RELAY_HTTP_ERROR`、`RELAY_NO_IMAGE`、`RELAY_INVALID_IMAGE`、`UNSUPPORTED_FORMAT`。

## DSH 工具接线

`lib/index.js#apply(ctx, config)` 先起或复用原 relay server，然后 `ctx.inject(['tools'], sctx => registerDrawingTool(sctx.tools,...))`。`drawing-tool.js` 用 `ctx.tools.register(defineTool({...}))`。schema 采用 DSH value-schema DSL（不是通用 JSON Schema）：对象属性内 `required:true`、顶层 `additionalProperties:false`；输出 `additionalProperties:true` 允许未来字段扩展。工具返回 JSON 字符串或对象；真实测试加载 `@deepseek-ai/dsh-tools` 并对一次 SVG 渲染 execute 验证。

## relay 兼容分支

保留的原协议：

| 方法/路径 | 作用 |
| --- | --- |
| `GET /healthz` | 版本、探测状态、通道/凭据可用性（不暴露密钥） |
| `GET /v1/models` | 列出配置中可用模型 |
| `POST /v1/images/generations` | JSON prompt → 经中转站 chat/completions 出图 → `b64_json`/URL |
| `POST /v1/images/edits` | multipart：prompt 与参考图 → 同上 |

`packages/cli/src/relay.js` 是独立于 DSH 的轻量客户端，用于 CLI 的 `mode=relay`；它不会读取/写入密钥，不发请求到上游中转站，只访问本地 `relayUrl`。需要真实生图时先确保 DSH 的 `dsh-image-relay` 在 8747 上健康且凭据已配置。测试只用 mock server；默认不回显 key。

## 可发现性/安装协议

`install-integrations.mjs` 导出 `INSTRUCTION_BLOCK`、`upsertBlock()`、`getTargets(home,root)`、`applyIntegrations({home,root,scope,check})`。对 instructions/rules 文件：

1. 文件不存在：写宿主包装头（如 Cursor `.mdc` frontmatter）+ 标记块。
2. 已存在但无标记：先备份，保留原文并追加标记块。
3. 已有标记：只替换标记内内容，标记外前后文原样保留；内容相同则 `unchanged`。
4. skill 文件是独立整文件安装（canonical `SKILL.md` 精确复制/更新）；覆盖前备份。

安装目标清单见根 README。`--check` 不写文件；有需要创建/更新的目标退出码 1。可传入隔离 `--home`/`--root` 做无污染测试（见 `packages/cli/test/integrations.test.mjs`）。

## 安全与边界（工程事实）

- relay 只监听 `127.0.0.1`；上游凭据只从本机 credentials/env 读取，日志和回执不带明文。
- `out/`、`consult/`、`node_modules/` 不入库；测试断言的示例不构成对真实上游生图服务的付费调用。
- HTML/Mermaid 渲染在本地浏览器无头执行页面脚本；只应渲染你信任的 HTML/图表源，不应把不可信页面当数据直接渲染。
