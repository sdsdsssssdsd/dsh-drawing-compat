import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { applyIntegrations, INSTRUCTION_BLOCK, START, END, getTargets } from '../scripts/install-integrations.mjs'

test('integrations: installer is idempotent, merges existing rules, backs up, and check detects drift', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'drawing-compat-install-'))
  try {
    const home = path.join(tmp, 'home')
    const root = path.join(tmp, 'repo')
    fs.mkdirSync(path.join(home, '.dsh'), { recursive: true })
    fs.mkdirSync(root, { recursive: true })
    const oldAgents = '# 我的全局规则\n\n保留这一行。\n'
    const oldSkill = 'old installed skill\n'
    const oldProject = '# Existing project instructions\n\nKeep me.\n'
    fs.writeFileSync(path.join(home, '.dsh', 'AGENTS.md'), oldAgents)
    fs.mkdirSync(path.join(home, '.dsh', 'skills', 'drawing-compat'), { recursive: true })
    fs.writeFileSync(path.join(home, '.dsh', 'skills', 'drawing-compat', 'SKILL.md'), oldSkill)
    fs.writeFileSync(path.join(root, 'AGENTS.md'), oldProject)

    const targets = getTargets(home, root)
    assert.equal(targets.length, 25)
    assert.equal(new Set(targets.map((t) => t.path)).size, 25, 'target paths must be distinct')

    const first = applyIntegrations({ home, root })
    assert.equal(first.ok, true)
    assert.equal(first.summary.created, 22)
    assert.equal(first.summary.updated, 3)
    const merged = fs.readFileSync(path.join(home, '.dsh', 'AGENTS.md'), 'utf8')
    assert.ok(merged.startsWith(oldAgents), 'existing global instruction prefix preserved')
    assert.equal(merged.split(START).length - 1, 1)
    assert.equal(merged.split(END).length - 1, 1)
    assert.ok(merged.includes('drawing_render'))
    assert.ok(merged.includes('drawing-compat render'))
    const project = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8')
    assert.ok(project.startsWith(oldProject))
    assert.ok(project.includes(INSTRUCTION_BLOCK))
    const installedSkill = fs.readFileSync(path.join(home, '.agents', 'skills', 'drawing-compat', 'SKILL.md'), 'utf8')
    assert.equal(installedSkill, fs.readFileSync(path.resolve('skills/drawing-compat/SKILL.md'), 'utf8'))
    assert.ok(!installedSkill.includes('<!-- drawing-compat:start -->'), 'skill is a clean standalone file')

    const updatedTarget = first.results.find((r) => r.id === 'global:dsh-instructions')
    const updatedProject = first.results.find((r) => r.id === 'project:agents')
    const updatedSkill = first.results.find((r) => r.id === 'global:dsh-skill')
    for (const r of [updatedTarget, updatedProject, updatedSkill]) {
      assert.equal(r.action, 'updated')
      assert.ok(r.backup && fs.existsSync(r.backup), 'backup exists before overwrite: ' + r.id)
    }
    assert.equal(fs.readFileSync(updatedTarget.backup, 'utf8'), oldAgents)
    assert.equal(fs.readFileSync(updatedSkill.backup, 'utf8'), oldSkill)
    assert.equal(fs.readFileSync(updatedProject.backup, 'utf8'), oldProject)

    const second = applyIntegrations({ home, root })
    assert.ok(second.results.every((r) => r.action === 'unchanged'), 'second apply is fully idempotent')
    const third = applyIntegrations({ home, root, check: true })
    assert.ok(third.check)
    assert.ok(third.results.every((r) => r.action === 'unchanged'))

    const agentsPath = path.join(home, '.dsh', 'AGENTS.md')
    fs.appendFileSync(agentsPath, '\nuser appended config\n')
    const withTail = applyIntegrations({ home, root, check: true })
    assert.ok(withTail.results.every((r) => r.action === 'unchanged'), 'neighboring user edits outside our markers are not churn')
    // Simulate an older/corrupted drawing-compat block inside our markers.
    fs.writeFileSync(agentsPath, fs.readFileSync(agentsPath, 'utf8').replace('原生工具名 `drawing_render`', '旧版本入口'))
    const drift = applyIntegrations({ home, root, check: true })
    const changed = drift.results.filter((r) => r.action === 'would-change').map((r) => r.id)
    assert.deepEqual(changed, ['global:dsh-instructions'])
    const repaired = applyIntegrations({ home, root })
    assert.equal(repaired.results.find((r) => r.id === 'global:dsh-instructions').action, 'updated')
    const repairedText = fs.readFileSync(path.join(home, '.dsh', 'AGENTS.md'), 'utf8')
    assert.ok(repairedText.includes('user appended config'), 'tail outside marker preserved on re-apply')
    assert.equal(repairedText.split(START).length - 1, 1, 'still one marker block')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('integrations: scope filters select only global or project targets', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'drawing-compat-scope-'))
  try {
    const home = path.join(tmp, 'home')
    const root = path.join(tmp, 'repo')
    const global = applyIntegrations({ home, root, scope: 'global' })
    assert.equal(global.results.length, 14)
    assert.ok(global.results.every((r) => r.scope === 'global' && !r.id.startsWith('project:')))
    assert.ok(!fs.existsSync(path.join(root, 'AGENTS.md')))
    const project = applyIntegrations({ home, root, scope: 'project' })
    assert.equal(project.results.length, 11)
    assert.ok(project.results.every((r) => r.scope === 'project'))
    assert.ok(fs.existsSync(path.join(root, 'AGENTS.md')))
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})
