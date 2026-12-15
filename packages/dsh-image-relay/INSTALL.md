# dsh-image-relay 2.0.0 安装说明

本包是 DSH 插件（旧 `image-relay` + 新 `drawing_render` 统一绘图工具）。不含密钥、`node_modules` 或历史备份。

## 前置

- DSH 桌面端已安装并能启动；Node.js ≥ 20；
- 建议同时安装 `dsh-image-gen`（旧 `generate_image` 兼容路由需要；`drawing_render` 的 Mermaid/HTML 分支本身直接由本插件注册，不依赖 `dsh-image-gen`）；
- Mermaid/HTML 渲染使用本机 Chrome 或 Edge；没有时设置 `BROWSER` 为浏览器可执行文件。

## 本机/开发者直接链接

1. 将本仓库克隆到固定位置（例 `<path-to-repo>`），在根目录 `npm install`。
2. 在 DSH profile（Windows 默认 `%USERPROFILE%\.dsh\profiles\desktop\package.json`）的 `dependencies` 加：

   ```json
   "dsh-image-relay": "link:<path-to-repo>/packages/dsh-image-relay"
   ```

   并在该 profile 的 bundle/plugin 清单（`package.json` 的 `dsh.profile.bundles` 或实际宿主版本对应清单）中加 `"dsh-image-relay"`。官方包文件不要修改；profile 文件改动前备份。
3. 如需旧 relay：在 profile 的 `cordis.patch.yml` 配置 baseUrl/model/credentialRef/port（见包内 `cordis.patch.yml` 与 README）。
4. 重启 DSH（会中断当前会话；先保存工作）。卸载时移除 link/清单条目并重启即可回滚。

## 发布包安装

`npm pack --workspace dsh-image-relay` 生成 tarball 后，在 profile 里以 `file:` 指向 tarball 或解压目录；配置文件同样只写链接路径。

## 验收

```powershell
# 1) relay（仅旧位图分支）
Invoke-WebRequest http://127.0.0.1:8747/healthz -UseBasicParsing
# 2) 统一入口
node packages/cli/bin/drawing-compat.mjs render examples/flow.mmd --to svg --out out/flow.svg --json
# 3) 插件工具本体（无需真实重启）
npm test
```

DSH 新会话的 `drawing_render` 调用应返回 `ok:true` 和落盘的 `primaryPath`、`artifacts`；输入相对路径基于当前工作区。

## 迁移说明

v2.0.0 合并原 v1.5.x 的 relay/server/client 逻辑，新增统一工具与 CLI；配置键保持兼容。健康检查 `version` 更新为 `2.0.0`，`probe` 仍为 `channels-v1`。原工程文件保存在本仓库 `packages/dsh-image-relay`，作为唯一上游源码继续维护。
