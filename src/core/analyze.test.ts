import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, healthBreakdown, risksOf, statusOf } from './analyze.ts'
import type { Stack, StackEntry } from './types.ts'

const NOW = Date.parse('2026-11-11T00:00:00Z')
const days = (n: number) => new Date(NOW - n * 86400000).toISOString()
const base = { name: 'x', description: 'd', topics: ['a'], license: 'MIT', fork: false, archived: false, open_issues: 0, pushed_at: days(5) }
const entry = (over: Partial<Stack> = {}): StackEntry => ({ name: 'x', owner: 'o', private: false, archived: false, fork: false, branch: 'main', pushed_at: null, status: 'ok', stack: { deps: [{ ecosystem: 'npm', name: 'vue', range: '^3', kind: 'prod' as const, path: '' }], runtimes: {}, lockfiles: ['pnpm-lock.yaml'], ci: { workflows: 1, reusable: [] }, parseErrors: [], ...over } })

test('status segue arquivado, idade e estrutura', () => {
  assert.equal(statusOf({ ...base, archived: true }, null, NOW), 'abandonado')
  assert.equal(statusOf({ ...base, pushed_at: days(400) }, null, NOW), 'abandonado')
  assert.equal(statusOf({ ...base, pushed_at: days(200) }, null, NOW), 'manutencao')
  assert.equal(statusOf(base, null, NOW), 'ativo')
  assert.equal(statusOf({ ...base, description: '', topics: [], license: null }, null, NOW), 'experimento')
})
test('riscos leves usam só metadados da lista', () => {
  const s = analyze({ ...base, description: '', topics: [], license: null, open_issues: 30 }, null, NOW)
  assert.deepEqual(s.risks.map(r => r.id).sort(), ['many-issues', 'no-description', 'no-license', 'no-topics'])
  assert.equal(s.deep, false)
  assert.ok(s.risks.every(r => r.fix))
})
test('análise profunda detecta CI, lockfile e imagem sem versão', () => {
  const s = analyze(base, entry({ ci: { workflows: 0, reusable: [] }, lockfiles: [], runtimes: { docker: ['node:latest'] } }), NOW)
  assert.deepEqual(s.risks.map(r => r.id).sort(), ['docker-latest', 'no-ci', 'no-lockfile'])
  assert.equal(s.deep, true)
  assert.deepEqual(s.techs.map(t => t.name), ['vue'])
})
test('forks e arquivados não recebem riscos de CI', () => {
  const bare = entry({ ci: { workflows: 0, reusable: [] }, lockfiles: [] })
  assert.ok(!analyze({ ...base, fork: true }, bare, NOW).risks.some(r => r.id === 'no-ci'))
  assert.ok(!analyze({ ...base, archived: true }, bare, NOW).risks.some(r => r.id === 'no-ci'))
})
test('repositório sem pushed_at diz que nunca recebeu push em vez de "Infinity ano(s)"', () => {
  const stale = risksOf({ ...base, pushed_at: null }, null, NOW).find(r => r.id === 'stale')
  assert.equal(stale?.text, 'Nunca recebeu push.')
})
test('saúde fica entre 4 e 99 e cai com riscos', () => {
  const ok = analyze(base, entry(), NOW), bad = analyze({ ...base, description: '', topics: [], license: null, open_issues: 50, pushed_at: days(500) }, null, NOW)
  assert.ok(ok.health > bad.health)
  assert.ok(ok.health <= 99 && bad.health >= 4)
})
test('entrada com erro ou vazia não conta como análise profunda', () => {
  assert.equal(analyze(base, { ...entry(), status: 'error' }, NOW).deep, false)
})
test('Docker com porta de registry e sem tag conta como imagem sem versão fixa', () => {
  const risks = (docker: string[]) => analyze(base, entry({ runtimes: { docker } }), NOW).risks.map(r => r.id)
  assert.ok(risks(['registry:5000/app']).includes('docker-latest'))
  assert.ok(risks(['registry:5000/app:latest']).includes('docker-latest'))
  assert.ok(!risks(['registry:5000/app:1.2']).includes('docker-latest'))
  assert.ok(!risks(['node@sha256:abc123']).includes('docker-latest'))
})

test('potencial de saúde desconta zero riscos e mostra o ganho possível', () => {
  const s = analyze({ ...base, open_issues: 25 }, null, NOW)
  const b = healthBreakdown(s.status, base, s.risks, NOW)
  assert.deepEqual(b, { base: 72, recent: 8, penalty: 3.75, health: 76, potential: 80 })
  assert.equal(s.health, 76)
  assert.equal(s.potential, 80)
})
test('sem riscos o potencial coincide com a saúde; status e idade mudam a base', () => {
  const clean = analyze(base, null, NOW)
  assert.equal(clean.potential, clean.health)
  assert.equal(clean.potential, 80)
  const abandoned = analyze({ ...base, archived: true }, null, NOW)
  assert.equal(abandoned.potential, 32)
  const stale = analyze({ ...base, pushed_at: days(200) }, null, NOW)
  assert.equal(stale.potential, 58)
})
test('potencial é consistente com a saúde em todos os cenários', () => {
  const cases = [
    analyze(base, null, NOW),
    analyze(base, entry(), NOW),
    analyze({ ...base, open_issues: 25 }, null, NOW),
    analyze({ ...base, archived: true }, null, NOW),
    analyze({ ...base, description: '', topics: [], license: null, open_issues: 30 }, null, NOW),
  ]
  for (const scan of cases) {
    assert.ok(scan.potential >= scan.health)
    assert.equal(scan.health, healthBreakdown(scan.status, base, scan.risks, NOW).health)
    assert.equal(scan.potential, healthBreakdown(scan.status, base, scan.risks, NOW).potential)
    if (scan.risks.length === 0) assert.equal(scan.health, scan.potential)
  }
})
