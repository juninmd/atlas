<script setup lang="ts">
import { ref, computed } from 'vue'
import { state, openRepo, analyzeAll, totals } from '../store.ts'
import { STATUS, statusOf } from '../lib/format.ts'
import type { Repo, Tech } from '../core/types.ts'
const term = ref('')
const pool = computed(() => state.repos.filter(r => !state.removed.has(r.name)))
const chips = computed(() => { const c: Record<string, number> = {}; pool.value.forEach(r => r.scan.techs.forEach(t => { const k = t.name.toLowerCase(); c[k] = (c[k] ?? 0) + 1 })); return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 14).map(x => x[0]) })
const matches = computed(() => {
  const q = term.value.trim().toLowerCase(); if (!q) return []
  return pool.value.map(r => {
    const t = r.scan.techs.find(t => t.name.toLowerCase().includes(q))
    return t || [r.name, r.purpose, r.language, ...(r.topics || [])].join(' ').toLowerCase().includes(q) ? { r, t } : null
  }).filter((m): m is { r: Repo; t: Tech | undefined } => m !== null)
})
const topRisk = computed(() => [...pool.value].sort((a, b) => b.scan.riskCount - a.scan.riskCount).slice(0, 6))
interface Section { title: string; groups: [string, string[]][] }
// Só aparecem grupos que revelam divergência: o maior grupo mostra a contagem; os demais listam os repositórios.
const sections = computed<Section[]>(() => {
  const r = state.report
  if (!r) return []
  const out: Section[] = [{ title: 'Node (engines / .nvmrc)', groups: [...r.node] }, { title: 'Gerenciador de pacotes', groups: [...r.packageManager] }, { title: 'Imagens base do Docker', groups: [...r.docker] }]
  for (const [file, refs] of r.reusable) out.push({ title: `Workflow ${file}`, groups: [...refs] })
  return out.filter(s => s.groups.length > 1)
})
const noLock = computed(() => state.report?.noLockfile ?? [])
const noCI = computed(() => pool.value.filter(r => r.scan.deep && r.scan.risks.some(x => x.id === 'no-ci')).slice(0, 6))
</script>

<template>
  <div class="view" id="v-stack">
    <div v-if="!totals.deep" class="callout"><b>Descubra quem usa cada tecnologia.</b>
      <span>A busca usa os manifestos dos repositórios (package.json, requirements.txt, Cargo.toml, go.mod, Dockerfile). Rode a análise para preencher: com token são cerca de 6 consultas por repositório.</span>
      <button class="btn pri" :disabled="state.analysis.running" @click="analyzeAll">{{ state.analysis.running ? `Analisando ${state.analysis.done}/${state.analysis.total}…` : 'Analisar stack e CI' }}</button></div>
    <div class="who">
      <label class="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg><input id="who" v-model="term" aria-label="Tecnologia ou dependência" placeholder="vue, electron, express…"></label>
      <div v-if="chips.length" class="filters" role="group" aria-label="Tecnologias mais usadas"><button v-for="c in chips" :key="c" class="chip" :aria-pressed="term.trim().toLowerCase() === c" @click="term = c">{{ c }}</button></div>
    </div>
    <p id="whoN" class="who-count" role="status">{{ term.trim() ? `${matches.length} ${matches.length === 1 ? 'repositório usa ou menciona' : 'repositórios usam ou mencionam'} "${term.trim()}"` : 'Digite uma tecnologia para ver quem a usa.' }}</p>
    <div class="res" id="whoRes">
      <button v-for="m in matches.slice(0, 40)" :key="m.r.name" class="row" @click="openRepo(m.r, 'tech')">
        <span>{{ m.r.name }} <small>{{ m.t ? `${m.t.name} ${m.t.range} · ${m.t.kind}` : (m.r.purpose || '').slice(0, 70) }}</small></span>
        <small>{{ m.r.language || '—' }}</small>
        <span class="pill" :style="{ '--c': `var(--st-${statusOf(m.r)})` }">{{ STATUS[statusOf(m.r)] }}</span>
      </button>
    </div>
    <div class="rep">
      <div class="panel"><h4>Mais riscos</h4><ol><li v-for="r in topRisk" :key="r.name"><button @click="openRepo(r, 'risks')"><span>{{ r.name }}</span><small>{{ r.scan.riskCount }} {{ r.scan.riskCount === 1 ? 'risco' : 'riscos' }}</small></button></li></ol></div>
      <div class="panel"><h4>Sem CI (análise a fundo)</h4><ol><li v-for="r in noCI" :key="r.name"><button @click="openRepo(r, 'risks')"><span>{{ r.name }}</span><small>{{ r.language || '—' }}</small></button></li><li v-if="!noCI.length" class="small">{{ totals.deep ? 'Nenhum.' : 'Rode a análise.' }}</li></ol></div>
    </div>
    <div v-if="sections.length || noLock.length" class="div-grid" id="divergences">
      <div v-for="s in sections" :key="s.title" class="panel"><h4>Divergência: {{ s.title }}</h4>
        <ul><li v-for="([key, names], i) in s.groups" :key="key"><b>{{ key }}: {{ names.length }}</b><span v-if="i">{{ names.join(', ') }}</span></li></ul></div>
      <div v-if="noLock.length" class="panel"><h4>Sem lockfile ({{ noLock.length }})</h4><ul><li><span>{{ noLock.join(', ') }}</span></li></ul></div>
    </div>
  </div>
</template>
