# 绘图兼容层 · Mermaid 多图示例

## 1. 请求路由

```mermaid
flowchart TD
    Q["要画一张图"] --> K{"是流程/架构/时序/状态/关系等结构化图示？"}
    K -- "是" --> M["mermaid 分支：改源重跑，交可编辑矢量"]
    K -- "否，页面/信息图" --> H["html 分支：浏览器渲染"]
    K -- "位图参考/创意视觉" --> R["relay 分支：image-relay"]
```

## 2. 调用时序

```mermaid
sequenceDiagram
    autonumber
    participant U as 用户/任意 AI
    participant L as drawing-compat
    participant B as 本机浏览器
    U->>L: 提交 .mmd / mermaid 围栏
    L->>L: 检测分支、读取主题
    L->>B: Mermaid 12 解析 + 渲染
    B-->>L: SVG 矢量
    L-->>U: SVG / HTML + 可编辑源
```

## 3. 数据关系

```mermaid
erDiagram
    REQUEST ||--|| DIAGRAM : produces
    DIAGRAM ||--|{ ARTIFACT : "may render to"
    ARTIFACT {
        string role
        string format
        int bytes
    }
    DIAGRAM {
        string engine
        string source
        string theme
    }
```

## 4. 分支状态

```mermaid
stateDiagram-v2
    [*] --> Detected
    Detected --> Mermaid: mmd / fence
    Detected --> Html: page
    Detected --> Relay: prompt
    Mermaid --> Editable: SVG + source
    Html --> BrowserRender: PNG / PDF
    Relay --> RasterReference: b64_json
    Editable --> [*]
    BrowserRender --> [*]
    RasterReference --> [*]
```
