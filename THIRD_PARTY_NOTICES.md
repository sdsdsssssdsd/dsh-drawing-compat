# Third-party notices

drawing-compat 自身以 MIT 许可发布；运行时依赖/开发依赖保留各自许可：

| 组件 | 用途 | 许可 | 主页 |
| --- | --- | --- | --- |
| Mermaid | 将 Mermaid 源码渲染为 SVG | MIT | <https://github.com/mermaid-js/mermaid> |
| playwright-core | 无头 Chromium 驱动（本包不下载浏览器，使用本机 Chrome/Edge） | Apache-2.0 | <https://github.com/microsoft/playwright> |
| Node.js 内置模块 | 文件/HTTP/测试等 | MIT 类 | <https://nodejs.org/> |

DSH 插件使用宿主已提供的可选 peer 依赖（`@deepseek-ai/dsh-tools`、`@deepseek-ai/schemastery`），不把它们或宿主官方源码打包进本仓库。各依赖的完整许可文本随 `npm install` 安装在 `node_modules/<包>/LICENSE*`，或在上述主页查看。

`packages/dsh-image-relay` 的原始 image-relay 代码来自本机既有工程，由项目所有者并入本仓库；该包 `package.json` 声明 MIT。
