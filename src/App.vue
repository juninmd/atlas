<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { state, init, refresh, analyzeAll, filtered, totals, resetFilters, options, statusCounts, CATEGORY_NAMES, projectTypes, toggleTheme, toast } from './store.ts'
import { download, toCsv, toJson, toMarkdown, topicsPlan } from './lib/export.ts'
import type { View } from './store.ts'
import type { Repo, Status } from './core/types.ts'
import { STATUS } from './lib/format.ts'
import ConstellationView from './components/ConstellationView.vue'
import GridView from './components/GridView.vue'
import DeckView from './components/DeckView.vue'
import HealthView from './components/HealthView.vue'
import StackView from './components/StackView.vue'
import Drawer from './components/Drawer.vue'
import Palette from './components/Palette.vue'
import ConnectModal from './components/ConnectModal.vue'
import QueryChips from './components/QueryChips.vue'

const HASH: Record<View, string> = { const: 'constelacao', grid: 'grade', deck: 'deck', health: 'saude', stack: 'stack' }
const fromHash = (): View | null => (Object.entries(HASH).find(([, h]) => h === location.hash.slice(1))?.[0] as View | undefined) ?? null
const onHash = (): void => { const v = fromHash(); if (v) state.view = v }
const menu = ref<HTMLDetailsElement | null>(null)
type Kind = 'json' | 'csv' | 'md' | 'topics'
function exportAs(kind: Kind): void {
  const repos = filtered.value as Repo[], stamp = new Date().toISOString().slice(0, 10), who = state.conn.user || 'atlas'
  if (kind === 'csv') download(`atlas-${who}-${stamp}.csv`, toCsv(repos), 'text/csv')
  else if (kind === 'json') download(`atlas-${who}-${stamp}.json`, toJson(repos), 'application/json')
  else if (kind === 'md') download(`atlas-${who}-${stamp}.md`, toMarkdown(repos, { user: who, date: stamp }), 'text/markdown')
  else download('topics-plan.json', JSON.stringify(topicsPlan(repos), null, 2) + '\n', 'application/json')
  if (menu.value) menu.value.open = false
  toast(kind === 'topics' ? 'Plano de topics exportado. Salve em .catalog/topics-plan.json e rode pnpm topics:apply.' : `${repos.length} repositórios exportados.`)
}
const VIEWS: [View, string, string][] = [
  ['const', 'Constelação', 'M6 7a2 2 0 1 0 0 .01M17 5a1.5 1.5 0 1 0 0 .01M14 14a2.5 2.5 0 1 0 0 .01M5 18a1.5 1.5 0 1 0 0 .01M19 19a2 2 0 1 0 0 .01M6 7l8 7M17 5l-3 9M14 14l5 5M5 18l9-4'],
  ['grid', 'Grade', 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'],
  ['deck', 'Deck', 'M5 5h14v14H5zM2 8v8M22 8v8'],
  ['health', 'Saúde', 'M3 12h4l3-8 4 16 3-8h4'],
  ['stack', 'Quem usa?', 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5'],
]
const search = ref<HTMLInputElement | null>(null)
// No celular os filtros ficam recolhidos: abertos, ocupavam quase toda a tela e sobrava uma faixa para o conteúdo.
const showFilters = ref(false)
const activeFilters = computed(() => [state.lang, state.cat, state.topic, state.ptype, state.kind, state.vis].filter(Boolean).length + (state.sort === 'recent' ? 0 : 1))
const statuses: Status[] = ['ativo', 'manutencao', 'experimento', 'abandonado']
const tipLeft = (x: number): number => Math.min(innerWidth - 270, x + 14)
const rateTxt = () => state.rate.limit ? `${state.rate.remaining}/${state.rate.limit} consultas` : ''
const netTxt = computed(() => !state.online ? 'Você está offline' : state.phase === 'ready' ? `${state.conn.scope === 'private' ? 'Com privados' : 'Só públicos'} · ${rateTxt()}` : 'Não conectado')

function onKey(e: KeyboardEvent): void {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '')
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); state.palette = !state.palette; return }
  if (e.key === '/' && !typing && !state.selected && !state.palette) { e.preventDefault(); search.value?.focus() }
}
const onOnline = () => state.online = true, onOffline = () => state.online = false
const onInstall = (e: Event): void => { e.preventDefault(); state.installEvent = e as typeof state.installEvent }
onMounted(() => { onHash(); init(); addEventListener('hashchange', onHash); addEventListener('keydown', onKey); addEventListener('online', onOnline); addEventListener('offline', onOffline); addEventListener('beforeinstallprompt', onInstall) })
onBeforeUnmount(() => { removeEventListener('hashchange', onHash); removeEventListener('keydown', onKey); removeEventListener('online', onOnline); removeEventListener('offline', onOffline); removeEventListener('beforeinstallprompt', onInstall) })
async function install() { const e = state.installEvent; if (!e) return; e.prompt(); await e.userChoice; state.installEvent = null }
watch(() => state.view, v => { document.querySelector('.stage')?.scrollTo(0, 0); if (location.hash.slice(1) !== HASH[v]) history.replaceState(null, '', `#${HASH[v]}`) })
</script>

<template>
  <div class="app">
    <aside class="rail" aria-label="Navegação">
      <div class="brand"><i aria-hidden="true"></i>atlas</div>
      <button v-for="[id, label, path] in VIEWS" :key="id" class="vbtn" :data-view="id" :aria-pressed="state.view === id" @click="state.view = id">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="path" /></svg>{{ label }}
      </button>
      <button class="vbtn util" aria-label="Abrir paleta de comandos" @click="state.palette = true"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg><span class="lbl">Comandos</span> <kbd>Ctrl K</kbd></button>
      <div class="sp"></div>
      <button v-if="state.installEvent" class="btn install" @click="install">Instalar app</button>
      <button class="vbtn" id="connBtn" @click="state.connectOpen = true"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg><span class="who-txt">{{ state.phase === 'ready' ? state.conn.user : 'Conectar' }}</span></button>
      <button v-if="state.phase === 'ready'" id="refreshBtn" class="vbtn util" :disabled="state.loading" :aria-busy="state.loading" @click="refresh"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7M21 4v5h-5" /></svg><span class="lbl">{{ state.loading ? 'Atualizando…' : 'Atualizar' }}</span></button>
      <button class="vbtn util" @click="toggleTheme"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg><span class="lbl">Tema</span></button>
      <div class="net" :class="{ off: !state.online }"><i aria-hidden="true"></i><span id="netTxt">{{ netTxt }}</span></div>
    </aside>

    <div class="main">
      <div class="bar">
        <label class="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
          <input ref="search" id="q" v-model="state.q" type="search" placeholder="Busque ou filtre: status:ativo lang:python stars:>=10…" aria-label="Buscar aplicações"><kbd>/</kbd></label>
        <button id="filterToggle" class="chip filter-toggle" :aria-expanded="showFilters" aria-controls="moreFilters" @click="showFilters = !showFilters"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>Filtros<span v-if="activeFilters" class="badge" :aria-label="`${activeFilters} em uso`">{{ activeFilters }}</span></button>
        <QueryChips />
        <div class="filters status-row" id="chips" role="group" aria-label="Status">
          <button class="chip" :aria-pressed="!state.status" @click="state.status = ''">Todos</button>
          <button v-for="s in statuses" :key="s" class="chip" :aria-pressed="state.status === s" :style="{ '--c': `var(--st-${s})` }" @click="state.status = state.status === s ? '' : s"><i></i>{{ STATUS[s] }} <span class="mono">{{ statusCounts[s] ?? 0 }}</span></button>
          <button class="chip" :aria-pressed="state.pending" @click="state.pending = !state.pending">Finalidade pendente</button>
        </div>
        <div class="filters more-filters" id="moreFilters" :class="{ open: showFilters }" role="group" aria-label="Filtros e ordem">
          <select v-model="state.lang" class="sel" aria-label="Linguagem"><option value="">Todas as linguagens</option><option v-for="l in options.languages" :key="l">{{ l }}</option></select>
          <select v-model="state.cat" class="sel" aria-label="Categoria"><option value="">Todas as categorias</option><option v-for="c in CATEGORY_NAMES" :key="c">{{ c }}</option><option value="uncategorized">Sem categoria</option></select>
          <select v-model="state.topic" class="sel" aria-label="Topic"><option value="">Todos os topics</option><option value="missing">Sem topics</option><option v-for="t in options.topics" :key="t">{{ t }}</option></select>
          <select v-model="state.ptype" class="sel" aria-label="Tipo de projeto"><option value="">Todos os tipos</option><option v-for="t in options.types" :key="t" :value="t">{{ projectTypes[t] || t }}</option></select>
          <select v-model="state.kind" class="sel" aria-label="Origem"><option value="">Originais, forks e arquivados</option><option value="own">Só originais</option><option value="fork">Só forks</option><option value="archived">Só arquivados</option></select>
          <select v-if="state.conn.scope === 'private'" v-model="state.vis" class="sel" aria-label="Visibilidade"><option value="">Públicos e privados</option><option value="public">Públicos</option><option value="private">Privados</option></select>
          <select v-model="state.sort" class="sel" aria-label="Ordenar"><option value="recent">Mais recentes</option><option value="health">Maior saúde</option><option value="risks">Mais riscos</option><option value="stars">Mais estrelas</option><option value="name">Nome A–Z</option></select>
          <button class="chip ghost" id="reset" @click="resetFilters">Limpar</button>
        </div>
        <div class="countline"><span id="count">{{ filtered.length }} de {{ state.repos.length }} repositórios</span>
          <span class="kpistrip" :class="{ open: showFilters }"><span><b>{{ totals.deep }}</b>analisados a fundo</span><span><b>{{ totals.risks }}</b>riscos</span><span v-if="totals.deep"><b>{{ totals.noCI }}</b>sem CI</span>
            <button class="chip" id="analyzeBtn" :disabled="state.analysis.running" @click="analyzeAll">{{ state.analysis.running ? `Analisando ${state.analysis.done}/${state.analysis.total}…` : 'Analisar stack e CI' }}</button></span>
          <details v-if="state.phase === 'ready'" ref="menu" class="menu"><summary class="chip" id="exportBtn">Exportar</summary>
            <div class="menu-list" role="menu" :aria-label="`Exportar ${filtered.length} repositórios do filtro atual`">
              <button role="menuitem" @click="exportAs('csv')">Planilha (CSV)</button><button role="menuitem" @click="exportAs('json')">Dados (JSON)</button>
              <button role="menuitem" @click="exportAs('md')">Relatório (Markdown)</button><button role="menuitem" @click="exportAs('topics')">Plano de topics</button>
              <small>{{ filtered.length }} repositórios do filtro atual<template v-if="state.conn.scope === 'private'">, incluindo privados</template></small>
            </div></details></div>
        <p v-if="state.notice" id="notice" class="note" role="status">{{ state.notice }}</p>
        <p v-if="state.analysis.message" class="note" role="status">{{ state.analysis.message }}</p>
      </div>
      <div class="stage">
        <div v-if="state.phase === 'welcome'" class="empty hero" id="welcome">
          <svg class="hero-mark" viewBox="0 0 132 80" aria-hidden="true"><path d="M18 52 52 20l30 34 32-28M52 20l-6 46M82 54l-36 12" /><circle cx="18" cy="52" r="5" class="s1" /><circle cx="52" cy="20" r="6" class="s2" /><circle cx="82" cy="54" r="5" class="s3" /><circle cx="114" cy="26" r="4" class="s4" /><circle cx="46" cy="66" r="3.5" class="s5" /></svg>
          <h3>Conheça tudo que você construiu.</h3>
          <p>Conecte sua conta do GitHub para ver seus repositórios com raio-X de saúde, riscos e stack.</p>
          <button class="btn pri" @click="state.connectOpen = true">Conectar ao GitHub</button>
        </div>
        <div v-else-if="state.loading && !state.repos.length" class="loading" role="status"><span class="spinner" aria-hidden="true"></span>Coletando seus repositórios…</div>
        <div v-else-if="!state.repos.length" class="empty" id="noRepos">
          <span class="empty-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 7h7l2 2h9v11H3zM9 14h6" /></svg></span>
          <h3>{{ state.conn.user }} não tem repositórios {{ state.conn.scope === 'private' ? '' : 'públicos ' }}no GitHub.</h3>
          <p>{{ state.conn.scope === 'private' ? 'Crie o primeiro no GitHub e toque em Atualizar.' : 'Se eles são privados, conecte com um token desse usuário. Se o nome saiu errado, tente outro.' }}</p>
          <button class="btn pri" @click="state.connectOpen = true">Trocar usuário ou token</button>
        </div>
        <template v-else>
          <ConstellationView v-show="state.view === 'const'" />
          <GridView v-if="state.view === 'grid'" />
          <DeckView v-if="state.view === 'deck'" />
          <HealthView v-if="state.view === 'health'" />
          <StackView v-if="state.view === 'stack'" />
        </template>
      </div>
    </div>
  </div>
  <Drawer />
  <Palette />
  <ConnectModal />
  <div v-if="state.tip" class="tip" :style="{ left: tipLeft(state.tip.x) + 'px', top: state.tip.y + 16 + 'px' }" role="tooltip">{{ state.tip.text }}</div>
  <div v-if="state.toast" class="toast" role="status"><span>{{ state.toast.msg }}</span><button v-if="state.toast.undo" @click="state.toast.undo(); state.toast = null">Desfazer</button></div>
</template>
