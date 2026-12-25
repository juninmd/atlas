import type { Repo, Status } from './types.ts'

// Busca com operadores: status:, lang:, topic:, stars:, health:, risks:, is: e has:.
// Termos sem operador continuam sendo texto livre, casado com o mesmo texto de busca da interface.

export type Cmp = '>=' | '<=' | '>' | '<' | '='
export type FilterKey = 'status' | 'lang' | 'topic' | 'stars' | 'health' | 'risks' | 'is' | 'has'

export interface QueryFilter { raw: string; key: FilterKey; op: Cmp | null; value: string | number }
export interface ParsedQuery { terms: string[]; text: string; filters: QueryFilter[] }

const norm = (s: string): string => s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const KEYS: Record<string, FilterKey> = {
  status: 'status', lang: 'lang', linguagem: 'lang', topic: 'topic', topico: 'topic', topics: 'topic',
  stars: 'stars', estrela: 'stars', estrelas: 'stars', health: 'health', saude: 'health',
  risks: 'risks', risk: 'risks', risco: 'risks', riscos: 'risks', is: 'is', has: 'has', tem: 'has',
}
const STATUSES: Record<string, Status> = { ativo: 'ativo', manutencao: 'manutencao', experimento: 'experimento', abandonado: 'abandonado' }
const IS: Record<string, string> = {
  private: 'private', privado: 'private', public: 'public', publico: 'public',
  fork: 'fork', archived: 'archived', arquivado: 'archived', original: 'original',
}
const HAS: Record<string, string> = {
  ci: 'ci', lockfile: 'lockfile', license: 'license', licenca: 'license',
  topics: 'topics', description: 'description', descricao: 'description',
}

function parseFilter(raw: string, rawKey: string, rawValue: string): QueryFilter | null {
  const key = KEYS[norm(rawKey)]
  if (!key) return null
  const value = norm(rawValue.trim())
  if (!value) return null
  if (key === 'status') {
    const status = STATUSES[value]
    return status ? { raw, key, op: null, value: status } : null
  }
  if (key === 'is') {
    const flag = IS[value]
    return flag ? { raw, key, op: null, value: flag } : null
  }
  if (key === 'has') {
    const flag = HAS[value]
    return flag ? { raw, key, op: null, value: flag } : null
  }
  if (key === 'lang' || key === 'topic') return { raw, key, op: null, value }
  const m = /^(>=|<=|>|<|=)?(\d+)$/.exec(rawValue.trim())
  if (!m) return null
  return { raw, key, op: (m[1] as Cmp | undefined) ?? '=', value: Number(m[2]) }
}

export function parseQuery(input: string): ParsedQuery {
  const terms: string[] = [], filters: QueryFilter[] = []
  for (const raw of input.trim().split(/\s+/).filter(Boolean)) {
    const m = /^([^:\s]+):(.+)$/.exec(raw)
    if (m) {
      const filter = parseFilter(raw, m[1]!, m[2]!)
      if (filter) { filters.push(filter); continue }
    }
    terms.push(raw)
  }
  return { terms, text: terms.join(' '), filters }
}

const matchCmp = (actual: number, op: Cmp, expected: number): boolean =>
  op === '>=' ? actual >= expected : op === '<=' ? actual <= expected : op === '>' ? actual > expected : op === '<' ? actual < expected : actual === expected

function matchFilter(repo: Repo, f: QueryFilter): boolean {
  switch (f.key) {
    case 'status': return repo.scan.status === f.value
    case 'lang': return norm(repo.language ?? '') === f.value
    case 'topic': return repo.topics.some(t => norm(t) === f.value)
    case 'stars': return matchCmp(repo.stars, f.op ?? '=', Number(f.value))
    case 'health': return matchCmp(repo.scan.health, f.op ?? '=', Number(f.value))
    case 'risks': return matchCmp(repo.scan.riskCount, f.op ?? '=', Number(f.value))
    case 'is':
      if (f.value === 'private') return repo.private
      if (f.value === 'public') return !repo.private
      if (f.value === 'fork') return repo.fork
      if (f.value === 'archived') return repo.archived
      return !repo.fork && !repo.archived
    case 'has': {
      const s = repo.scan.signals
      if (f.value === 'ci') return s?.ci === true
      if (f.value === 'lockfile') return s?.lockfile === true
      if (f.value === 'license') return Boolean(repo.license)
      if (f.value === 'topics') return repo.topics.length > 0
      return Boolean(repo.description)
    }
  }
}

/** Casa o repositório com os filtros e com o texto livre. `hay` pode vir pronto do cache da interface. */
export function matchesQuery(repo: Repo, parsed: ParsedQuery, hay?: string): boolean {
  if (parsed.text) {
    const text = hay ?? [repo.name, repo.purpose, repo.language, ...(repo.topics || []), ...(repo.categories || []), ...repo.scan.techs.map(t => t.name)].join(' ')
    if (!text.toLocaleLowerCase('pt-BR').includes(parsed.text.toLocaleLowerCase('pt-BR'))) return false
  }
  return parsed.filters.every(f => matchFilter(repo, f))
}

/** Remove uma ocorrência do token da consulta, preservando o restante. */
export function withoutToken(input: string, raw: string): string {
  const tokens = input.trim().split(/\s+/).filter(Boolean)
  const i = tokens.indexOf(raw)
  if (i >= 0) tokens.splice(i, 1)
  return tokens.join(' ')
}
