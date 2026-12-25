<script setup lang="ts">
import { ref, watch, computed, nextTick } from 'vue'
import { state, loadReadme, renderFor, saveNote, removeRepo, toast, analyzeOne, CATEGORY_NAMES, projectTypes } from '../store.ts'
import type { ReadmeDoc, Repo } from '../core/types.ts'
import type { Tab } from '../store.ts'
import { STATUS, SEV, statusOf, statusVar, healthOf, fmtDate, initial } from '../lib/format.ts'
import { hue } from '../lib/constellation.ts'
import { healthBreakdown } from '../core/analyze.ts'
import { buildRepoSummary } from '../lib/repo-summary.ts'
const dlg = ref<HTMLDialogElement | null>(null), readme = ref<ReadmeDoc>({ status: 'unloaded', text: '' }), purpose = ref(''), cats = ref<string[]>([]), saving = ref(false), ring = ref(false), scanning = ref(false), copyMsg = ref('')
const TABS: [Tab, string][] = [['over', 'Visão geral'], ['tech', 'Raio-X'], ['risks', 'Riscos e melhorias'], ['readme', 'README'], ['ficha', 'Ficha']]
const r = computed(() => state.selected as Repo | null)
const C = 2 * Math.PI * 32
const html = computed(() => r.value && readme.value.text ? renderFor(r.value, readme.value.text) : '')
const topics = computed(() => r.value ? [...new Set([...(r.value.suggestedTopics || []), ...(r.value.topics || [])])] : [])
const sig = computed(() => r.value?.scan.signals ?? null)
const hb = computed(() => r.value ? healthBreakdown(r.value.scan.status, r.value, r.value.scan.risks) : null)
const fmtNum = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
const YN = (v: boolean | null): string => v === null ? 'não se aplica' : v ? 'sim' : 'não'
let req = 0
const readmeLoads = new WeakMap<Repo, Promise<ReadmeDoc>>()
function fetchReadme(repo: Repo): Promise<ReadmeDoc> {
  const pending = readmeLoads.get(repo)
  if (pending) return pending
  let load: Promise<ReadmeDoc>
  load = loadReadme(repo).finally(() => { if (readmeLoads.get(repo) === load) readmeLoads.delete(repo) })
  readmeLoads.set(repo, load)
  return load
}
async function readReadme(repo: Repo, id: number) {
  const rd = await fetchReadme(repo)
  if (id === req) readme.value = rd
}
watch(r, async (repo: Repo | null) => {
  if (!repo) { dlg.value?.open && dlg.value.close(); return }
  const id = ++req
  ring.value = false; purpose.value = repo.purpose; cats.value = [...repo.categories]; copyMsg.value = ''
  readme.value = repo.readme || { status: 'missing', text: '' }
  await nextTick(); if (!dlg.value!.open) dlg.value!.showModal()
  requestAnimationFrame(() => ring.value = true)
  // README sob demanda: só busca quando a aba precisa dele; descrição já existente não gasta cota.
  if (state.tab === 'readme' || repo.purposeSource === 'Pendente') await readReadme(repo, id)
})
watch(() => state.tab, tab => {
  if (tab === 'readme' && r.value) void readReadme(r.value, req)
})
// WAI-ARIA tabs: arrows/Home/End move selection and focus (roving tabindex).
function onTabKey(e: KeyboardEvent) {
  const keys = TABS.map(([k]) => k), i = keys.indexOf(state.tab)
  const next = e.key === 'ArrowRight' ? (i + 1) % keys.length : e.key === 'ArrowLeft' ? (i - 1 + keys.length) % keys.length : e.key === 'Home' ? 0 : e.key === 'End' ? keys.length - 1 : -1
  if (next < 0) return
  e.preventDefault(); state.tab = keys[next]!
  nextTick(() => document.getElementById(`dtab-${keys[next]}`)?.focus())
}
const close = () => { state.selected = null }
const onClick = (e: MouseEvent) => { if (e.target === dlg.value) close() }
const toggleCat = (c: string) => cats.value = cats.value.includes(c) ? cats.value.filter(x => x !== c) : [...cats.value, c]
async function save() { saving.value = true; try { await saveNote(r.value!, { purpose: purpose.value.trim(), categories: cats.value }); toast('Ficha salva neste navegador.') } finally { saving.value = false } }
function remove() { const repo = r.value!; close(); removeRepo(repo) }
async function scan() { scanning.value = true; try { await analyzeOne(r.value!) } finally { scanning.value = false } }
async function copySummary() {
  if (!r.value) return
  try {
    if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable')
    await navigator.clipboard.writeText(buildRepoSummary(r.value))
    copyMsg.value = 'Resumo em Markdown copiado.'
  } catch { copyMsg.value = 'Não foi possível copiar. Verifique a permissão da área de transferência.' }
}
</script>

<template>
  <dialog id="drawer" ref="dlg" aria-label="Raio-X do repositório" @close="close" @click="onClick">
    <template v-if="r">
      <div class="d-head">
        <span class="mg" :style="{ '--h': hue(r.language) }" aria-hidden="true">{{ initial(r) }}</span>
        <div class="d-title"><h3>{{ r.name }}</h3>
          <p class="meta-line">{{ r.language || 'Sem linguagem' }} · {{ r.fork ? 'fork' : 'original' }} · {{ r.private ? 'privado' : 'público' }}<template v-if="r.archived"> · arquivado</template> · push {{ fmtDate(r.pushed_at) }}</p></div>
        <button class="x" id="dx" aria-label="Fechar" @click="close"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
      </div>
      <div class="d-top" :style="{ '--c': statusVar(r) }">
        <div class="ring" role="img" :aria-label="`Saúde ${healthOf(r)} de 100`"><svg viewBox="0 0 76 76" aria-hidden="true"><circle class="bg" cx="38" cy="38" r="32" /><circle class="fg" cx="38" cy="38" r="32" :stroke-dasharray="C" :stroke-dashoffset="ring ? C * (1 - healthOf(r) / 100) : C" /></svg><b aria-hidden="true">{{ healthOf(r) }}</b></div>
        <div class="facts">
          <div class="fact"><span>Status</span><b class="sm st">{{ STATUS[statusOf(r)] }}</b></div>
          <div class="fact"><span>Riscos</span><b>{{ r.scan.riskCount }}</b></div>
          <div class="fact"><span>Estrelas</span><b>{{ r.stars }}</b></div>
          <div class="fact"><span>Issues</span><b>{{ r.open_issues }}</b></div>
        </div>
      </div>
      <div class="tabs" role="tablist" aria-label="Seções do repositório" @keydown="onTabKey"><button v-for="[k, l] in TABS" :key="k" :id="`dtab-${k}`" role="tab" aria-controls="dbody" :aria-selected="state.tab === k" :tabindex="state.tab === k ? 0 : -1" @click="state.tab = k">{{ l }}</button></div>
      <div :key="state.tab" class="d-body" role="tabpanel" id="dbody" :aria-labelledby="`dtab-${state.tab}`" tabindex="0">
        <template v-if="state.tab === 'over'">
          <p class="big">{{ r.purpose }}</p>
          <p class="meta-line">Fonte: {{ r.purposeSource }}<template v-if="r.projectType"> · {{ projectTypes[r.projectType] || r.projectType }}</template></p>
          <h4 class="sec-title">Categorias</h4><div class="chips"><span v-for="c in r.categories" :key="c" class="tag t-cat">{{ c }}</span><span v-if="!r.categories.length" class="note inline">Sem categoria. Use a aba Ficha.</span></div>
          <h4 class="sec-title">Topics</h4><div class="chips"><span v-for="t in topics" :key="t" class="tag t-new">{{ t }}</span><span v-if="!topics.length" class="note inline">Nenhum topic.</span></div>
          <div class="actions"><a class="btn" :href="r.url" target="_blank" rel="noopener noreferrer">Abrir no GitHub ↗</a><button id="copySummary" class="btn" @click="copySummary">Copiar resumo</button></div>
          <p v-if="copyMsg" id="copyStatus" class="note" role="status">{{ copyMsg }}</p>
        </template>
        <template v-else-if="state.tab === 'tech'">
          <div v-if="hb" class="score-box">
            <h4 class="sec-title">De onde vem a saúde</h4>
            <div class="score-head">
              <div><span>Atual</span><b>{{ r.scan.health }}</b></div>
              <div><span>Potencial</span><b class="pot">{{ r.scan.potential }}</b><small v-if="r.scan.potential > r.scan.health">+{{ r.scan.potential - r.scan.health }}</small></div>
            </div>
            <div class="score-track" role="img" :aria-label="`Saúde atual ${r.scan.health} e potencial ${r.scan.potential}`">
              <span class="now" :style="{ width: Math.min(100, r.scan.health) + '%' }"></span>
              <span class="gain" :style="{ left: Math.min(100, r.scan.health) + '%', width: Math.max(0, Math.min(100, r.scan.potential) - Math.min(100, r.scan.health)) + '%' }"></span>
            </div>
            <div class="score-parts">
              <div><span>Base {{ STATUS[r.scan.status] }}</span><b>+{{ hb.base }}</b></div>
              <div><span>Push nos últimos 30 dias</span><b>{{ hb.recent ? `+${hb.recent}` : '0' }}</b></div>
              <div><span>Riscos ({{ r.scan.riskCount }})</span><b>−{{ fmtNum(hb.penalty) }}</b></div>
            </div>
            <p class="small">{{ r.scan.potential > r.scan.health ? `Corrigindo todos os riscos, a saúde sobe para ${r.scan.potential} (+${r.scan.potential - r.scan.health}).` : 'Sem riscos pendentes: a saúde já está no teto do status.' }}</p>
          </div>
          <template v-if="sig">
            <div class="tbl"><div class="th"><span>Sinal</span><span>Situação</span><span>Detalhe</span></div>
              <div><span>CI (GitHub Actions)</span><span :class="{ bad: !sig.ci }">{{ YN(sig.ci) }}</span><span class="mono">{{ sig.ci ? 'workflow encontrado' : 'nenhum workflow' }}</span></div>
              <div><span>Lockfile</span><span :class="{ bad: sig.lockfile === false }">{{ YN(sig.lockfile) }}</span><span class="mono">{{ sig.ecosystems.join(', ') || '—' }}</span></div>
              <div v-for="(v, k) in r.scan.runtimes" :key="k"><span>Runtime {{ k }}</span><span class="mono">{{ Array.isArray(v) ? v.join(', ') : v }}</span><span></span></div></div>
            <h4 class="sec-title">Dependências ({{ r.scan.techs.length }})</h4>
            <div class="chips"><span v-for="t in r.scan.techs" :key="t.ecosystem + t.name" class="tag t-cat" :title="t.kind">{{ t.name }} <span class="mono">{{ t.range }}</span></span><span v-if="!r.scan.techs.length" class="note inline">Nenhum manifesto de dependências encontrado.</span></div>
          </template>
          <div v-else class="callout"><b>A stack deste repositório ainda não foi lida.</b>
            <span>A análise busca a árvore de arquivos, os manifestos (package.json, requirements.txt, Cargo.toml, go.mod, Dockerfile) e os workflows, com cerca de 6 consultas à API.</span>
            <button class="btn pri" :disabled="scanning" @click="scan">{{ scanning ? 'Analisando…' : 'Analisar este repositório' }}</button>
            <p v-if="state.analysis.message" role="status">{{ state.analysis.message }}</p></div>
        </template>
        <template v-else-if="state.tab === 'risks'">
          <ul v-if="r.scan.risks.length" class="risk"><li v-for="x in r.scan.risks" :key="x.id" :class="`sev-${x.sev}`"><span><b>{{ SEV[x.sev] }}:</b> {{ x.text }}</span><span class="fix">{{ x.fix }}</span></li></ul>
          <p v-else class="note">Nenhum risco encontrado{{ r.scan.deep ? '' : ' nos metadados. A análise da stack pode achar mais' }}.</p>
          <p v-if="!r.scan.deep" class="small">Riscos de CI, lockfile e imagem Docker aparecem depois da análise na aba Raio-X.</p>
        </template>
        <template v-else-if="state.tab === 'readme'">
          <div v-if="html" class="readme" v-html="html"></div>
          <p v-else class="note">{{ readme.status === 'error' ? (readme.message || 'Não foi possível ler o README.') : readme.status === 'unloaded' || (readme.status === 'ok' && readme.text) ? 'Carregando…' : 'Este repositório não tem README.' }}</p>
          <div class="chips" aria-label="Como o README é exibido"><span class="tag t-cat">sem HTML</span><span class="tag t-cat">links http/https</span><span class="tag t-cat">imagens como legenda</span></div>
        </template>
        <template v-else>
          <h4 class="sec-title">Finalidade</h4><textarea id="fPurpose" v-model="purpose" aria-label="Finalidade" maxlength="1200"></textarea>
          <h4 class="sec-title">Categorias</h4><div class="chips" id="fCats"><button v-for="c in CATEGORY_NAMES" :key="c" class="chip" :aria-pressed="cats.includes(c)" @click="toggleCat(c)">{{ c }}</button></div>
          <div class="actions"><button id="saveN" class="btn pri" :disabled="saving || !purpose.trim()" @click="save">{{ saving ? 'Salvando…' : 'Salvar ficha' }}</button><button id="delBtn" class="danger" @click="remove">Remover do catálogo</button></div>
          <p class="small">Fichas ficam só neste navegador e não alteram a descrição no GitHub.</p>
        </template>
      </div>
    </template>
  </dialog>
</template>

<style scoped>
.score-box{display:grid;gap:var(--sp-3);padding:var(--sp-4);border:1px solid var(--line);border-radius:var(--r-lg);background:var(--surf2)}
.score-head{display:flex;gap:var(--sp-6);align-items:flex-end}
.score-head div{display:flex;align-items:baseline;gap:8px}
.score-head span{font-size:var(--fs-xs);color:var(--mut)}
.score-head b{font-family:var(--f-display);font-size:var(--fs-2xl);font-variant-numeric:tabular-nums}
.score-head b.pot{color:var(--st-ativo)}
.score-head small{font-family:var(--f-mono);font-size:var(--fs-xs);color:var(--st-ativo)}
.score-track{position:relative;height:10px;border-radius:var(--r-full);background:var(--surf3);overflow:hidden}
.score-track span{position:absolute;top:0;bottom:0;border-radius:var(--r-full)}
.score-track .now{left:0;background:var(--accent)}
.score-track .gain{background:repeating-linear-gradient(135deg,var(--st-ativo) 0 4px,transparent 4px 8px);opacity:.7}
.score-parts{display:grid;grid-template-columns:repeat(3,1fr);gap:1px;background:var(--line);border:1px solid var(--line);border-radius:var(--r-md);overflow:hidden}
.score-parts div{display:grid;gap:2px;padding:8px var(--sp-3);background:var(--surf)}
.score-parts span{font-size:var(--fs-xs);color:var(--mut)}
.score-parts b{font-family:var(--f-mono);font-size:var(--fs-sm);font-variant-numeric:tabular-nums}
@media (max-width:560px){.score-parts{grid-template-columns:1fr}}
</style>
