import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createDrawingToolDefinition, registerDrawingTool } from '../lib/drawing-tool.js'

const profileTools = path.join(os.homedir(), '.dsh', 'profiles', 'desktop', 'node_modules', '@deepseek-ai', 'dsh-tools', 'lib', 'index.js')
const hasDshTools = fs.existsSync(profileTools)

test('drawing_render definition maps parameters and resolves workspace-relative paths', { skip: !hasDshTools && 'DSH desktop @deepseek-ai/dsh-tools not installed' }, async () => {
  const { defineTool } = await import(pathToFileURL(profileTools).href)
  const def = createDrawingToolDefinition(defineTool)
  assert.equal(def.name, 'drawing_render')
  assert.match(def.description, /统一|统一绘图|drawing-compat/)
  assert.match(def.description, /mermaid/i)
  assert.match(def.description, /relay/i)
  assert.ok(def.parameters?.properties?.input)
  assert.ok(def.parameters.properties.mode.enum.includes('relay'))
  assert.ok(def.parameters.properties.renderer.enum.includes('portable'))
  assert.ok(def.parameters.properties.out_dir)
  assert.ok(def.parameters.properties.index)

  let registered = null
  const dispose = await registerDrawingTool({ register(d) { registered = d; return () => {} } }, console)
  assert.equal(typeof dispose, 'function')
  assert.equal(registered.name, 'drawing_render')

  const root = path.resolve(import.meta.dirname, '../../..')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drawing-compat-tool-'))
  try {
    // Relative output must resolve against the session workspace, not process.cwd().
    const rel = path.relative(root, path.join(dir, 'native.svg'))
    const result = await registered.execute(
      { input: 'examples/flow.mmd', out: rel, to: 'svg', renderer: 'portable', theme: 'paper' },
      { agent: { session: { header: { cwd: root } } } },
    )
    assert.equal(result.ok, true)
    assert.equal(result.branch, 'mermaid')
    assert.equal(result.primaryPath, path.join(dir, 'native.svg'))
    assert.ok(fs.statSync(result.primaryPath).size > 1000)
    assert.ok(result.artifacts.some((a) => a.role === 'source'))
    const presentation = registered.output.render({}, result)
    assert.equal(presentation[0].type, 'text')
    assert.match(presentation[0].text, /drawing-compat ✓ mermaid → svg/)
    assert.match(presentation[0].text, /source:/)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('registerDrawingTool tolerates an unavailable tools service', async () => {
  const result = await registerDrawingTool(null, { warn() {} })
  assert.equal(result, null)
})
