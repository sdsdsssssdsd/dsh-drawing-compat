import test from 'node:test'
import assert from 'node:assert/strict'
import { extractMermaidBlocks, classifyInput, sniffKind } from '../src/detect.js'
import { DrawingCompatError } from '../src/errors.js'
import { resolveTheme, THEMES } from '../src/themes.js'
import { buildDiagramHtml, serializeSvgDocument, escapeHtml } from '../src/html.js'

test('extractMermaidBlocks: markdown fences, CRLF, tilde fences, info strings and line numbers', () => {
  const md = [
    '# Notes',
    '',
    '```mermaid title="one"',
    'flowchart LR',
    '  A --> B',
    '```',
    '',
    '~~~ mermaid',
    'sequenceDiagram',
    '  A->>B: hi',
    '~~~',
  ].join('\r\n')
  const blocks = extractMermaidBlocks(md)
  assert.equal(blocks.length, 2)
  assert.match(blocks[0].source, /^flowchart LR/)
  assert.equal(blocks[0].startLine, 4)
  assert.equal(blocks[1].startLine, 9)
  assert.match(blocks[1].source, /^sequenceDiagram/)
})

test('sniffKind / classifyInput: extension, fences, forced modes, and clean errors', () => {
  assert.equal(sniffKind('x.mmd', ''), 'mermaid')
  assert.equal(sniffKind('x.html', ''), 'html')
  assert.equal(sniffKind('x.txt', '  ```mermaid\nflowchart TD\nA-->B\n```'), 'mermaid')
  assert.equal(classifyInput({ input: 'a.mmd', text: 'flowchart LR\nA-->B', mode: 'auto' }), 'mermaid')
  assert.equal(classifyInput({ input: 'a.md', text: '```mermaid\npie\n"A": 1\n```', mode: 'auto' }), 'mermaid')
  assert.equal(classifyInput({ mode: 'relay', prompt: 'a poster' }), 'relay')
  assert.throws(
    () => classifyInput({ input: 'plain.md', text: '# only prose', mode: 'auto' }),
    (e) => e instanceof DrawingCompatError && e.code === 'NO_MERMAID_BLOCK',
  )
})

test('themes: built-in paper/neutral/forest/dark and Mermaid aliases', () => {
  const paper = resolveTheme('paper')
  assert.equal(paper.id, 'paper')
  assert.match(paper.variables.primaryColor, /^#/)
  assert.equal(resolveTheme('default').id, 'default')
  assert.equal(resolveTheme('base').id, 'base')
  assert.deepEqual(Object.keys(THEMES).sort(), ['dark', 'forest', 'neutral', 'paper'])
})

test('html: offline self-contained document, escaped source, serializable SVG', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>'
  const html = buildDiagramHtml({
    diagrams: [{ index: 1, svg, width: 10, height: 10, diagramType: 'flowchart-v2', source: 'flowchart LR\nA --> B' }],
    theme: resolveTheme('paper'),
    title: '<demo> & "test"',
    includeSource: true,
  })
  assert.match(html, /<details class="source"/)
  assert.match(html, /<svg/)
  assert.match(html, /<demo> &amp; &quot;test&quot;|&lt;demo&gt;/)
  assert.doesNotMatch(html, /<script[^>]+src=["']https?:/i)
  assert.match(html, /查看 Mermaid 源码/)
  assert.match(serializeSvgDocument(svg), /^<\?xml version="1\.0" encoding="UTF-8"\?>/)
  assert.equal(escapeHtml('<&>"'), '&lt;&amp;&gt;&quot;')
  const print = buildDiagramHtml({
    diagrams: [{ index: 1, svg, source: 'x' }], theme: resolveTheme('paper'), includeSource: false,
  })
  assert.doesNotMatch(print, /<details class="source"/)
})
