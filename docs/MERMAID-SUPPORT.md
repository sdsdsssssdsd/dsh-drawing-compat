# Mermaid 支持矩阵与路由边界

引擎固定为 npm 包 `mermaid@12.4.1`，由本机 Chromium 无头渲染（与 Typora 的 Mermaid.js 渲染同路线，但主题默认 `paper` = 白底/蓝边/深色字）。**入口不按类型白名单分流**：任何 Mermaid 12 支持的语法都从同一个 `mermaid` 分支渲染；下面矩阵是**真实渲染验证过的能力**，不是限制列表。

## 实测矩阵（Mermaid 12.4.1，2026-12-15）

复现：`node scripts/validate-mermaid-matrix.mjs` → `out/matrix/` 输出每类的 `.mmd`、`.svg`、`matrix.receipt.json`。下表尺寸是 `paper` 主题、默认间距下的实际 SVG viewBox（像素）。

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
| `mindmap` | 思维导图/知识树 | `mindmap` + 缩进节点 | 647×427 | 首选；节点用 ASCII 标识+中文标签时注意括号 |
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

> “带引号中文/特殊字符”在各类别语法中宽容度不同；给 AI 的稳妥模板以 ASCII 标识符 + 引号中文标签为主。遇到 `MERMAID_RENDER_FAILED`，读回执里的 `error`/`details` 定位具体行，修正该图源码或切换 HTML 分支，不改变统一入口。

## 新类别更新策略

Mermaid 上游发布新类别时：

1. 先升级依赖 `mermaid`（保持精确版本，重新跑 `npm test` + 矩阵脚本；不要仅升锁文件不验证）。
2. 在 `scripts/validate-mermaid-matrix.mjs` 为它加最小语法样例与期望类型。
3. 通过的类别更新本矩阵；语法变更/不支持的提示清理规则在 `packages/cli/src/themes.js` / `browser.js` 中按实际错误调整。
4. 任何类别都能从同一入口渲染：`drawing-compat render file.mmd --to svg --out out/diagram.svg` 或 DSH `drawing_render({input,...})`，无需为每个类别新增工具或分支名。

## 脚本

```powershell
node scripts/validate-mermaid-matrix.mjs
```

输出 `out/matrix/<序号>-<类别>.{mmd,svg}` 与 `matrix.receipt.json`；每个 SVG 必须存在且包含 `<svg`，错误会使脚本失败退出。矩阵样例以 ASCII 标签为主以隔离语法差异；中文标签已在 `examples/` 及 20+ 类的实际渲染中核验，示例与测试覆盖见 `npm test`。
