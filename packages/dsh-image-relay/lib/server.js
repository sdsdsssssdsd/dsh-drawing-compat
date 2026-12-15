/**
 * dsh-image-relay —— 纯 Node 实现的中转站兼容层 HTTP 服务。
 *
 * 把 dsh-image-gen 插件（provider=openai-compat）发出的标准 OpenAI 图像请求
 *   POST /v1/images/generations
 *   POST /v1/images/edits
 *   GET  /v1/models , GET /healthz
 * 翻译成「只支持 /v1/chat/completions」的绘图中转站调用，再把返回里的
 * Markdown 图片链接下载回来，按 OpenAI 格式回 { data: [{ b64_json }] }。
 */
import http from 'node:http'

const THINK_RE = /<think[^>]*>[\s\S]*?(?:<\/think>|$)/gi
const MD_IMAGE_RE = /!\[[^\]]*\]\(\s*(https?:\/\/[^)\s]+)\s*\)/g
const BARE_URL_RE = /https?:\/\/[^\s)\]"'<>]+?\.(?:png|jpe?g|webp)/gi

export const DEFAULT_CONFIG = {
  baseUrl: 'https://api.zhangsan.shop',
  model: 'auto-image',
  port: 8747,
  style: '',
  timeoutMs: 300000,
  maxImages: 2,
  // 附加通道：同一实例里按请求的 model 名路由到不同的上游地址/模型/凭据。
  // 每项 { id, baseUrl, model, credentialRef, models? }；不配时只有默认通道。
  channels: [],
}

/**
 * 按请求体里的 model 名找附加通道；找不到返回 null（走默认通道）。
 * 命中的通道用自己的 baseUrl / model / credentialRef，互不影响。
 */
export function resolveChannel(cfg, requestedModel) {
  const wanted = String(requestedModel || '').trim()
  if (!wanted) return null
  const list = Array.isArray(cfg && cfg.channels) ? cfg.channels : []
  for (const ch of list) {
    if (!ch || typeof ch !== 'object') continue
    const models = Array.isArray(ch.models) ? ch.models.map(String) : []
    if (String(ch.id || '') === wanted || String(ch.model || '') === wanted || models.includes(wanted)) {
      return {
        id: String(ch.id || ch.model || wanted),
        baseUrl: String(ch.baseUrl || cfg.baseUrl || '').replace(/\/+$/, ''),
        model: String(ch.model || wanted),
        credentialRef: typeof ch.credentialRef === 'string' ? ch.credentialRef : '',
      }
    }
  }
  return null
}

export function stripThink(text) {
  return String(text || '').replace(THINK_RE, '')
}

export function extractImageUrls(text) {
  const body = stripThink(text)
  const found = [...body.matchAll(MD_IMAGE_RE)].map((m) => m[1])
  const list = found.length > 0 ? found : [...body.matchAll(BARE_URL_RE)].map((m) => m[0])
  const out = []
  for (const raw of list) {
    const url = raw.trim().replace(/^<|>$/g, '')
    if (url && !out.includes(url)) out.push(url)
  }
  return out
}

export function sniffMediaType(buf) {
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png'
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp'
  return 'image/png'
}

function gcd(a, b) { return b === 0 ? a : gcd(b, a % b) }

export function ratioHint(size) {
  const m = /^(\d+)\s*[x*×]\s*(\d+)$/i.exec(String(size || '').trim())
  if (!m) return ''
  const w = Number(m[1]), h = Number(m[2])
  if (!w || !h) return ''
  const g = gcd(w, h)
  const rw = w / g, rh = h / g
  if (rw === rh) return '画面为正方形。'
  return '画面比例 ' + rw + 'x' + rh + '。'
}

async function fetchJson(url, init, timeoutMs) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
  const text = await res.text()
  if (!res.ok) throw new Error('upstream HTTP ' + res.status + ': ' + text.slice(0, 300))
  try { return JSON.parse(text) } catch { throw new Error('upstream returned invalid JSON') }
}

export async function requestImages({ baseUrl, model, apiKey, prompt, images = [], size = '', quality = '', style = '', timeoutMs = DEFAULT_CONFIG.timeoutMs }) {
  const content = [{ type: 'text', text: buildPrompt(prompt, size, quality, style) }]
  for (const img of images) {
    content.push({ type: 'image_url', image_url: { url: 'data:' + img.mediaType + ';base64,' + img.data.toString('base64') } })
  }
  const payload = { model, messages: [{ role: 'user', content }], temperature: 0.7 }
  const data = await fetchJson(String(baseUrl).replace(/\/+$/, '') + '/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + apiKey },
    body: JSON.stringify(payload),
  }, timeoutMs)
  const choice = (data.choices && data.choices[0]) || {}
  const message = choice.message || {}
  let text = message.content
  if (Array.isArray(text)) text = text.map((b) => (b && b.text) || '').join('\n')
  const urls = extractImageUrls(text)
  if (urls.length === 0) throw new Error('upstream reply had no image url: ' + stripThink(text).slice(0, 200).replace(/\s+/g, ' '))
  const out = []
  for (const url of urls.slice(0, 1)) {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
    if (!res.ok) throw new Error('image download HTTP ' + res.status)
    out.push(Buffer.from(await res.arrayBuffer()))
  }
  return out
}

function buildPrompt(prompt, size, quality, style) {
  const parts = [String(prompt || '').trim()]
  const hint = ratioHint(size)
  if (hint) parts.push(hint)
  if (style && String(style).trim()) parts.push('画风：' + String(style).trim())
  if (quality === 'high') parts.push('细节丰富、文字清晰。')
  return parts.filter(Boolean).join('\n\n')
}

export function parseMultipart(buffer, boundary) {
  const fields = {}
  const files = []
  const delim = Buffer.from('--' + boundary)
  let pos = buffer.indexOf(delim)
  while (pos !== -1) {
    const start = pos + delim.length
    if (buffer.toString('latin1', start, start + 2) === '--') break
    const headerStart = start + 2
    const headerEnd = buffer.indexOf('\r\n\r\n', headerStart)
    if (headerEnd === -1) break
    const next = buffer.indexOf(delim, headerEnd + 4)
    const end = next === -1 ? buffer.length : next - 2
    const headers = buffer.toString('utf8', headerStart, headerEnd)
    const body = buffer.subarray(headerEnd + 4, Math.max(headerEnd + 4, end))
    const nameMatch = /name="([^"]+)"/i.exec(headers)
    const fileMatch = /filename="([^"]*)"/i.exec(headers)
    const name = nameMatch ? nameMatch[1] : ''
    if (name) {
      if (fileMatch) files.push({ name, filename: fileMatch[1], data: body })
      else fields[name] = body.toString('utf8')
    }
    pos = next
  }
  return { fields, files }
}

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': body.length })
  res.end(body)
}

export function createRelayServer({ getConfig, getApiKey, getKeyState, getCredentialProbe, logger = console }) {
  const log = (msg) => { try { logger?.info?.('[image-relay] ' + msg) } catch { /* ignore */ } }

  const server = http.createServer(async (req, res) => {
    const path = String(req.url || '/').split('?')[0]
    const cfg = { ...DEFAULT_CONFIG, ...(getConfig?.() || {}) }
    try {
      if (req.method === 'GET' && (path === '/healthz' || path === '/v1/healthz')) {
        const channels = Array.isArray(cfg.channels) ? cfg.channels.map((c) => ({ id: c.id, model: c.model, baseUrl: c.baseUrl })) : []
        const health = { ok: true, version: '2.0.0', probe: 'channels-v1', upstream: cfg.baseUrl, model: cfg.model, channels, style: !!cfg.style, key: typeof getKeyState === 'function' ? getKeyState() : null }
        // credential 只回状态位，便于排查「面板显示未配置」到底是哪一侧的问题。
        if (typeof getCredentialProbe === 'function') {
          try {
            health.credential = await getCredentialProbe()
          } catch (error) {
            health.credential = { available: false, error: String((error && error.message) || error) }
          }
        }
        return sendJson(res, 200, health)
      }
      if (req.method === 'GET' && (path === '/v1/models' || path === '/models')) {
        const ids = []
        const push = (id) => { const s = String(id || '').trim(); if (s && !ids.includes(s)) ids.push(s) }
        push(cfg.model)
        for (const ch of Array.isArray(cfg.channels) ? cfg.channels : []) {
          push(ch.model)
          for (const m of Array.isArray(ch.models) ? ch.models : []) push(m)
        }
        push('gpt-image-2')
        push('gpt-image-1')
        return sendJson(res, 200, { object: 'list', data: ids.map((id) => ({ id, object: 'model', owned_by: 'relay' })) })
      }
      if (req.method !== 'POST') return sendJson(res, 404, { error: { message: 'unknown route ' + path } })

      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const raw = Buffer.concat(chunks)

      if (path.endsWith('/images/generations')) {
        let payload = {}
        try { payload = JSON.parse(raw.toString('utf8') || '{}') } catch { return sendJson(res, 400, { error: { message: 'invalid JSON body' } }) }
        const prompt = String(payload.prompt || '')
        if (!prompt.trim()) return sendJson(res, 400, { error: { message: 'prompt is required' } })
        const n = Math.max(1, Math.min(Number(cfg.maxImages) || 2, Number(payload.n) || 1))
        const route = resolveChannel(cfg, payload.model)
        const apiKey = await getApiKey?.(route ? route.credentialRef : undefined)
        if (!apiKey) return sendJson(res, 400, { error: { message: 'relay api key is not configured (credential ref missing)' } })
        log('generations n=' + n + ' model=' + (route ? route.model : cfg.model) + ' size=' + (payload.size || '') + ' prompt=' + prompt.slice(0, 60).replace(/\s+/g, ' '))
        const data = []
        for (let i = 0; i < n; i += 1) {
          const blobs = await requestImages({
            baseUrl: route ? route.baseUrl : cfg.baseUrl, model: route ? route.model : cfg.model, apiKey, prompt,
            size: payload.size || '', quality: payload.quality || '', style: cfg.style, timeoutMs: cfg.timeoutMs,
          })
          for (const blob of blobs) data.push({ b64_json: blob.toString('base64') })
        }
        return sendJson(res, 200, { created: Math.floor(Date.now() / 1000), data })
      }

      if (path.endsWith('/images/edits')) {
        const ctype = String(req.headers['content-type'] || '')
        if (!ctype.includes('multipart/form-data')) return sendJson(res, 400, { error: { message: 'images/edits expects multipart/form-data' } })
        const boundaryMatch = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(ctype)
        const boundary = boundaryMatch ? (boundaryMatch[1] || boundaryMatch[2]) : ''
        if (!boundary) return sendJson(res, 400, { error: { message: 'missing multipart boundary' } })
        const { fields, files } = parseMultipart(raw, boundary)
        const prompt = String(fields.prompt || '')
        if (!prompt.trim()) return sendJson(res, 400, { error: { message: 'prompt is required' } })
        const images = []
        for (const file of files) {
          if (file.data && file.data.length > 0) images.push({ data: file.data, mediaType: sniffMediaType(file.data) })
        }
        if (fields.reference_images) {
          try {
            for (const item of JSON.parse(fields.reference_images)) {
              const blob = Buffer.from(String(item), 'base64')
              if (blob.length > 0) images.push({ data: blob, mediaType: sniffMediaType(blob) })
            }
          } catch { /* ignore malformed extra refs */ }
        }
        const route = resolveChannel(cfg, fields.model)
        const apiKey = await getApiKey?.(route ? route.credentialRef : undefined)
        if (!apiKey) return sendJson(res, 400, { error: { message: 'relay api key is not configured (credential ref missing)' } })
        log('edits refs=' + images.length + ' model=' + (route ? route.model : cfg.model) + ' size=' + (fields.size || '') + ' prompt=' + prompt.slice(0, 60).replace(/\s+/g, ' '))
        const blobs = await requestImages({
          baseUrl: route ? route.baseUrl : cfg.baseUrl, model: route ? route.model : cfg.model, apiKey, prompt, images,
          size: fields.size || '', quality: fields.quality || '', style: cfg.style, timeoutMs: cfg.timeoutMs,
        })
        return sendJson(res, 200, { created: Math.floor(Date.now() / 1000), data: blobs.map((b) => ({ b64_json: b.toString('base64') })) })
      }

      return sendJson(res, 404, { error: { message: 'unknown route ' + path } })
    } catch (error) {
      log('request failed: ' + (error && error.message ? error.message : String(error)))
      return sendJson(res, 502, { error: { message: String((error && error.message) || error) } })
    }
  })
  return server
}
