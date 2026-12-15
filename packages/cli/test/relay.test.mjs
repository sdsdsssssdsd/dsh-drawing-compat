import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { relayRender, relayStatus } from '../src/relay.js'

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8])

async function withMockRelay(fn) {
  const requests = []
  const server = http.createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const body = Buffer.concat(chunks)
      const entry = { method: req.method, url: req.url, headers: req.headers, body }
      requests.push(entry)
      if (req.url === '/healthz') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: true, service: 'mock-relay' }))
        return
      }
      if (req.url === '/v1/images/generations' || req.url === '/v1/images/edits') {
        const payload = body.toString('utf8')
        res.writeHead(200, { 'content-type': 'application/json' })
        if (payload.includes('INVALID_IMAGE_FIXTURE')) {
          res.end(JSON.stringify({ data: [{ b64_json: Buffer.from('not an image').toString('base64') }] }))
        } else {
          res.end(JSON.stringify({ data: [{ b64_json: PNG.toString('base64') }], model: 'mock-image' }))
        }
        return
      }
      res.writeHead(404).end('not found')
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drawing-compat-relay-'))
  try {
    return await fn({ url: `http://127.0.0.1:${port}`, dir, requests })
  } finally {
    await new Promise((resolve) => server.close(resolve))
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test('relayStatus and relayRender: JSON generate branch, b64 decode, magic bytes', async () => {
  await withMockRelay(async ({ url, dir, requests }) => {
    const health = await relayStatus({ relayUrl: url })
    assert.equal(health.ok, true)
    assert.equal(health.reachable, true)
    assert.equal(health.body.service, 'mock-relay')

    const out = path.join(dir, 'poster.png')
    const result = await relayRender({
      prompt: 'paper-cut poster of a bridge', out, relayUrl: url, model: 'mock-model', size: '1024x1024', quality: 'high', timeoutMs: 5000,
    })
    assert.equal(result.ok, true)
    assert.equal(result.engine, 'relay')
    assert.equal(result.branch, 'relay')
    assert.equal(result.kind, 'relay')
    assert.equal(result.format, 'png')
    assert.equal(result.mode, 'generate')
    assert.equal(result.editable, false)
    assert.equal(result.vector, false)
    assert.equal(result.model, 'mock-model')
    assert.equal(result.bytes, PNG.length)
    assert.deepEqual(fs.readFileSync(out), PNG)
    const request = requests.find((r) => r.url === '/v1/images/generations')
    assert.equal(request.method, 'POST')
    assert.match(request.headers['content-type'], /application\/json/)
    const sent = JSON.parse(request.body.toString('utf8'))
    assert.deepEqual(sent, { prompt: 'paper-cut poster of a bridge', n: 1, model: 'mock-model', size: '1024x1024', quality: 'high' })
  })
})

test('relayRender: reference image uses multipart edits endpoint', async () => {
  await withMockRelay(async ({ url, dir, requests }) => {
    const ref = path.join(dir, 'reference.png')
    fs.writeFileSync(ref, PNG)
    const out = path.join(dir, 'edited.png')
    const result = await relayRender({ prompt: 'redraw as a watercolor', out, relayUrl: url, references: [ref], size: '512x512', timeoutMs: 5000 })
    assert.equal(result.mode, 'edit')
    assert.equal(result.model, 'mock-image')
    assert.deepEqual(fs.readFileSync(out), PNG)
    const req = requests.find((r) => r.url === '/v1/images/edits')
    assert.match(req.headers['content-type'], /^multipart\/form-data; boundary=/)
    const body = req.body.toString('utf8')
    assert.match(body, /name="prompt"/)
    assert.match(body, /redraw as a watercolor/)
    assert.match(body, /filename="reference\.png"/)
    assert.match(body, /Content-Type: image\/png/i)
    assert.match(body, /name="size"/)
    assert.match(body, /512x512/)
  })
})

test('relay errors are explicit: empty prompt, non-image output, wrong output format', async () => {
  await assert.rejects(() => relayRender({ prompt: '   ' }), (e) => e.code === 'RELAY_PROMPT_REQUIRED')
  await withMockRelay(async ({ url, dir }) => {
    await assert.rejects(
      () => relayRender({ prompt: 'INVALID_IMAGE_FIXTURE', out: path.join(dir, 'bad.png'), relayUrl: url, timeoutMs: 5000 }),
      (e) => e.code === 'RELAY_INVALID_IMAGE',
    )
    await assert.rejects(
      () => relayRender({ prompt: 'poster', out: path.join(dir, 'poster.svg'), relayUrl: url, timeoutMs: 5000 }),
      (e) => e.code === 'RELAY_OUTPUT_FORMAT',
    )
    const missing = await relayStatus({ relayUrl: 'http://127.0.0.1:1', timeoutMs: 200 })
    assert.equal(missing.ok, false)
    assert.equal(missing.reachable, false)
  })
})
