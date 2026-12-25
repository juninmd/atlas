import test from 'node:test'
import assert from 'node:assert/strict'
import { matchesQuery, parseQuery, withoutToken } from './query.ts'
import { enrich } from './catalog.ts'
import { analyze } from './analyze.ts'
import { repo as meta } from './stack-fixtures.ts'
import type { Repo, RepoMeta, StackEntry } from './types.ts'

const NOW = Date.now()
const entry = (over: Record<string, unknown> = {}): StackEntry => ({
  name: 'x', owner: 'o', private: false, archived: false, fork: false, branch: 'main', pushed_at: null, status: 'ok',
  stack: { deps: [{ ecosystem: 'npm', name: 'vue', range: '^3', kind: 'prod', path: 'package.json' }], runtimes: {}, lockfiles: ['pnpm-lock.yaml'], ci: { workflows: 1, reusable: [] }, parseErrors: [], ...over },
})
const mk = (name: string, over: Partial<RepoMeta> = {}, deep: StackEntry | null = null): Repo => {
  const r = meta(name, { description: `Projeto ${name}`, pushed_at: new Date(NOW - 86400000).toISOString(), ...over })
  return { ...enrich(r), _i: 0, scan: analyze(r, deep, NOW) }
}

const repos = [
  mk('alpha', { language: 'TypeScript', stars: 120, topics: ['cli'], license: 'MIT' }, entry()),
  mk('beta', { language: 'Python', stars: 4, topics: [], license: null, description: '', pushed_at: new Date(NOW - 500 * 86400000).toISOString() }),
  mk('gamma', { language: 'Go', stars: 12, archived: true }, null),
]

test('parseQuery separa operadores reconhecidos do texto livre', () => {
  const q = parseQuery('status:abandonado lang:Python stars:>=10 health:>50 risks:0 is:public has:license relatório')
  assert.equal(q.text, 'relatório')
  assert.deepEqual(q.filters.map(f => [f.key, f.op, f.value]), [
    ['status', null, 'abandonado'], ['lang', null, 'python'], ['stars', '>=', 10], ['health', '>', 50],
    ['risks', '=', 0], ['is', null, 'public'], ['has', null, 'license'],
  ])
})

test('parseQuery aceita aliases em português, acentos e mantém tokens desconhecidos como texto', () => {
  const q = parseQuery('linguagem:javascript saúde:>=60 estrelas:>5 tópico:CLI is:privado tem:CI foo:bar')
  assert.deepEqual(q.filters.map(f => [f.key, f.value]), [
    ['lang', 'javascript'], ['health', 60], ['stars', 5], ['topic', 'cli'], ['is', 'private'], ['has', 'ci'],
  ])
  assert.equal(q.text, 'foo:bar')
  assert.equal(parseQuery('status:inexistente stars:abc').filters.length, 0)
  assert.equal(parseQuery('status:inexistente stars:abc').text, 'status:inexistente stars:abc')
})

test('matchesQuery casa status, linguagem, topic, números e texto livre em conjunto', () => {
  const run = (q: string) => repos.filter(r => matchesQuery(r, parseQuery(q))).map(r => r.name)
  assert.deepEqual(run('status:abandonado lang:python'), ['beta'])
  assert.deepEqual(run('stars:>=10'), ['alpha', 'gamma'])
  assert.deepEqual(run('stars:>100 risks:0 has:ci'), ['alpha'])
  assert.deepEqual(run('is:archived'), ['gamma'])
  assert.deepEqual(run('is:original has:license'), ['alpha'])
  assert.deepEqual(run('topic:cli hello'), [])
  assert.deepEqual(run('alpha'), ['alpha'])
  assert.deepEqual(run('status:existente'), [])
})

test('matchesQuery distingue análise profunda de metadados em has:lockfile e has:ci', () => {
  const q = parseQuery('has:lockfile')
  assert.ok(matchesQuery(repos[0]!, q))
  assert.ok(!matchesQuery(repos[1]!, q))
  const noCi = mk('sem-ci', {}, entry({ ci: { workflows: 0, reusable: [] } }))
  assert.ok(!matchesQuery(noCi, parseQuery('has:ci')))
})

test('withoutToken remove só o token clicado', () => {
  assert.equal(withoutToken('status:ativo lang:python texto extra', 'lang:python'), 'status:ativo texto extra')
  assert.equal(withoutToken('  status:ativo   alpha  ', 'status:ativo'), 'alpha')
  assert.equal(withoutToken('alpha', 'nao-existe'), 'alpha')
})
