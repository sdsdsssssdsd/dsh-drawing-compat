import path from 'node:path'
import { DrawingCompatError } from './errors.js'

const MERMAID_EXT = new Set(['.mmd', '.mermaid'])
const MARKDOWN_EXT = new Set(['.md', '.markdown', '.mdown', '.mkd'])
const HTML_EXT = new Set(['.html', '.htm', '.xhtml'])

/**
 * Collect fenced Mermaid blocks from Markdown. Supports backtick and tilde
 * fences, CRLF, indented fences and info strings such as
 * ```mermaid {theme: "dark"}.
 */
export function extractMermaidBlocks(markdown) {
  const lines = String(markdown).replace(/^\uFEFF/, '').split(/\r?\n/)
  const blocks = []
  let i = 0
  while (i < lines.length) {
    const open = /^( {0,3})(`{3,}|~{3,})[ \t]*([^\r\n]*)$/.exec(lines[i])
    if (!open) {
      i += 1
      continue
    }
    const marker = open[2]
    const fenceChar = marker[0]
    const info = open[3].trim()
    const lang = (info.split(/[\s{]/)[0] || '').toLowerCase()
    let j = i + 1
    let close = -1
    while (j < lines.length) {
      const candidate = new RegExp(`^ {0,3}${fenceChar === '`' ? '`' : '~'}{${marker.length},}[ \\t]*$`)
      if (candidate.test(lines[j])) {
        close = j
        break
      }
      j += 1
    }
    if (close === -1) {
      if (lang === 'mermaid') {
        throw new DrawingCompatError('MERMAID_FENCE_UNCLOSED', `第 ${String(i + 1)} 行开始的 mermaid 围栏没有闭合`)
      }
      i += 1
      continue
    }
    if (lang === 'mermaid') {
      const source = lines.slice(i + 1, close).join('\n').trim()
      if (!source) throw new DrawingCompatError('MERMAID_BLOCK_EMPTY', `第 ${String(i + 1)} 行开始的 mermaid 围栏内容为空`)
      blocks.push({ source, startLine: i + 2, endLine: close })
    }
    i = close + 1
  }
  return blocks
}

export function sniffKind(filePath, text) {
  const ext = path.extname(filePath || '').toLowerCase()
  if (MERMAID_EXT.has(ext)) return 'mermaid'
  if (HTML_EXT.has(ext)) return 'html'
  if (MARKDOWN_EXT.has(ext)) {
    if (extractMermaidBlocks(text).length > 0) return 'mermaid'
    return 'markdown'
  }
  const head = String(text).trimStart().slice(0, 800).toLowerCase()
  if (/^<!doctype\s+html|^<html[\s>]|^<body[\s>]|^<svg[\s>]/.test(head)) return 'html'
  if (/^(?:flowchart|graph|sequenceDiagram|classDiagram|stateDiagram|erDiagram|journey|gantt|pie|quadrantChart|requirementDiagram|gitGraph|mindmap|timeline|sankey-beta|xychart-beta|block-beta|packet-beta|kanban|architecture-beta|radar-beta|treemap-beta)\b/im.test(head)) {
    return 'mermaid'
  }
  return 'unknown'
}

export function classifyInput({ input, text, mode = 'auto', prompt = '' }) {
  const m = String(mode || 'auto').toLowerCase()
  if (m === 'relay' || m === 'image' || m === 'image-relay') return 'relay'
  if (m !== 'auto') return m
  if (!input && String(prompt || '').trim()) return 'relay'
  const kind = sniffKind(input, text)
  if (kind === 'mermaid' || kind === 'html') return kind
  if (kind === 'markdown') {
    throw new DrawingCompatError(
      'NO_MERMAID_BLOCK',
      'Markdown 文件里没有找到 mermaid 代码围栏。请先加入一个 mermaid 代码块；若要创作位图，请显式使用 relay 分支。',
    )
  }
  throw new DrawingCompatError(
    'UNKNOWN_INPUT_KIND',
    '无法判断输入类型。Mermaid 请保存为 .mmd 或写入 Markdown 的 mermaid 围栏；页面请用 .html；位图请用 --mode relay --prompt。',
  )
}
