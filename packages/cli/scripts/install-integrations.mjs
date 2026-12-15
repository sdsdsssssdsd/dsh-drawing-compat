#!/usr/bin/env node
// Install the same drawing-compat rule/skill into common AI agent discovery
// locations. All edits are marker-scoped and idempotent; existing instruction
// files get a sibling backup before any change.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '../../..')
const skillPath = path.join(repoRoot, 'skills', 'drawing-compat', 'SKILL.md')
export const START = '<!-- drawing-compat:start -->'
export const END = '<!-- drawing-compat:end -->'

export const INSTRUCTION_BLOCK = `${START}
## 绘图统一入口（drawing-compat，默认使用）

无论哪个模型、哪个宿主，画图先走绘图兼容层，不要默认用通用位图生图工具：

- **DSH 宿主**：原生工具名 \`drawing_render\`（由 \`dsh-image-relay\` 注册）。传入 \`input\`、\`mode\`、\`to\`，可选 \`renderer\`、\`index\`、\`out_dir\`。流程/架构/时序/状态/类/ER 等结构化图走 Mermaid；页面信息图走 HTML；只有封面、氛围图、位图参考才用 \`mode=relay\`。
- **其他 AI / CLI / 脚本**：\`drawing-compat render <input> … --json\`（不在 PATH 时 \`node packages/cli/bin/drawing-compat.mjs render … --json\`）。Mermaid 输入 \`.mmd\` 或含 \`\`\`mermaid 围栏的 \`.md\`；HTML 输入 \`.html\` 可加 \`--selector\`；位图参考用 \`--mode relay --prompt "…"\`。
- **Mermaid 默认优先本机 Typora 同源**：不指定 \`renderer\`（或 \`renderer=auto\`）且发现本机导出器时，先复用它的 Mermaid 导出；格式 \`png|pdf|html\`，默认 PNG 2×、主题 github.css；\`.md\` 用 \`index\`（从 1 起，默认 1）选图；产物默认写到输入旁的 \`mermaid-export/\`（\`--out-dir\` 可指定根目录）。原件 \`.mmd\`/\`.md\` 是可编辑源；要独立 SVG/自定义主题/缩放用 \`renderer=portable\`。缺导出器，或同源 PNG 经像素校验为纯白时，auto 才转便携重出并在 \`warnings/fallback\` 明示（\`engine:"mermaid"\`，不是 Typora 同源）；显式 \`renderer=typora\` 不替换、直接报类型化错误。
- **其余路由**：自定义页面/信息图 → \`mode=html\`，\`to=png|pdf|html\`；封面/氛围/参考稿 → relay。不要在还有可编辑源路径时只交一张位图。
- **交付证据**：核对回执 \`ok/engine/renderer/primaryPath/artifacts/warnings/degraded/fallback\`；Typora 回执 engine=\`typora\`，PNG 是位图但可重导出；同时给出可编辑源与导出目录。\`info\` 仅版本占位（降级成功），不要把占位图或纯白 PNG 当正式图；ZenUML 在本机独立导出器不可用。细节见 \`skills/drawing-compat/SKILL.md\`、\`docs/ARCHITECTURE.md\`、\`docs/MERMAID-SUPPORT.md\`。

${END}`

function readIfExists(file) {
  try { return fs.readFileSync(file, 'utf8') } catch { return null }
}

function stripBom(text) { return String(text).replace(/^\uFEFF/, '') }

export function upsertBlock(existing, block) {
  const old = existing == null ? '' : stripBom(existing)
  const start = old.indexOf(START)
  if (start >= 0) {
    const endAt = old.indexOf(END, start)
    if (endAt < 0) throw new Error('existing file contains drawing-compat:start without drawing-compat:end')
    const before = old.slice(0, start)
    const after = old.slice(endAt + END.length)
    return { changed: before + block + after !== old, content: before + block + after }
  }
  const sep = old.length === 0 ? '' : (old.endsWith('\n') ? '\n' : '\n\n')
  return { changed: true, content: old + sep + block + '\n' }
}

function cursorRule(block) {
  return `---\ndescription: drawing-compat unified drawing entry (Typora-exact Mermaid, HTML, image-relay)\nglobs: "**/*"\nalwaysApply: true\n---\n\n${block}\n`
}

export function getTargets(home = os.homedir(), root = repoRoot) {
  const block = INSTRUCTION_BLOCK
  const h = home
  return [
    // ---- global instruction / skill discovery for major hosts ----
    { id: 'global:agents-skills', scope: 'global', kind: 'skill', path: path.join(h, '.agents', 'skills', 'drawing-compat', 'SKILL.md') },
    { id: 'global:dsh-skill', scope: 'global', kind: 'skill', path: path.join(h, '.dsh', 'skills', 'drawing-compat', 'SKILL.md') },
    { id: 'global:dsh-instructions', scope: 'global', kind: 'instructions', path: path.join(h, '.dsh', 'AGENTS.md'), content: block },
    { id: 'global:claude-skill', scope: 'global', kind: 'skill', path: path.join(h, '.claude', 'skills', 'drawing-compat', 'SKILL.md') },
    { id: 'global:claude-instructions', scope: 'global', kind: 'instructions', path: path.join(h, '.claude', 'CLAUDE.md'), content: block },
    { id: 'global:codex-skill', scope: 'global', kind: 'skill', path: path.join(h, '.codex', 'skills', 'drawing-compat', 'SKILL.md') },
    { id: 'global:codex-instructions', scope: 'global', kind: 'instructions', path: path.join(h, '.codex', 'AGENTS.md'), content: block },
    { id: 'global:gemini-skill', scope: 'global', kind: 'skill', path: path.join(h, '.gemini', 'skills', 'drawing-compat', 'SKILL.md') },
    { id: 'global:gemini-instructions', scope: 'global', kind: 'instructions', path: path.join(h, '.gemini', 'GEMINI.md'), content: block },
    { id: 'global:cursor-rule', scope: 'global', kind: 'rule', path: path.join(h, '.cursor', 'rules', 'drawing-compat.mdc'), content: cursorRule(block) },
    { id: 'global:windsurf-rule', scope: 'global', kind: 'rule', path: path.join(h, '.windsurf', 'rules', 'drawing-compat.md'), content: block },
    { id: 'global:cline-rule', scope: 'global', kind: 'rule', path: path.join(h, '.clinerules', 'drawing-compat.md'), content: block },
    { id: 'global:roo-rule', scope: 'global', kind: 'rule', path: path.join(h, '.roo', 'rules', 'drawing-compat.md'), content: block },
    { id: 'global:kiro-rule', scope: 'global', kind: 'rule', path: path.join(h, '.kiro', 'steering', 'drawing-compat.md'), content: block },

    // ---- project adapters: visible to any agent that opens this repository ----
    { id: 'project:agents', scope: 'project', kind: 'instructions', path: path.join(root, 'AGENTS.md'), content: block },
    { id: 'project:claude', scope: 'project', kind: 'instructions', path: path.join(root, 'CLAUDE.md'), content: block },
    { id: 'project:gemini', scope: 'project', kind: 'instructions', path: path.join(root, 'GEMINI.md'), content: block },
    { id: 'project:copilot', scope: 'project', kind: 'instructions', path: path.join(root, '.github', 'copilot-instructions.md'), content: block },
    { id: 'project:cursor', scope: 'project', kind: 'rule', path: path.join(root, '.cursor', 'rules', 'drawing-compat.mdc'), content: cursorRule(block) },
    { id: 'project:windsurf', scope: 'project', kind: 'rule', path: path.join(root, '.windsurf', 'rules', 'drawing-compat.md'), content: block },
    { id: 'project:cline', scope: 'project', kind: 'rule', path: path.join(root, '.clinerules', 'drawing-compat.md'), content: block },
    { id: 'project:roo', scope: 'project', kind: 'rule', path: path.join(root, '.roo', 'rules', 'drawing-compat.md'), content: block },
    { id: 'project:continue', scope: 'project', kind: 'rule', path: path.join(root, '.continue', 'rules', 'drawing-compat.md'), content: block },
    { id: 'project:kiro', scope: 'project', kind: 'rule', path: path.join(root, '.kiro', 'steering', 'drawing-compat.md'), content: block },
    { id: 'project:trae', scope: 'project', kind: 'rule', path: path.join(root, '.trae', 'rules', 'drawing-compat.md'), content: block },
  ]
}

function hash(text) { return crypto.createHash('sha256').update(text).digest('hex') }

export function applyIntegrations({ home = os.homedir(), root = repoRoot, scope = 'all', check = false } = {}) {
  const skill = fs.readFileSync(skillPath, 'utf8')
  const targets = getTargets(home, root).filter((t) => scope === 'all' || t.scope === scope)
  const results = []
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  for (const target of targets) {
    const desired = target.kind === 'skill' ? skill : target.content
    const existing = readIfExists(target.path)
    let next = desired
    let changed = existing !== desired
    if (existing != null && target.kind !== 'skill') {
      // Merge only the canonical marked block, preserving any host-specific
      // frontmatter, heading, or neighboring rules already in this file.
      const merged = upsertBlock(existing, INSTRUCTION_BLOCK)
      changed = merged.changed
      next = merged.content
    }
    const result = { id: target.id, scope: target.scope, kind: target.kind, path: target.path, action: 'unchanged', bytes: Buffer.byteLength(next) }
    if (changed) {
      if (check) {
        result.action = 'would-change'
      } else {
        fs.mkdirSync(path.dirname(target.path), { recursive: true })
        if (existing != null) {
          const backup = `${target.path}.bak-drawing-compat-${stamp}`
          fs.copyFileSync(target.path, backup)
          result.backup = backup
        }
        fs.writeFileSync(target.path, next, 'utf8')
        result.action = existing == null ? 'created' : 'updated'
      }
    }
    result.sha256 = hash(next).slice(0, 12)
    results.push(result)
  }
  return { ok: true, check, scope, home, repoRoot: root, skill: { path: skillPath, bytes: Buffer.byteLength(skill), sha256: hash(skill).slice(0, 12) }, summary: results.reduce((acc, r) => { acc[r.action] = (acc[r.action] || 0) + 1; return acc }, {}), results }
}

function parseArgs(argv) {
  const out = { check: false, json: false, home: os.homedir(), root: repoRoot, scope: 'all' }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--check') out.check = true
    else if (a === '--json') out.json = true
    else if (a === '--home') out.home = path.resolve(argv[++i])
    else if (a === '--root') out.root = path.resolve(argv[++i])
    else if (a === '--global-only') out.scope = 'global'
    else if (a === '--project-only') out.scope = 'project'
    else if (a === '--help' || a === '-h') out.help = true
  }
  return out
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log('用法: node packages/cli/scripts/install-integrations.mjs [--check] [--json] [--global-only|--project-only] [--home DIR] [--root DIR]\n默认写入全局 AI 宿主规则/技能目录 + 当前仓库适配文件；所有改动幂等、带备份。')
  } else {
    try {
      const report = applyIntegrations(args)
      if (args.json) console.log(JSON.stringify(report, null, 2))
      else {
        console.log(`drawing-compat integrations ${args.check ? '(check)' : ''}: ${JSON.stringify(report.summary)}`)
        for (const r of report.results) console.log(`${r.action.padEnd(12)} ${r.id.padEnd(28)} ${r.bytes} bytes ${r.path}${r.backup ? ` (backup: ${r.backup})` : ''}`)
        if (args.check && report.results.some((r) => r.action === 'would-change')) process.exitCode = 1
      }
    } catch (error) {
      console.error('install-integrations failed: ' + String(error?.message || error))
      process.exitCode = 1
    }
  }
}
