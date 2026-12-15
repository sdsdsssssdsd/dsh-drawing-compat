import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { renderDrawing } from '../../cli/src/render.js'

async function loadDefineTool() {
  try {
    return (await import('@deepseek-ai/dsh-tools')).defineTool
  } catch {
    // Workspace installs can resolve through the active DSH profile even when
    // this package lives in another directory.
    const home = process.env.DSH_HOME || path.join(process.env.USERPROFILE || process.env.HOME || '', '.dsh')
    const candidates = [
      path.join(home, 'profiles', 'desktop', 'node_modules', '@deepseek-ai', 'dsh-tools', 'lib', 'index.js'),
      'E:\\deepseek harness\\resources\\app\\dsh\\node_modules\\@deepseek-ai\\dsh-tools\\lib\\index.js',
    ]
    for (const candidate of candidates) {
      try {
        const mod = await import(pathToFileURL(candidate).href)
        if (typeof mod.defineTool === 'function') return mod.defineTool
      } catch {
        // Try the next known host path.
      }
    }
    return null
  }
}

const TOOL_DESCRIPTION = `统一的绘图兼容层入口（drawing-compat）。当用户要画任何图、流程图、架构图、时序图、状态图、类图、ER 图、甘特图、时间线、思维导图、数据关系或可视化页面时优先调用本工具，不要先找 generate_image。

路由规则：
- 流程/架构/时序/状态/类图/ER/甘特/时间线/思维导图等结构化图示：传 input=.mmd 或在 Markdown 中写 mermaid 围栏，mode=mermaid，to=svg|html|pdf|png。可直接编辑源文件后重跑，SVG/PDF/HTML 保留矢量。
- 自定义页面/信息图：传 input=.html，mode=html，to=png|pdf|html；可加 selector 只截图中某个区域。
- 位图参考稿、海报背景、创意视觉、照片风插画、需要 image-relay 的位图：mode=relay，传 prompt；可选 references 传参考图路径或 model/size。不要把流程或精确数据图只做成位图。

默认把产物写到当前工作区 out/ 下；mermaid 分支会同时归档 .mmd 源、.svg 矢量、.html 和主输出。返回值里的 artifacts 是实际落盘证据，向用户报告 primaryPath 与可编辑源。`

export function createDrawingToolDefinition(defineTool) {
  if (typeof defineTool !== 'function') throw new TypeError('defineTool is required')
  return defineTool({
    name: 'drawing_render',
    description: TOOL_DESCRIPTION,
    parameters: {
      input: { type: 'string', description: '输入文件路径（可相对当前工作区）：.mmd/.mermaid、含 mermaid 围栏的 .md、或 .html/.htm。relay 位图模式可省略。' },
      mode: { type: 'string', enum: ['auto', 'mermaid', 'html', 'relay'], description: '分支；默认 auto。流程等结构化图用 mermaid，页面用 html，位图参考用 relay。' },
      to: { type: 'string', enum: ['png', 'svg', 'pdf', 'html'], description: '输出格式。mermaid 默认 png，但同时保留 svg/html/source；html 分支支持 png/pdf/html。' },
      out: { type: 'string', description: '输出路径（相对当前工作区）。省略时为 out/<输入名>.<to>。' },
      theme: { type: 'string', enum: ['paper', 'neutral', 'forest', 'dark', 'default', 'base'], description: 'Mermaid 主题，默认 paper（学术论文白底）。' },
      title: { type: 'string', description: 'Mermaid 图题。' },
      prompt: { type: 'string', description: 'relay 位图分支的完整提示词；只有位图参考/创意视觉才用它。' },
      references: { type: 'array', items: { type: 'string' }, description: 'relay 编辑/参考图路径列表（可选）。' },
      model: { type: 'string', description: 'relay 模型覆盖（可选，通常省略用默认）。' },
      size: { type: 'string', description: 'relay 尺寸（可选）。' },
      quality: { type: 'string', description: 'relay 质量档位（可选）。' },
      relay_url: { type: 'string', description: 'relay 地址覆盖（可选，默认 http://127.0.0.1:8747 或 DRAWING_COMPAT_RELAY_URL）。' },
      selector: { type: 'string', description: 'html 分支只截取该 CSS 选择器元素（仅 to=png）。' },
      width: { type: 'integer', description: 'html 分支视口宽度 px（可选）。' },
      height: { type: 'integer', description: 'html 分支视口高度 px（可选）。' },
      scale: { type: 'number', description: 'PNG 设备像素比，默认 2，范围 0.5–4。' },
      timeout_ms: { type: 'integer', description: '渲染/浏览器超时毫秒；relay 未单独给 relay_timeout_ms 时也可作上游超时。' },
      relay_timeout_ms: { type: 'integer', description: 'relay 上游超时毫秒，默认 300000。' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          ok: { type: 'boolean', required: true },
          engine: { type: 'string', required: true },
          branch: { type: 'string', required: true },
          kind: { type: 'string', required: true },
          format: { type: 'string', required: true },
          editable: { type: 'boolean' },
          vector: { type: 'boolean' },
          primaryPath: { type: 'string', required: true },
          artifacts: { type: 'array', required: true, items: { type: 'object', additionalProperties: true } },
          theme: { type: 'string' },
          title: { type: 'string' },
          note: { type: 'string' },
          notice: { type: 'string' },
          bytes: { type: 'integer' },
          model: { type: 'string' },
          mode: { type: 'string' },
          sourcePath: { type: 'string' },
          selector: { type: 'json' },
          viewport: { type: 'object', additionalProperties: true },
          diagrams: { type: 'array', items: { type: 'object', additionalProperties: true } },
        },
      },
      render: (_args, value) => {
        const lines = [`drawing-compat ✓ ${String(value.branch)} → ${String(value.format)}`]
        lines.push(`Primary: ${String(value.primaryPath)}`)
        if (Array.isArray(value.artifacts)) {
          const rest = value.artifacts.filter((a) => path.resolve(String(a.path)) !== path.resolve(String(value.primaryPath)))
          if (rest.length) {
            lines.push('Artifacts:')
            for (const item of rest) lines.push(`- ${String(item.role)}: ${String(item.path)} (${String(item.bytes)} bytes)`)
          }
        }
        if (value.note) lines.push(String(value.note))
        if (value.notice) lines.push(String(value.notice))
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute(args, exec) {
      const baseCwd = path.resolve(exec?.agent?.session?.header?.cwd || process.cwd())
      const resolveFromCwd = (p) => (p ? (path.isAbsolute(String(p)) ? String(p) : path.resolve(baseCwd, String(p))) : '')
      const input = resolveFromCwd(args.input)
      const references = Array.isArray(args.references) ? args.references.map(resolveFromCwd) : []
      const mode = args.mode || (args.prompt && !args.input ? 'relay' : 'auto')
      const to = args.to || 'png'
      let out = resolveFromCwd(args.out)
      if (!out) {
        if (mode === 'relay' || (!input && args.prompt)) out = path.join(baseCwd, 'out', `relay-${String(Date.now())}.png`)
        else if (input) out = path.join(baseCwd, 'out', `${path.parse(input).name}.${to}`)
      }
      return await renderDrawing({
        input,
        mode,
        to,
        out,
        theme: args.theme,
        title: args.title,
        prompt: args.prompt,
        references,
        model: args.model,
        size: args.size,
        quality: args.quality,
        relayUrl: args.relay_url,
        selector: args.selector,
        width: args.width,
        height: args.height,
        scale: args.scale,
        timeoutMs: args.timeout_ms,
        relayTimeoutMs: args.relay_timeout_ms || args.timeout_ms,
      })
    },
  })
}

export async function registerDrawingTool(tools, logger = console) {
  if (!tools || typeof tools.register !== 'function') {
    logger?.warn?.('[drawing-compat] tools service unavailable; drawing_render not registered')
    return null
  }
  const defineTool = await loadDefineTool()
  if (!defineTool) {
    logger?.warn?.('[drawing-compat] @deepseek-ai/dsh-tools not found; drawing_render not registered')
    return null
  }
  try {
    const dispose = tools.register(createDrawingToolDefinition(defineTool))
    logger?.info?.('[drawing-compat] registered tool drawing_render (mermaid/html/relay unified entry)')
    return dispose
  } catch (error) {
    logger?.warn?.('[drawing-compat] failed to register drawing_render: ' + String(error?.message || error))
    return null
  }
}
