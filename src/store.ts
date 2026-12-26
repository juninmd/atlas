import { reactive, computed, shallowRef, toRaw } from 'vue'
import { categories as categoryDefs, projectTypes, classify } from './core/classify.ts'
import { createClient } from './core/github.ts'
import type { ApiError, RateInfo } from './core/github.ts'
import { analyze } from './core/analyze.ts'
import { matchesQuery, parseQuery } from './core/query.ts'
import { collectRepo, collectStack, SCHEMA } from './core/stack-collect.ts'
import { report } from './core/stack-query.ts'
import type { Report } from './core/stack-query.ts'
import { forgetSecrets } from './core/redact.ts'
import type { ReadmeDoc, Repo, RepoMeta, StackEntry, StackIndex, Status } from './core/types.ts'
import { credentials } from './lib/credentials.ts'
import { db } from './lib/db.ts'
import { statusOf } from './lib/format.ts'

export const CATEGORY_NAMES: string[] = categoryDefs.map(c => c.name)
export { projectTypes }

export type View = 'const' | 'grid' | 'deck' | 'health' | 'stack'
export type Tab = 'over' | 'tech' | 'risks' | 'readme' | 'ficha'
interface Conn { user: string; login: string; scope: 'public' | 'private'; hasToken: boolean; remembered: boolean }
interface Note { purpose: string; categories: string[] }
interface Snapshot { at: number; repos: RepoMeta[] }
interface BeforeInstallPromptEvent extends Event { prompt(): Promise<void>; userChoice: Promise<unknown> }
export interface State {
  phase: 'welcome' | 'ready'; loading: boolean; error: string; connectOpen: boolean; notice: string
  conn: Conn; rate: RateInfo
  analysis: { running: boolean; done: number; total: number; message: string }
  generated: string; repos: Repo[]; report: Report | null
  view: View; q: string; status: string; lang: string; cat: string; topic: string; ptype: string; kind: string; vis: string; pending: boolean; sort: string; colorBy: 'status' | 'lang'
  removed: Set<string>; notes: Record<string, Note>
  selected: Repo | null; tab: Tab; palette: boolean; toast: { msg: string; undo?: () => void } | null; tip: { text: string; x: number; y: number } | null
  online: boolean; installEvent: BeforeInstallPromptEvent | null; theme: string
}

function store<T>(k: string, d: T): T { try { return (JSON.parse(localStorage.getItem(k) ?? 'null') as T | null) ?? d } catch { return d } }
const persist = (k: string, v: unknown): void => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* armazenamento indisponível */ } }
const FRESH_MS = 30 * 60 * 1000
const NO_RATE: RateInfo = { limit: null, remaining: null, reset: null }
const NO_CONN: Conn = { user: '', login: '', scope: 'public', hasToken: false, remembered: false }

export const state = reactive<State>({
  phase: 'welcome', loading: false, error: '', connectOpen: false, notice: '',
  conn: { ...NO_CONN }, rate: { ...NO_RATE },
  analysis: { running: false, done: 0, total: 0, message: '' },
  generated: '', repos: [], report: null,
  view: 'const', q: '', status: '', lang: '', cat: '', topic: '', ptype: '', kind: '', vis: '', pending: false, sort: 'recent', colorBy: 'status',
  removed: new Set(store<string[]>('atlas-removed', [])), notes: store<Record<string, Note>>('atlas-notes', {}),
  selected: null, tab: 'over', palette: false, toast: null, tip: null, online: navigator.onLine, installEvent: null, theme: document.documentElement.dataset.theme || '',
})

const client = createClient({ getToken: () => credentials.token(), onRate: r => { state.rate = r } })
let raw: RepoMeta[] = []
let stackIndex: StackIndex = { schema: SCHEMA, repos: [] }
let stackByKey = new Map<string, StackEntry>()
let indexedStack: StackIndex | null = null
const stackKey = (r: Pick<RepoMeta, 'owner' | 'name'>): string => `${r.owner}/${r.name}`
function refreshStackMap(): void {
  if (indexedStack === stackIndex) return
  indexedStack = stackIndex
  stackByKey = new Map(stackIndex.repos.map(e => [stackKey(e), e]))
}
const hhmm = (ms: number | string) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

/* filtros */
// O texto de busca de cada repositório só muda quando finalidade, categorias, topics ou raio-X mudam: guarda e reaproveita.
interface Hay { purpose: string; categories: string[]; topics: string[]; scan: Repo['scan']; text: string }
const hayCache = new WeakMap<object, Hay>()
function hay(r: Repo): string {
  const { purpose, categories, topics, scan } = r, key = toRaw(r), c = hayCache.get(key)
  if (c && c.purpose === purpose && c.categories === categories && c.topics === topics && c.scan === scan) return c.text
  const text = [r.name, purpose, r.language, ...(topics || []), ...(categories || []), ...scan.techs.map(t => t.name)].join(' ').toLocaleLowerCase('pt-BR')
  hayCache.set(key, { purpose, categories, topics, scan, text })
  return text
}
const SORTS: Record<string, (a: Repo, b: Repo) => number> = {
  recent: (a, b) => (b.pushed_at || '').localeCompare(a.pushed_at || ''),
  stars: (a, b) => b.stars - a.stars,
  name: (a, b) => a.name.localeCompare(b.name),
  health: (a, b) => b.scan.health - a.scan.health,
  risks: (a, b) => b.scan.riskCount - a.scan.riskCount,
}
export const parsedQuery = computed(() => parseQuery(state.q))
export const filtered = computed<Repo[]>(() => {
  const query = parsedQuery.value
  return state.repos.filter(r => !state.removed.has(r.name)
    && matchesQuery(r, query, hay(r))
    && (!state.status || statusOf(r) === state.status)
    && (!state.cat || (state.cat === 'uncategorized' ? !r.categories.length : r.categories.includes(state.cat)))
    && (!state.lang || r.language === state.lang)
    && (!state.topic || (state.topic === 'missing' ? !r.topics.length : r.topics.includes(state.topic)))
    && (!state.ptype || r.projectType === state.ptype)
    && (!state.vis || r.private === (state.vis === 'private'))
    && (!state.pending || r.purposeSource === 'Pendente')
    && (!state.kind || (state.kind === 'fork' ? r.fork : state.kind === 'archived' ? r.archived : !r.fork && !r.archived))
  ).sort(SORTS[state.sort] ?? SORTS.recent!)
})
export const activeSet = computed(() => new Set(filtered.value.map(r => r._i)))
/** Quantos repositórios (fora os removidos) há em cada status, para os chips de filtro. */
export const statusCounts = computed(() => {
  const c: Partial<Record<Status, number>> = {}
  for (const r of state.repos) if (!state.removed.has(r.name)) c[r.scan.status] = (c[r.scan.status] ?? 0) + 1
  return c
})
export const options = computed(() => ({
  languages: [...new Set(state.repos.map(r => r.language).filter((l): l is string => Boolean(l)))].sort(),
  topics: [...new Set(state.repos.flatMap(r => r.topics))].sort(),
  types: [...new Set(state.repos.map(r => r.projectType).filter((t): t is string => Boolean(t)))],
}))
export const totals = computed(() => {
  const deep = state.repos.filter(r => r.scan.deep)
  return { all: state.repos.length, deep: deep.length, risks: state.repos.reduce((a, r) => a + r.scan.riskCount, 0), noCI: deep.filter(r => r.scan.risks.some(x => x.id === 'no-ci')).length, private: state.repos.filter(r => r.private).length }
})
export function resetFilters(): void { Object.assign(state, { q: '', status: '', lang: '', cat: '', topic: '', ptype: '', kind: '', vis: '', pending: false, sort: 'recent' }) }

/* montagem do catálogo a partir da lista crua */
const entryOf = (r: Pick<RepoMeta, 'owner' | 'name'>): StackEntry | undefined => { refreshStackMap(); return stackByKey.get(stackKey(r)) }
function applyNote(repo: Repo): Repo {
  const n = state.notes[repo.name]
  if (n) { repo.purpose = n.purpose; repo.categories = n.categories; repo.purposeSource = 'Anotação pessoal' }
  return repo
}
function build(list: RepoMeta[]): void {
  raw = list
  state.repos = list.map((r, i) => applyNote({ ...classify(r), _i: i, scan: analyze(r, entryOf(r)) }))
}
/** Divergências entre repositórios (Node, gerenciador de pacotes, Docker, workflows), a partir do índice de stack. */
const refreshReport = (): void => { refreshStackMap(); state.report = stackIndex.repos.length ? report(stackIndex) : null }
function rescan(repo: Repo): void { const r = raw.find(x => x.name === repo.name); if (r) repo.scan = analyze(r, entryOf(r)) }

function explain(e: unknown): string {
  const err = e as ApiError
  if (err.rateLimited) return `O limite de requisições do GitHub esgotou${err.resetAt ? `. Volta às ${hhmm(err.resetAt)}` : ''}. Um token aumenta o limite de 60 para 5.000 por hora.`
  if (err.status === 401) return 'Token inválido ou expirado. Gere um novo e tente de novo.'
  if (err.status === 404) return 'Usuário não encontrado no GitHub.'
  if (err.status === 403) return 'O GitHub recusou a consulta. Confira as permissões do token (Contents e Metadata, somente leitura).'
  return err.message || 'Algo deu errado ao falar com o GitHub.'
}

/* conexão */
export interface ConnectInput { user?: string; token?: string | null; remember?: boolean; force?: boolean }
/** Falhas passageiras (sem rede, cota esgotada, GitHub fora do ar) não impedem de ver o que já está salvo neste navegador. */
const isTemporary = (e: ApiError): boolean => Boolean(e.network || e.rateLimited || (e.status && e.status >= 500))
let temporaryFailure = false
async function openSaved(user: string, hasToken: boolean, reason: string): Promise<boolean> {
  const key = (withPrivate: boolean) => `snap:${user.toLowerCase()}:${withPrivate}`
  const own = hasToken ? await db.get<Snapshot>(key(true)) : undefined
  const snap = own ?? await db.get<Snapshot>(key(false))
  if (!snap) return false
  state.conn = { user, login: '', scope: own ? 'private' : 'public', hasToken, remembered: credentials.remembered() }
  stackIndex = (await db.get<StackIndex>(`stack:${user.toLowerCase()}`)) || { schema: SCHEMA, repos: [] }
  refreshReport()
  state.generated = new Date(snap.at).toISOString(); build(snap.repos)
  const when = new Date(snap.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  Object.assign(state, { notice: `Mostrando o catálogo salvo em ${when}. ${reason}`, error: '', phase: 'ready', connectOpen: false })
  return true
}
export async function connect({ user = '', token, remember = false, force = false }: ConnectInput): Promise<boolean> {
  state.error = ''; state.loading = true
  try {
    const cleanUser = user.trim(), cleanToken = (token ?? '').trim()
    const auth = createClient({ getToken: () => cleanToken || null, onRate: r => { state.rate = r } })
    let login: string | null = null
    if (cleanToken) login = (await auth.me()).login
    const target = cleanUser || login
    if (!target) throw new Error('Informe o usuário do GitHub ou um token.')
    const includePrivate = Boolean(cleanToken) && login!.toLowerCase() === target.toLowerCase()
    const key = `snap:${target.toLowerCase()}:${includePrivate}`
    const snap = force ? undefined : await db.get<Snapshot>(key)
    const nextStack = (await db.get<StackIndex>(`stack:${target.toLowerCase()}`)) || { schema: SCHEMA, repos: [] }
    const cachedSnap = snap && Date.now() - snap.at < FRESH_MS
    const list = cachedSnap ? null : await auth.inventory({ user: target, includePrivate })
    // Só persiste credenciais depois que todas as consultas deram certo: erro de token ou usuário não sobrescreve a sessão válida.
    credentials.saveToken(cleanToken, remember); credentials.saveUser(target)
    state.conn = { user: target, login: login || '', scope: includePrivate ? 'private' : 'public', hasToken: Boolean(cleanToken), remembered: Boolean(cleanToken) && remember }
    stackIndex = nextStack
    refreshReport()
    if (cachedSnap) { state.generated = new Date(snap!.at).toISOString(); build(snap!.repos) }
    else {
      await db.set(key, { at: Date.now(), repos: list! } satisfies Snapshot); state.generated = new Date().toISOString(); build(list!)
    }
    state.phase = 'ready'; state.connectOpen = false; state.notice = ''
    return true
  } catch (e) { state.error = explain(e); temporaryFailure = isTemporary(e as ApiError); return false } finally { state.loading = false }
}
// The connect modal (where state.error is rendered) is closed during a refresh, so report the outcome in a toast.
export async function refresh(): Promise<boolean> {
  if (state.loading) return false
  const ok = await connect({ user: state.conn.user, token: credentials.token(), remember: credentials.remembered(), force: true })
  toast(ok ? `Catálogo atualizado: ${state.repos.length} repositórios.` : `Não foi possível atualizar. ${state.error}`)
  return ok
}
export async function disconnect(): Promise<void> {
  credentials.clearAll(); forgetSecrets(); await db.clear()
  raw = []; stackIndex = { schema: SCHEMA, repos: [] }
  Object.assign(state, { repos: [], report: null, phase: 'welcome', error: '', conn: { ...NO_CONN }, rate: { ...NO_RATE }, generated: '', selected: null, connectOpen: false, notice: '' })
  resetFilters()
}
export async function init(): Promise<void> {
  const token = credentials.token(), user = credentials.user()
  if (!token && !user) { state.connectOpen = true; return }
  state.conn.user = user
  if (await connect({ user, token, remember: credentials.remembered() })) return
  if (!temporaryFailure || !await openSaved(user, Boolean(token), state.error)) state.connectOpen = true
}

/* análise profunda (árvore, manifestos e workflows) */
const lowQuota = (): string | null => { const { remaining, reset } = client.rate(); return remaining != null && remaining < 40 ? `cota do GitHub quase esgotada${reset ? `, volta às ${hhmm(reset)}` : ''}` : null }
export async function analyzeAll(): Promise<void> {
  if (!state.conn.hasToken) { state.analysis.message = 'A análise completa gasta ~6 requisições por repositório. Conecte um token para usá-la.'; return }
  const a = state.analysis
  if (a.running) return
  Object.assign(a, { running: true, done: 0, total: raw.length, message: '' })
  const { index, fetched, failed, halted } = await collectStack(raw, stackIndex, { get: (p, o) => client.api(p, o), onProgress: (d, t) => { a.done = d; a.total = t }, shouldStop: lowQuota })
  stackIndex = index; await db.set(`stack:${state.conn.user.toLowerCase()}`, index)
  state.repos.forEach(rescan); refreshReport()
  Object.assign(a, { running: false, message: halted ? `Parou: ${halted}. Rode de novo para continuar de onde parou.` : `${fetched} repositórios analisados${failed ? `, ${failed} com falha` : ''}.` })
}
export async function analyzeOne(repo: Repo): Promise<void> {
  const r = raw.find(x => x.name === repo.name); if (!r) return
  const stop = lowQuota(); if (stop) { state.analysis.message = `Não analisei: ${stop}.`; return }
  try {
    const result = await collectRepo(r, (p, o) => client.api(p, o))
    const entry: StackEntry = { name: r.name, owner: r.owner, private: r.private, archived: r.archived, fork: r.fork, branch: r.branch, pushed_at: r.pushed_at, ...result }
    stackIndex = { ...stackIndex, repos: [...stackIndex.repos.filter(e => !(e.owner === r.owner && e.name === r.name)), entry] }
    await db.set(`stack:${state.conn.user.toLowerCase()}`, stackIndex); rescan(repo); refreshReport()
  } catch (e) { state.analysis.message = explain(e) }
}

/* README sob demanda */
export async function loadReadme(repo: Repo): Promise<ReadmeDoc> {
  const cur = repo.readme
  if (cur && cur.status !== 'unloaded' && !(cur.status === 'error' && !cur.rateLimited)) return cur
  void loadRenderer()
  const doc = await client.readme(repo)
  repo.readme = doc
  if (doc.status === 'ok' && !state.notes[repo.name] && repo.purposeSource === 'Pendente') {
    const { enrich } = await import('./core/catalog.ts')
    const e = enrich(raw.find(x => x.name === repo.name) || repo, doc)
    Object.assign(repo, { purpose: e.purpose, purposeSource: e.purposeSource, categories: e.categories, suggestedTopics: e.suggestedTopics, projectType: e.projectType })
  }
  return doc
}
// O renderizador (markdown-it) só carrega quando o primeiro README é aberto: o app abre sem ele.
let current: Repo | null = null
const renderMarkdown = shallowRef<((text: string) => string) | null>(null)
let rendererLoad: Promise<void> | undefined
function loadRenderer(): Promise<void> {
  rendererLoad ??= import('./lib/md.ts').then(
    m => { renderMarkdown.value = m.createRenderer(() => current ? `${current.url}/blob/${current.branch || 'main'}/README.md` : 'https://github.com/') },
    () => { rendererLoad = undefined })
  return rendererLoad
}
/** HTML seguro do README; devolve '' enquanto o renderizador carrega (quem chama num computed recalcula quando ele chega). */
export const renderFor = (repo: Repo, text: string): string => {
  current = repo
  const render = renderMarkdown.value
  if (!render) { void loadRenderer(); return '' }
  return render(text)
}

/* ficha pessoal, remoção, toast, tema */
export async function saveNote(repo: Repo, { purpose, categories }: Note): Promise<void> {
  state.notes[repo.name] = { purpose, categories }; persist('atlas-notes', state.notes)
  repo.purpose = purpose; repo.categories = categories; repo.purposeSource = 'Anotação pessoal'
}
let toastTimer: ReturnType<typeof setTimeout> | undefined
export function toast(msg: string, undo?: () => void): void { state.toast = { msg, undo }; clearTimeout(toastTimer); toastTimer = setTimeout(() => { state.toast = null }, 5200) }
export function removeRepo(repo: Repo): void {
  state.removed.add(repo.name); persist('atlas-removed', [...state.removed])
  toast(`${repo.name} removido do catálogo.`, () => { state.removed.delete(repo.name); persist('atlas-removed', [...state.removed]) })
}
export function setTip(text: string | null, x = 0, y = 0): void { state.tip = text ? { text, x, y } : null }
export function toggleTheme(): void {
  const el = document.documentElement, dark = el.dataset.theme ? el.dataset.theme === 'dark' : !matchMedia('(prefers-color-scheme: light)').matches
  el.dataset.theme = dark ? 'light' : 'dark'; state.theme = el.dataset.theme; persist('atlas-theme', el.dataset.theme)
}
export function openRepo(repo: Repo, tab: Tab = 'over'): void { state.selected = repo; state.tab = tab }
