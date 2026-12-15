# 架构与接口

## 总览（当前默认 = Typora Mermaid 同源）

```mermaid
flowchart TD
    U["用户 / AI"] --> D["DSH drawing_render"]
    U --> C["通用 CLI drawing-compat render"]
    D --> R["renderDrawing(options)"]
    C --> R
    R --> K{"分支"}
    K -- "Mermaid，renderer=auto/typora" --> T["本机 Typora 导出器 export_html_pdf.py"]
    T --> T1["PNG 2× / PDF / HTML；默认输入旁 mermaid-export/"]
    T --> T2["原 .mmd 或 .md 保留为可编辑源"]
    K -- "Mermaid，renderer=portable" --> P["Mermaid 12.4.1 + Chromium 便携路径"]
    P --> P1["SVG/PNG/PDF/HTML + 源"]
    K -- "HTML" --> H["Chromium 渲染页面 / selector / 打印"]
    K -- "relay" --> L["本机 image-relay HTTP 127.0.0.1:8747"]
    T1 --> Z["统一回执 primaryPath/artifacts/warnings"]
    T2 --> Z
    P1 --> Z
    H --> Z
    L --> Z
```

一个入口 **不等于只有一种 Mermaid 皮肤**。默认是把结构化 Mermaid 输入交给已安装 Typora 菜单所用的同一导出实现；`portable` 是明确标注来源的便携引擎，不是对 Typora 的像素近似。

## 分层

| 层 | 文件 | 责任 |
| --- | --- | --- |
| 共享规则 | `skills/drawing-compat/SKILL.md` | 路由、同源默认、格式/目录/错误与验收 |
| 宿主适配 | `packages/dsh-image-relay/lib/drawing-tool.js` | 真实 DSH `tools` 注册 `drawing_render`，workspace 相对路径映射，保留旧 relay |
| CLI | `packages/cli/bin/drawing-compat.mjs` | render/detect/doctor/relay status/integrations，`--json`、typed exit |
| 统一实现 | `packages/cli/src/render.js` | `renderDrawing(options)` 归一化、路由、回执、归档 |
| Typora 同源桥 | `packages/cli/src/typora.js` | 定位本机 Typora `mermaid-export-menu.js` 的 ROOT/Python；裸 `.mmd` 临时包装；调用同一 `export_html_pdf.py`；读取 `_manifest.tsv` 定位新产物；用 Pillow 检查 PNG 是否含非白像素，拒收纯白 |
| 便携 Mermaid / HTML | `packages/cli/src/{detect,browser,html,themes}.js` | Mermaid 12.4.1 离线运行时、Chromium 真渲染、便携主题与离线 HTML（`paper` 仅属于此路径） |
| relay | `packages/cli/src/relay.js`、`packages/dsh-image-relay/lib/{index,server,client}.js` | 旧 OpenAI 兼容位图端点/设置面板/凭据保留；测试 mock，不付费生图 |
| 分发 | `packages/cli/scripts/install-integrations.mjs` | 从同一规则生成宿主适配，marker 幂等、备份、漂移检查 |

## `renderDrawing(options)`

| 字段 | 类型/默认 | 说明 |
| --- | --- | --- |
| `input` | string，relay 可省 | `.mmd/.mermaid`、含 `mermaid` 围栏的 `.md/.markdown` 或 `.html/.htm` |
| `mode` | `auto|mermaid|html|relay`，默认 auto | `.html`→HTML；Mermaid 源→Mermaid；仅 prompt→relay |
| `renderer` | `auto|typora|portable`，默认 auto | 只作用于 Mermaid。auto：本机 Typora 导出器可用则先 `typora-exact`；缺器或 PNG 被判纯白时转 portable 重出，回执必须带 warning/fallback；`typora` 强制同源，缺器/纯白直接报错；`portable` 显式用旧路径。环境 `DRAWING_COMPAT_RENDERER` 可设默认，显式参数优先 |
| `to` | Mermaid 同源：`png|pdf|html`，默认 png；便携：`png|svg|pdf|html`；HTML：`png|pdf|html` | 同源 `svg` 给 `TYPORA_FORMAT_UNSUPPORTED`。不把格式要求偷偷转给别的引擎 |
| `index` | 1..N，默认 1 | 仅同源 Mermaid；选择 Markdown 第 N 幅 |
| `out_dir` | string，省略 `<输入目录>/mermaid-export` | Typora 同源导出根；绝对或按 cwd 解析；目录自动建；沿用 Typora 的 `_fig/`、`_pdf/`、最终格式目录/文件、版本命名与 `_manifest.tsv` |
| `out` | string | 便携/HTML/relay 的单产物路径（省略 portable 默认 `out/<slug>.<ext>`、HTML `out/<name>.<to>`、relay `out/relay-<时间戳>.png`）。同源模式下若提供必须是目录，等价于 `out_dir`；单文件路径报 `OUTPUT_PATH_MUST_BE_DIRECTORY` |
| `theme` | 同源忽略非 Typora 主题并 warning；便携默认 `paper` | 同源实际使用 Typora/github.css；便携 `paper/default/base/neutral/forest/dark...` 是独立主题，不能称 Typora 复刻 |
| `title` | string | 同源裸 `.mmd` 临时包装文件的标题；不修改输入。便携用于 HTML 包装题名 |
| `scale` | 同源固定 2；便携默认 2 | 同源任何非 2 值报 `TYPORA_FIXED_SCALE`；便携 PNG 可自定义 |
| `width`,`height`,`waitMs` | HTML/便携 | HTML 视口、额外等待；同源尺寸由 Typora 引擎/裁剪与 2× 决定 |
| `selector` | string | HTML 区域导出 |
| `prompt`,`references`,`model`,`size`,`quality`,`relayUrl` | relay | 仅位图参考，不参与 Mermaid/HTML；参考图走 edits，默认不强行指定模型 |
| `executablePath` | 自动 | portable/HTML Chromium 路径；同源不启动 Chromium |

Typora 配置发现：`DRAWING_COMPAT_TYPORA_EXPORTER` 可直指导出器 Python 文件；否则 `DRAWING_COMPAT_TYPORA_ROOT`；否则从 Windows Typora App Paths 找安装目录、读 `resources/mermaid-export-menu.js` 的 `ROOT`，再定位其下 `export_html_pdf.py`。解释器优先 `DRAWING_COMPAT_PYTHON`，其次 `PYTHON`，否则 `python`。桥会向导出器传 `--only <to> --index <N> --out-dir <root>` 与 UTF-8 环境，不改 Typora/导出器源文件。

## 回执

成功 `ok:true`。公用字段 `branch/kind/format/primaryPath/artifacts/editable/warnings`。

**Typora 同源**：`branch/kind:"mermaid"`, `engine:"typora"`, `renderer:"typora-exact"`, `vector`（pdf/html true，png false）, `editable:true`, `primaryPath`, `outputDir`, `artifacts` 至少 `primary`/`source`（PNG/PDF 另有 `html`）, `diagrams[{index,count,diagramType,width,height,sourceLines,startLine}]`（从 manifest/导出结果读）, `typora:{sameExporterAsTyporaMenu,root,exporter,python,theme:"github.css",pngScale:2,index,outDir,exporterExitCode}`。读取 `_manifest.tsv` 的 Final 输出确定本次 primary，避免把旧版本当新产物。PDF/HTML 的源是原 `.mmd/.md`，HTML 角色是 Typora 页面。PNG 必须含非白 ink；纯白抛 `TYPORA_BLANK_OUTPUT`，ZenUML 在调用前抛 `TYPORA_ZENUML_UNAVAILABLE`。`info` 是唯一允许上游 exit 1 的窄例外：仅当本轮新生成的 PNG 结构有效、尺寸 138×66 且含版本号 ink 时收下，回执 `degraded:true`、`typora.exporterExitCode:1` 并带 warning；不是完整同源成功。

**便携**：`engine:"mermaid"`, `renderer:"portable"`，旧回执兄弟产物规则保持——SVG 同时有 html/source，PNG/PDF 另有 svg/html/source，多图编号与集合。可有 warnings（含缺 Typora 回退原因）。`auto` 因 Typora PNG 纯白而回退时额外有 `requestedRenderer:"auto"`、`fallback:{from:"typora",reason:"TYPORA_BLANK_OUTPUT",diagramType}`，并说明最终样式不是 Typora 同源。旧文档笼统的 `engine:"mermaid"` 只用于便携，不回混同源。

**HTML**：`engine:"chromium"`, 主产物 + `source`；**relay**：`engine:"image-relay"`，保存位图。

所有路径为绝对路径。类型化错误：`TYPORA_NOT_AVAILABLE`、`TYPORA_PYTHON_NOT_FOUND`、`TYPORA_FORMAT_UNSUPPORTED`、`TYPORA_FIXED_SCALE`、`DIAGRAM_INDEX_OUT_OF_RANGE`、`OUTPUT_PATH_MUST_BE_DIRECTORY`、`TYPORA_EXPORT_FAILED`、`TYPORA_EXPORT_TIMEOUT`、`TYPORA_OUTPUT_MISSING`、`TYPORA_BLANK_OUTPUT`、`TYPORA_ZENUML_UNAVAILABLE`、`TYPORA_PNG_INSPECTION_FAILED`，以及便携/HTML/relay 原有 typed errors。

## 验证边界

同源验收由真实 Typora 导出器执行：正常样例的 PNG 与直接调用同导出器的 PNG SHA-256 逐字节一致；PDF/HTML/manifest/目录独立核验；PNG 还须有非白像素。图库 30 条原始样例经白底审计后：27 张真实内容 PNG 有 ink，`info` 只是一张降级接受的版本占位（上游因裁后小于 3000 字节阈值返回 exit 1），`mindmap` 产出纯白被拒并可由 auto 转便携重出，ZenUML 在本机独立导出器里是相同纯白且已被前置拒绝。便携 Mermaid 12.4.1 内置路径实测 29/29，不含外部 ZenUML。两套矩阵分开取回执；不要仅凭“命令 exit 0 + PNG 魔数/体积”就判图成功——那份旧口径曾把纯白图误记通过。DSH 工具 definition/execute 测试证明代码接线，宿主实际 reload 与真实调用要有 runtime 工具表/回执证据。
