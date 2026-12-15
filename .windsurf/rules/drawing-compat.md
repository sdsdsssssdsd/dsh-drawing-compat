<!-- drawing-compat:start -->
## 绘图统一入口（drawing-compat，默认使用）

无论用哪个模型、哪个宿主，用户要画图时先走本项目的绘图兼容层，不要先调用通用图片生成工具：

- **DSH 宿主**：原生工具名 `drawing_render`（由 `dsh-image-relay` 绘图兼容层插件注册）。传入 `input`、`mode`、`to` 等；流程/架构/时序/状态/类/ER 等结构化图优先 Mermaid，页面信息图用 HTML，位图参考/创意视觉才用 `mode=relay`。
- **其他 AI / CLI / 脚本**：终端执行 `drawing-compat render <input> --to svg|png|pdf|html --json`；也可直接调用仓库里的 `node packages/cli/bin/drawing-compat.mjs render … --json`。Mermaid 支持 `.mmd` 或带 ```mermaid 围栏的 Markdown；HTML 支持 `.html` + 可选 `--selector`；位图参考才用 `--mode relay --prompt "…"`。
- **默认路由**：流程/架构/时序/状态/类图/ER/甘特/时间线/思维导图等 → Mermaid 可编辑矢量；自定义页面/信息图 → HTML（可导出 PNG/PDF，源保留）；封面/氛围/参考稿 → relay。不要在还有可编辑矢量路径时只交一张位图。
- **交付证据**：检查返回的 `ok`、`primaryPath`、`artifacts`；PNG 只是预览时同时给出可编辑源（`.mmd` / `.html`）与 SVG。细节、类别矩阵、示例见本仓库 `skills/drawing-compat/SKILL.md` 与 `docs/MERMAID-SUPPORT.md`。

<!-- drawing-compat:end -->