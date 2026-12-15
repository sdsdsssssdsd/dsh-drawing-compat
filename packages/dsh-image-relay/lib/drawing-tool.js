import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { renderDrawing } from '../../cli/src/render.js'
import { resolveTyporaSetup } from '../../cli/src/typora.js'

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
- 流程/架构/时序/状态/类图/ER/甘特/时间线/思维导图等结构化图示：传 input=.mmd 或在 Markdown 中写 mermaid 围栏，mode=mermaid。默认 renderer=auto/typora 会直接调用本机 Typora 的同一个导出器：github.css、PNG 固定 2×、原生导出格式只有 png|pdf|html。不要再传旧的自定义 SVG 请求或单文件 out 路径；用 out_dir 指定导出根，用 index 选择 Markdown 中第几幅图（从 1 起）。默认根是输入所在目录的 mermaid-export，png/ 子目录里是 @2x.png，同时有 HTML/PDF/_manifest.tsv，与 Typora 右键导出完全同一目录约定。
- 只有用户明确需要便携渲染、独立 SVG 或自定义主题时，才显式 renderer=portable；它不复刻本机 Typora 皮肤/度量，不得把它冒充 Typora 同源结果。
- 自定义页面/信息图：传 input=.html，mode=html，to=png|pdf|html；可加 selector 只截图中某个区域。
- 位图参考稿、海报背景、创意视觉、照片风插画、需要 image-relay 的位图：mode=relay，传 prompt；可选 references 传参考图路径或 model/size。不要把流程或精确数据图只做成位图。

返回值的 artifacts 是实际落盘证据；报告 primaryPath、可编辑源和目录。Typora 同源模式不另存一份 SVG，不复制 Typora 源码，直接调用本地官方导出器，因此本机 Typora 升级后样式自动跟随。`

export function createDrawingToolDefinition(defineTool) {
  if (typeof defineTool !== 'function') throw new TypeError('defineTool is required')
  return defineTool({
    name: 'drawing_render',
    description: TOOL_DESCRIPTION,
    parameters: {
      input: { type: 'string', description: '输入文件路径（可相对当前工作区）：.mmd/.mermaid、含 mermaid 围栏的 .md、或 .html/.htm。relay 位图模式可省略。' },
      mode: { type: 'string', enum: ['auto', 'mermaid', 'html', 'relay'], description: '分支；默认 auto。流程等结构化图用 mermaid，页面用 html，位图参考用 relay。' },
      to: { type: 'string', enum: ['png', 'svg', 'pdf', 'html'], description: '输出格式。Mermaid 默认/优先 png（Typora 2×），Typora 同源只支持 png|pdf|html；svg 仅显式 renderer=portable 时可用。HTML 分支支持 png/pdf/html。' },
      renderer: { type: 'string', enum: ['auto', 'typora', 'portable'], description: 'Mermaid 渲染器。省略=auto：有本机 Typora 自定义导出器就用 typora 同源；没有才回退 portable。要独立 SVG 或自定义主题必须显式 portable。' },
      out: { type: 'string', description: 'portable Mermaid、HTML、relay 的单文件输出路径（相对当前工作区）。Typora 同源 Mermaid 请改用 out_dir；默认根为输入旁 mermaid-export。' },
      out_dir: { type: 'string', description: 'Typora 同源 Mermaid 导出根目录（相对工作区）；默认 <输入所在目录>/mermaid-export。产物在其 png/ 等子目录，遵循 Typora。' },
      index: { type: 'integer', description: 'Typora 同源 Mermaid 选择 Markdown 第几幅图，从 1 起，默认 1。' },
      theme: { type: 'string', enum: ['paper', 'neutral', 'forest', 'dark', 'default', 'base'], description: '仅显式 renderer=portable 的自定义主题；Typora 同源固定本机 github.css，忽略该值并给 warning。' },
      title: { type: 'string', description: '裸 .mmd 在同源模式转 Markdown 时的标题；Markdown 输入忽略。' },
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
      const renderer = args.renderer || 'auto'
      const effectiveRenderer = renderer === 'auto' ? (resolveTyporaSetup().available ? 'typora' : 'portable') : renderer
      let out = resolveFromCwd(args.out)
      const outDir = resolveFromCwd(args.out_dir)
      if (!out && !outDir) {
        if (mode === 'relay' || (!input && args.prompt)) out = path.join(baseCwd, 'out', `relay-${String(Date.now())}.png`)
        else if (input && (effectiveRenderer === 'portable' || mode === 'html' || /\.(?:html?|xhtml)$/iu.test(input))) out = path.join(baseCwd, 'out', `${path.parse(input).name}.${to}`)
        // Typora Mermaid deliberately leaves out empty so renderDrawing uses
        // <input directory>/mermaid-export, exactly like Typora's menu.
      }
      return await renderDrawing({
        input,
        mode,
        to,
        out,
        outDir,
        index: args.index,
        renderer,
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
