/**
 * dsh-image-relay —— 把「只支持 chat/completions」的绘图中转站，包成
 * dsh-image-gen 插件能直接吃的标准 OpenAI 图像接口。
 *
 * 生命周期跟着 host 走：Loader 挂载时在 127.0.0.1:<port> 起服务，
 * 卸载时关闭，不需要额外的 python 进程或开机启动项。
 * API Key 走凭据引用（默认 DSH_IMAGE_RELAY_KEY），与其它插件一致，
 * 明文只存在 ~/.dsh/.credentials.yaml。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRelayServer, DEFAULT_CONFIG } from './server.js'
import { registerDrawingTool } from './drawing-tool.js'

export const name = 'image-relay'

let Schema = null
try {
  Schema = (await import('@deepseek-ai/schemastery')).default
} catch {
  Schema = null
}

// 设置面板（DSH ≥ 0.1.7）：设置页只为「带 volatile 字段」的插件条目生成卡片
// （settings/src/schema.ts: volatileForm —— 没有 volatile 字段的条目整条跳过，无卡片也无报错）。
// 标记 volatile 后宿主给 apply 传的是「Volatile box」（每字段一个，取值走 .get()），
// 并且表单编辑不会 remount 插件 —— 所以下面 read() 每次请求重读配置即可即时生效。
function volatile(schema) {
  const mark = schema && schema.volatile
  return typeof mark === 'function' ? mark.call(schema) : schema
}

export const Config = Schema
  ? Schema.object({
      enabled: volatile(Schema.boolean().default(true).description('启用兼容层（关闭即停止监听本地端口）')),
      baseUrl: volatile(Schema.string().default(DEFAULT_CONFIG.baseUrl).description('中转站根地址，不要带 /v1，例如 https://api.zhangsan.shop')),
      model: volatile(Schema.string().default(DEFAULT_CONFIG.model).description('中转站的模型名，例如 auto-image')),
      channelsJson: volatile(
        Schema.string()
          .default('')
          .description('附加通道（JSON 数组，可选）：[{"id","baseUrl","model","credentialRef"}]；请求体里的 model 命中哪条就按哪条转发'),
      ),
      credentialRef: volatile(
        Schema.string()
          .default('DSH_IMAGE_RELAY_KEY')
          .description('凭据引用名：API Key 存在 ~/.dsh/.credentials.yaml 的 refs 段，键名就用这里填的名字（不写进本配置）'),
      ),
      port: volatile(Schema.number().min(1024).max(65535).default(DEFAULT_CONFIG.port).description('本地监听端口，默认 8747')),
      style: volatile(Schema.string().default('').description('附加画风提示词，留空表示不追加')),
      timeoutMs: volatile(Schema.number().min(30000).max(600000).default(DEFAULT_CONFIG.timeoutMs).description('单张图的上游超时（毫秒），默认 300000')),
    })
  : undefined

// 把 channelsJson 解析成通道数组；解析失败按「没有附加通道」处理，
// 保证配置写错时默认通道照常工作（不因为一个 JSON 手误把出图全挂掉）。
function parseChannels(raw) {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (!text) return []
  try {
    const list = JSON.parse(text)
    if (!Array.isArray(list)) return []
    return list
      .filter((item) => item && typeof item === 'object' && String(item.model || item.id || '').trim())
      .map((item) => ({
        id: String(item.id || item.model || '').trim(),
        baseUrl: String(item.baseUrl || '').trim(),
        model: String(item.model || item.id || '').trim(),
        credentialRef: String(item.credentialRef || '').trim(),
        models: Array.isArray(item.models) ? item.models.map(String) : [],
      }))
  } catch {
    return []
  }
}

function pick(raw, key, fallback) {
  const value = raw ? raw[key] : undefined
  const plain = value !== null && typeof value === 'object' && typeof value.get === 'function' ? value.get() : value
  return plain === undefined || plain === null || plain === '' ? fallback : plain
}

export function apply(ctx, config) {
  const read = () => ({
    enabled: pick(config, 'enabled', true) !== false,
    baseUrl: String(pick(config, 'baseUrl', DEFAULT_CONFIG.baseUrl)).replace(/\/+$/, ''),
    model: String(pick(config, 'model', DEFAULT_CONFIG.model)),
    channels: parseChannels(pick(config, 'channelsJson', '')),
    credentialRef: String(pick(config, 'credentialRef', 'DSH_IMAGE_RELAY_KEY')),
    port: Number(pick(config, 'port', DEFAULT_CONFIG.port)) || DEFAULT_CONFIG.port,
    style: String(pick(config, 'style', '')),
    timeoutMs: Number(pick(config, 'timeoutMs', DEFAULT_CONFIG.timeoutMs)) || DEFAULT_CONFIG.timeoutMs,
  })

  const initial = read()
  if (!initial.enabled) {
    ctx.logger?.info?.('[image-relay] disabled by config')
    return
  }

  // 凭据服务不是 apply 时的确定依赖：用 cordis 的惰性注入，服务到达后再填引用，
  // 这样即使 credentials 尚未就绪，插件也能先起监听（请求时每次重新取 key）。
  let credentialService = null
  try {
    ctx.inject(['credentials'], (sctx) => {
      credentialService = sctx.credentials ?? null
      ctx.logger?.info?.('[image-relay] credentials service ready')
    })
  } catch (error) {
    ctx.logger?.warn?.('[image-relay] credentials inject failed: ' + String(error))
  }

  // cordis 的 ctx 是 Proxy：访问未注入的服务会直接抛 "cannot get property ... without inject"，
  // 所以任何一次 ctx.xxx 访问都必须包在 try/catch 里（v1.1.0 就是因为裸访问 ctx.credentials 抛错）。
  function safeCredentials(target) {
    try {
      const svc = target ? target.credentials : null
      return svc && typeof svc.resolve === 'function' ? svc : null
    } catch {
      return null
    }
  }

  const keyState = { source: '', length: 0 }

  function remember(source, value) {
    keyState.source = source
    keyState.length = value.length
    return value
  }

  async function getApiKey(explicitRef) {
    const wanted = typeof explicitRef === 'string' ? explicitRef.trim() : ''
    const ref = wanted || read().credentialRef
    // 1) 凭据文件：与 host 同用户同 HOME，不受 cordis 注入时序/版本差异影响，最稳。
    const fromFile = readCredentialFile(ref)
    if (fromFile) return remember('file', fromFile)
    // 2) 环境变量
    const fromEnv = process.env[ref]
    if (typeof fromEnv === 'string' && fromEnv.trim()) return remember('env', fromEnv.trim())
    // 3) 凭据服务（可选依赖，取不到就跳过）
    for (const service of [credentialService, safeCredentials(ctx)]) {
      if (!service) continue
      try {
        const got = await service.resolve(ref)
        const value = got && typeof got === 'object' ? got.value : got
        if (typeof value === 'string' && value.trim()) return remember('service', value.trim())
      } catch (error) {
        ctx.logger?.warn?.('[image-relay] credential resolve failed: ' + String(error))
      }
    }
    return ''
  }

  function getKeyState() {
    return { source: keyState.source, length: keyState.length }
  }

  // 只读诊断探针：从宿主侧问一次凭据服务，用来区分「宿主读不到 Key」与「浏览器端调用失败」。
  // 只回状态位，永远不回 Key 明文。
  async function getCredentialProbe() {
    const ref = read().credentialRef
    const probe = { ref, available: false, configured: false, source: '', writable: true, error: '' }
    let service = null
    try {
      service = credentialService || (typeof ctx.get === 'function' ? ctx.get('credentials') : null) || safeCredentials(ctx)
    } catch (error) {
      probe.error = String((error && error.message) || error)
    }
    if (!service || typeof service.describe !== 'function') {
      probe.error = probe.error || 'credentials service not mounted'
      return probe
    }
    probe.available = true
    try {
      const info = await service.describe(ref)
      probe.configured = !!(info && info.configured === true)
      probe.source = info && info.source ? String(info.source) : ''
      probe.writable = !info || info.writable !== false
      probe.error = ''
    } catch (error) {
      probe.error = String((error && error.message) || error)
    }
    return probe
  }

  // 最后兜底：凭据服务不可用（版本差异/注入时序）时直接读 ~/.dsh/.credentials.yaml 的 refs 段。
  function readCredentialFile(ref) {
    try {
      const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
      const file = path.join(home, '.credentials.yaml')
      const text = fs.readFileSync(file, 'utf8')
      const start = text.search(/^refs:\s*$/m)
      if (start === -1) return ''
      const lines = text.slice(start).split(/\r?\n/).slice(1)
      for (const line of lines) {
        if (/^\S/.test(line)) break
        const m = /^\s+([A-Za-z_][A-Za-z0-9_]*):\s*(.+?)\s*$/.exec(line)
        if (m && m[1] === ref) return m[2].replace(/^['"]|['"]$/g, '').trim()
      }
      return ''
    } catch {
      return ''
    }
  }

  const server = createRelayServer({ getConfig: read, getApiKey, getKeyState, getCredentialProbe, logger: ctx.logger })

  // 端口被占（例如旧的独立 relay 进程还活着）时不做一次性失败：每 30s 重试，
  // 最多 240 次（2 小时）；对方退出后这里自动接管，不必重启整个 host。
  let disposed = false
  let attempts = 0
  let timer = null
  const MAX_ATTEMPTS = 240
  const RETRY_MS = 30000

  function listen() {
    if (disposed) return
    attempts += 1
    try {
      server.listen(initial.port, '127.0.0.1')
    } catch (error) {
      scheduleRetry(String(error))
    }
  }

  function scheduleRetry(reason) {
    if (attempts >= MAX_ATTEMPTS) {
      ctx.logger?.warn?.('[image-relay] giving up on port ' + initial.port + ' after ' + attempts + ' attempts: ' + reason)
      return
    }
    if (attempts === 1) ctx.logger?.warn?.('[image-relay] port ' + initial.port + ' unavailable (' + reason + '), retrying every ' + RETRY_MS / 1000 + 's')
    timer = setTimeout(listen, RETRY_MS)
    if (timer && typeof timer.unref === 'function') timer.unref()
  }

  server.on('listening', () => {
    attempts = 0
    ctx.logger?.info?.('[image-relay] listening on http://127.0.0.1:' + initial.port + '/v1 -> ' + initial.baseUrl + ' (' + initial.model + ')')
  })
  server.on('error', (error) => {
    const code = error && error.code
    if (code === 'EADDRINUSE') {
      try { server.close() } catch { /* not listening */ }
      scheduleRetry('EADDRINUSE')
      return
    }
    ctx.logger?.warn?.('[image-relay] server error: ' + String(error && error.message ? error.message : error))
  })

  listen()

  // 统一绘图入口：在同一个宿主插件里暴露 drawing_render。tools 服务是可选
  // 依赖，缺席时保留原有 relay 功能；注册失败只告警，不影响 8747 监听。
  try {
    ctx.inject(['tools'], (sctx) => {
      registerDrawingTool(sctx.tools, ctx.logger).catch((error) => {
        ctx.logger?.warn?.('[drawing-compat] tool registration error: ' + String(error && error.message ? error.message : error))
      })
    })
  } catch (error) {
    ctx.logger?.warn?.('[drawing-compat] tools inject failed: ' + String(error && error.message ? error.message : error))
  }

  function stop() {
    if (disposed) return
    disposed = true
    if (timer) { try { clearTimeout(timer) } catch { /* ignore */ } }
    try { server.close() } catch { /* already closed */ }
    ctx.logger?.info?.('[image-relay] stopped')
  }
  try { ctx.on('dispose', stop) } catch { /* older loader without dispose hook */ }
}
