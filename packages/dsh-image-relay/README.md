# dsh-image-relay · 2.0.0

DSH 的**绘图兼容层插件**。保留原 `image-relay` 位图能力，并在同一插件里新增统一入口工具 `drawing_render`。仓库总览见根 [README](../../README.md)，架构与参数见 [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md)。

## 两个功能一份部署

| 功能 | 入口 | 说明 |
| --- | --- | --- |
| 统一绘图 | DSH 原生工具 `drawing_render`；其他宿主用 `drawing-compat render` | `mermaid` 可编辑矢量 / `html` 页面信息图 / `relay` 位图参考三分支共用 `renderDrawing`。 |
| 旧 relay 兼容 | `generate_image` / `edit_image` → `dsh-image-gen` (openai-compat) → `http://127.0.0.1:8747/v1/images/*` | 将只提供 `/v1/chat/completions` 的绘图中转站包装成标准 OpenAI 图像接口。 |

`apply()` 先启动（或保持）原 HTTP relay，再惰性 `ctx.inject(['tools'])` 注册 `drawing_render`。即使宿主没有 `tools` 服务，旧 relay 仍正常运行；注册错误只记录告警，不拖垮 8747 服务。

## 文件

- `lib/index.js` — Cordis `apply/Config`；旧 relay server 生命周期、凭据解析、可选的 `drawing_render` 注册。
- `lib/server.js` — `GET /healthz`、`GET /v1/models`、`POST /v1/images/generations`、`POST /v1/images/edits`。
- `lib/client.js` — 设置面板（表单、Key 引用、恢复默认、保存后即时生效；端口改动需重启）。
- `lib/drawing-tool.js` — `defineTool` schema + 工作区相对路径解析 + `renderDrawing` 执行与 JSON 回执。
- `cordis.patch.yml` — 默认配置与面板元数据。

## 配置（profile 的 `cordis.patch.yml`）

```yaml
- id: image-relay
  config:
    enabled: true
    baseUrl: https://api.zhangsan.shop
    model: auto-image
    credentialRef: DSH_IMAGE_RELAY_KEY
    port: 8747
    style: ''
    timeoutMs: 300000
    channelsJson: ''
```

`dsh-image-gen` 侧沿用：

```yaml
- id: image-gen
  config:
    provider: openai-compat
    openaiCompatBaseURL: http://127.0.0.1:8747/v1
    openaiCompatModel: auto-image
```

密钥解析顺序：`~/.dsh/.credentials.yaml` 的 `refs.<credentialRef>` → 同名环境变量 → 宿主 credentials 服务。Key 永远不进配置或仓库；`/healthz` 只暴露来源与长度。

## `drawing_render` 成功返回示例

```json
{
  "ok": true,
  "branch": "mermaid",
  "engine": "mermaid",
  "kind": "mermaid",
  "format": "svg",
  "vector": true,
  "editable": true,
  "primaryPath": "E:\\绘图兼容层\\out\\flow.svg",
  "artifacts": [
    {"role": "primary", "path": "E:\\绘图兼容层\\out\\flow.svg", "bytes": 21418},
    {"role": "html", "path": "E:\\绘图兼容层\\out\\flow.html", "bytes": 23880},
    {"role": "source", "path": "E:\\绘图兼容层\\out\\flow.mmd", "bytes": 413}
  ]
}
```

工具失败抛 typed error 或返回 `{ok:false, code, error}`；不要把无产物的失败当绘图完成。DSH 相对路径以当前工作区为基准；`references` 解析为绝对文件后经本地 relay `/v1/images/edits` 发送。

## relay 原行为与边界

- 只监听 `127.0.0.1:<port>`；卸载自动关闭。端口被占每 30s 重试，最多 240 次（2 小时），旧进程退出后接管，不必重启宿主。
- 上游单张约 30–60s，最终尺寸由中转站决定，`size` 转成比例提示，`n` 上限 2。回复中的 `<think>` 块过滤；无图链回 502 并附原文摘要。
- 设置页字段标 `.volatile()` 才会发布；表单由 `lib/client.js` 注册在 `plugins.item`；保存即时生效（端口例外）。客户端 bundle 在启动时组合，修改客户端代码后需重启桌面端。
- 静态 `inject` 必须含 `remote.credentials`，否则 Key 状态 Promise 可能不 settle；Remote 调用有超时与重试。
- 多通道 `channelsJson`：JSON 数组，每项含 `id/baseUrl/model/credentialRef`（可选 `models`）。请求体 `model` 命中哪条就按哪条转发，否则走默认通道。

## 排查

```powershell
Invoke-WebRequest http://127.0.0.1:8747/healthz -UseBasicParsing
node packages/cli/bin/drawing-compat.mjs doctor --json
```

日志前缀：`[image-relay]`（旧服务），`[drawing-compat]`（工具注册/入口）。`relay` health 失败时先看 8747 是否有旧 DSH 进程占用；`drawing_render` 的 Mermaid/HTML 分支不依赖 relay 健康，仍可独立工作。
