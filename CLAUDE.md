<!-- drawing-compat:start -->
## 绘图统一入口（drawing-compat，默认使用）

无论哪个模型、哪个宿主，画图先走绘图兼容层，不要默认用通用位图生图工具：

- **DSH 宿主**：原生工具名 `drawing_render`（由 `dsh-image-relay` 注册）。传入 `input`、`mode`、`to`，可选 `renderer`、`index`、`out_dir`。流程/架构/时序/状态/类/ER 等结构化图走 Mermaid；页面信息图走 HTML；只有封面、氛围图、位图参考才用 `mode=relay`。
- **其他 AI / CLI / 脚本**：`drawing-compat render <input> … --json`（不在 PATH 时 `node packages/cli/bin/drawing-compat.mjs render … --json`）。Mermaid 输入 `.mmd` 或含 ```mermaid 围栏的 `.md`；HTML 输入 `.html` 可加 `--selector`；位图参考用 `--mode relay --prompt "…"`。
- **Mermaid 默认优先本机 Typora 同源**：不指定 `renderer`（或 `renderer=auto`）且发现本机导出器时，先复用它的 Mermaid 导出；格式 `png|pdf|html`，默认 PNG 2×、主题 github.css；`.md` 用 `index`（从 1 起，默认 1）选图；产物默认写到输入旁的 `mermaid-export/`（`--out-dir` 可指定根目录）。原件 `.mmd`/`.md` 是可编辑源；要独立 SVG/自定义主题/缩放用 `renderer=portable`。缺导出器，或同源 PNG 经像素校验为纯白时，auto 才转便携重出并在 `warnings/fallback` 明示（`engine:"mermaid"`，不是 Typora 同源）；显式 `renderer=typora` 不替换、直接报类型化错误。
- **其余路由**：自定义页面/信息图 → `mode=html`，`to=png|pdf|html`；封面/氛围/参考稿 → relay。不要在还有可编辑源路径时只交一张位图。
- **交付证据**：核对回执 `ok/engine/renderer/primaryPath/artifacts/warnings/degraded/fallback`；Typora 回执 engine=`typora`，PNG 是位图但可重导出；同时给出可编辑源与导出目录。`info` 仅版本占位（降级成功），不要把占位图或纯白 PNG 当正式图；ZenUML 在本机独立导出器不可用。细节见 `skills/drawing-compat/SKILL.md`、`docs/ARCHITECTURE.md`、`docs/MERMAID-SUPPORT.md`。

<!-- drawing-compat:end -->