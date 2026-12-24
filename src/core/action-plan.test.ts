import test from 'node:test'
import assert from 'node:assert/strict'
import { actionPlan } from './action-plan.ts'
import { analyze } from './analyze.ts'
import { enrich } from './catalog.ts'
import { repo as meta } from './stack-fixtures.ts'
import type { Repo, RepoMeta } from './types.ts'

const NOW = Date.parse('2026-11-11T00:00:00Z')
const days = (n: number) => new Date(NOW - n * 86400000).toISOString()
const mk = (name: string, over: Partial<RepoMeta> = {}): Repo => {
  const r = meta(name, { description: `Projeto ${name}`, topics: ['demo'], license: 'MIT', pushed_at: days(5), ...over })
  return { ...enrich(r), _i: 0, scan: analyze(r, null, NOW) }
}

test('actionPlan soma o ganho real de cada risco entre repositórios e ordena pelo maior ganho', () => {
  const repos = [
    mk('a', { open_issues: 25 }),
    mk('b', { open_issues: 30, license: null }),
    mk('c', { license: null, topics: [], description: '' }),
    mk('clean'),
  ]
  const plan = actionPlan(repos, NOW)
  const byId = Object.fromEntries(plan.map(x => [x.id, x]))
  // a: many-issues (+4); b: many-issues (+3) + no-license (+3); c: no-license (+4), no-topics (+2), no-description (+2)
  assert.equal(byId['many-issues']!.count, 2)
  assert.equal(byId['many-issues']!.gainTotal, 7)
  assert.equal(byId['no-license']!.count, 2)
  assert.equal(byId['no-license']!.gainTotal, 7)
  assert.equal(byId['no-topics']!.gainTotal, 2)
  assert.equal(byId['no-description']!.gainTotal, 2)
  assert.deepEqual(plan.map(x => x.id), ['many-issues', 'no-license', 'no-description', 'no-topics'])
  assert.ok(plan.every(x => x.gainAvg === x.gainTotal / x.count))
  assert.ok(!plan.some(x => x.top.name === 'clean'))
})

test('actionPlan aponta o repositório com maior ganho individual e ignora ids repetidos', () => {
  const repos = [mk('a', { open_issues: 25 }), mk('b', { open_issues: 30, license: null })]
  const many = actionPlan(repos, NOW).find(x => x.id === 'many-issues')!
  assert.equal(many.top.name, 'a')
  assert.equal(many.topGain, 4)
  const dup: Repo = { ...repos[0]!, scan: { ...repos[0]!.scan, risks: [repos[0]!.scan.risks[0]!, { ...repos[0]!.scan.risks[0]! }] } }
  assert.equal(actionPlan([dup], NOW).find(x => x.id === 'many-issues')!.count, 1)
})

test('actionPlan devolve vazio sem riscos e preserva rótulo, dica e gravidade', () => {
  assert.deepEqual(actionPlan([mk('clean')], NOW), [])
  const item = actionPlan([mk('no-ci-like', { open_issues: 20 })], NOW)[0]!
  assert.equal(item.label, 'Muitas issues abertas')
  assert.equal(item.sev, 'media')
  assert.ok(item.fix.length > 0)
})
