import fs from 'node:fs'
import path from 'node:path'
import { DrawingCompatError } from './errors.js'

export const DEFAULT_RELAY_URL = 'http://127.0.0.1:8747'

function relayBase(url) {
  return String(url || process.env.DRAWING_COMPAT_RELAY_URL || DEFAULT_RELAY_URL).replace(/\/+$/u, '')
}

function relayError(status, payload, fallback) {
  const message = payload?.error?.message || payload?.message || fallback || `HTTP ${String(status)}`
  return new DrawingCompatError('RELAY_REQUEST_FAILED', `image-relay 请求失败（HTTP ${String(status)}）：${String(message)}`)
}

export async function relayStatus({ relayUrl = '', timeoutMs = 2500 } = {}) {
  const base = relayBase(relayUrl)
  try {
    const response = await fetch(`${base}/healthz`, { signal: AbortSignal.timeout(timeoutMs) })
    const text = await response.text()
    let body
    try { body = JSON.parse(text) } catch { body = { raw: text.slice(0, 500) } }
    return { ok: response.ok && body?.ok !== false, reachable: true, status: response.status, url: base, body }
  } catch (error) {
    return {
      ok: false,
      reachable: false,
      url: base,
      error: String(error?.cause?.message || error?.message || error),
    }
  }
}

function sniffExtension(buffer) {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return '.png'
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return '.jpg'
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return '.webp'
  return ''
}

/**
 * Route a raster request through the existing OpenAI-compatible image-relay
 * HTTP service. This keeps credentials inside the relay and returns a saved
 * raster reference, not an editable final diagram.
 */
export async function relayRender({
  prompt = '',
  out = '',
  references = [],
  relayUrl = '',
  model = '',
  size = '',
  quality = '',
  timeoutMs = 300000,
}) {
  if (!String(prompt).trim()) {
    throw new DrawingCompatError('RELAY_PROMPT_REQUIRED', 'relay 分支需要 prompt：位图参考稿由文字描述或参考图驱动')
  }
  const base = relayBase(relayUrl)
  const hasRefs = Array.isArray(references) && references.length > 0
  let response
  try {
    if (hasRefs) {
      const form = new FormData()
      form.append('prompt', String(prompt))
      if (model) form.append('model', String(model))
      if (size) form.append('size', String(size))
      if (quality) form.append('quality', String(quality))
      for (const ref of references) {
        const bytes = fs.readFileSync(ref)
        form.append('image', new Blob([bytes], { type: sniffMediaType(bytes) }), path.basename(ref))
      }
      response = await fetch(`${base}/v1/images/edits`, { method: 'POST', body: form, signal: AbortSignal.timeout(timeoutMs) })
    } else {
      const payload = { prompt: String(prompt), n: 1 }
      if (model) payload.model = String(model)
      if (size) payload.size = String(size)
      if (quality) payload.quality = String(quality)
      response = await fetch(`${base}/v1/images/generations`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      })
    }
  } catch (error) {
    const reason = error?.name === 'TimeoutError' ? `等待超过 ${String(timeoutMs)} ms` : String(error?.cause?.message || error?.message || error)
    throw new DrawingCompatError('RELAY_UNREACHABLE', `连不上 image-relay（${base}）：${reason}`)
  }
  const text = await response.text()
  let payload
  try { payload = JSON.parse(text) } catch { payload = null }
  if (!response.ok) throw relayError(response.status, payload, text.slice(0, 300))
  const item = payload?.data?.[0]
  let bytes
  if (typeof item?.b64_json === 'string' && item.b64_json.length > 0) {
    bytes = Buffer.from(item.b64_json.replace(/^data:[^,]+,/u, ''), 'base64')
  } else if (typeof item?.url === 'string' && /^https?:/u.test(item.url)) {
    const download = await fetch(item.url, { signal: AbortSignal.timeout(timeoutMs) })
    if (!download.ok) throw new DrawingCompatError('RELAY_DOWNLOAD_FAILED', `image-relay 返回的图片 URL 下载失败（HTTP ${String(download.status)}）`)
    bytes = Buffer.from(await download.arrayBuffer())
  }
  if (!bytes || bytes.length === 0) throw new DrawingCompatError('RELAY_EMPTY_IMAGE', 'image-relay 返回成功，但 data[0] 里没有可保存的图像数据')
  const detected = sniffExtension(bytes)
  if (!detected) throw new DrawingCompatError('RELAY_INVALID_IMAGE', 'image-relay 返回的内容不是 PNG、JPEG 或 WebP 位图')
  let target = out ? path.resolve(out) : path.resolve('out', `relay-${Date.now()}${detected || '.png'}`)
  if (!path.extname(target)) target += detected || '.png'
  const ext = path.extname(target).toLowerCase()
  if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
    throw new DrawingCompatError('RELAY_OUTPUT_FORMAT', `image-relay 只产出位图（png/jpg/webp），不能直接写 ${ext || '无扩展名文件'}。需要可编辑矢量图请改走 mermaid 或 html 分支。`)
  }
  if (detected && detected !== '.png') {
    const expected = ext === '.jpeg' ? '.jpg' : ext
    if (detected !== expected) {
      throw new DrawingCompatError('RELAY_FORMAT_MISMATCH', `请求的扩展名是 ${ext}，但 relay 实际返回 ${detected} 位图；请换匹配的输出路径。`)
    }
  }
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, bytes)
  return {
    ok: true,
    engine: 'relay',
    branch: 'relay',
    kind: 'relay',
    format: ext.replace('.', ''),
    editable: false,
    vector: false,
    primaryPath: target,
    artifacts: [{ role: 'primary', path: target, bytes: bytes.length }],
    bytes: bytes.length,
    model: model || payload?.model || '',
    mode: hasRefs ? 'edit' : 'generate',
    notice: '位图参考稿已保存。流程、架构、时序、状态、类图等结构化图示优先改走 Mermaid/HTML 可编辑分支；科研终稿按相应可编辑性验收。',
  }
}

export function sniffMediaType(buffer) {
  const ext = sniffExtension(buffer)
  if (ext === '.png') return 'image/png'
  if (ext === '.jpg') return 'image/jpeg'
  if (ext === '.webp') return 'image/webp'
  return 'application/octet-stream'
}
