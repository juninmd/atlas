<script setup lang="ts">
import { computed } from 'vue'
import { state, filtered, activeSet, openRepo, setTip } from '../store.ts'
import { STATUS, STATUS_ORDER, statusOf, statusVar, healthOf } from '../lib/format.ts'
import { hue } from '../lib/constellation.ts'
import { actionPlan } from '../core/action-plan.ts'
const groups = computed(() => STATUS_ORDER.map(s => {
  const L = state.repos.filter(r => !state.removed.has(r.name) && statusOf(r) === s).sort((a, b) => healthOf(b) - healthOf(a))
  const avg = L.length ? Math.round(L.reduce((a, r) => a + healthOf(r), 0) / L.length) : null
  const avgPot = L.length ? Math.round(L.reduce((a, r) => a + r.scan.potential, 0) / L.length) : null
  return { s, L, avg, avgPot }
}).filter(g => g.L.length))
const langs = computed(() => { const c: Record<string, number> = {}; filtered.value.forEach(r => { const l = r.language || '—'; c[l] = (c[l] ?? 0) + 1 }); const e = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 8); return e.map(([l, n]) => ({ l, n, w: n / (e[0]?.[1] ?? 1) * 100 })) })
const risks = computed(() => { const r = STATUS_ORDER.map(s => { const L = filtered.value.filter(x => statusOf(x) === s); return { s, v: L.length ? L.reduce((a, x) => a + x.scan.riskCount, 0) / L.length : 0 } }); const m = Math.max(1, ...r.map(x => x.v)); return r.map(x => ({ ...x, w: x.v / m * 100 })) })
const hope = computed(() => STATUS_ORDER.map(s => {
  const L = filtered.value.filter(x => statusOf(x) === s)
  const cur = L.length ? Math.round(L.reduce((a, x) => a + healthOf(x), 0) / L.length) : 0
  const pot = L.length ? Math.round(L.reduce((a, x) => a + x.scan.potential, 0) / L.length) : 0
  return { s, n: L.length, cur, pot }
}).filter(x => x.n))
const plan = computed(() => actionPlan(filtered.value))
</script>

<template>
  <div class="view" id="v-health">
    <div id="mosaic">
      <section v-for="g in groups" :key="g.s" class="mosaic-sec" :style="{ '--c': `var(--st-${g.s})` }">
        <header><b>{{ STATUS[g.s] }}</b><span>{{ g.L.length }} {{ g.L.length === 1 ? 'repositório' : 'repositórios' }} · saúde média {{ g.avg }} · potencial {{ g.avgPot }}</span></header>
        <div class="cells">
          <button v-for="(r, i) in g.L" :key="r.name" class="cell" :class="{ off: !activeSet.has(r._i), lockc: r.private }" :aria-label="`${r.name}, saúde ${healthOf(r)}, potencial ${r.scan.potential}`"
            :style="{ '--c': statusVar(r), '--o': (healthOf(r) / 100).toFixed(2), '--d': Math.min(900, i * 2) }"
            @click="openRepo(r)" @pointerenter="setTip(`${r.name} · saúde ${healthOf(r)} · potencial ${r.scan.potential}`, $event.clientX, $event.clientY)" @pointerleave="setTip(null)"></button>
        </div>
      </section>
    </div>
    <div v-if="plan.length" class="panel action-plan" id="action-plan">
      <h4>O que corrigir primeiro</h4>
      <ol class="action-list">
        <li v-for="x in plan" :key="x.id">
          <button class="action-row" :aria-label="`${x.label}: ${x.count} ${x.count === 1 ? 'repositório' : 'repositórios'}, ganho de ${x.gainTotal} pontos; abrir ${x.top.name}`" @click="openRepo(x.top, 'risks')">
            <span class="action-main"><b>{{ x.label }}</b><small>{{ x.fix }}</small></span>
            <span class="action-meta">{{ x.count }} {{ x.count === 1 ? 'repositório' : 'repositórios' }}</span>
            <span class="action-gain">+{{ x.gainTotal }} pts</span>
          </button>
        </li>
      </ol>
      <p class="small">Ganho somado de saúde no filtro atual ao corrigir cada tipo de risco. Clique para abrir um repositório afetado.</p>
    </div>
    <div v-if="hope.length" class="panel hope">
      <h4>Potencial de saúde por status</h4>
      <div class="hope-bars">
        <div v-for="x in hope" :key="x.s" :style="{ '--c': `var(--st-${x.s})` }">
          <span>{{ STATUS[x.s] }}</span>
          <span class="hope-track" role="img" :aria-label="`${STATUS[x.s]}: saúde média ${x.cur}, potencial ${x.pot}`">
            <em class="cur" :style="{ width: x.cur + '%' }"></em>
            <em class="gain" :style="{ left: x.cur + '%', width: Math.max(0, x.pot - x.cur) + '%' }"></em>
          </span>
          <span class="hope-vals">{{ x.cur }} <small>→ {{ x.pot }}</small></span>
        </div>
      </div>
      <p class="small">O potencial é a saúde média se todos os riscos listados fossem corrigidos.</p>
    </div>
    <div class="charts">
      <div class="panel"><h4>Linguagens no filtro atual</h4>
        <div v-if="langs.length" class="bars"><div v-for="x in langs" :key="x.l"><span>{{ x.l }}</span><em :style="{ width: x.w + '%', '--c': `hsl(${hue(x.l)} 75% var(--sl))` }"></em><span>{{ x.n }}</span></div></div>
        <p v-else class="small">Nenhum repositório no filtro atual.</p></div>
      <div class="panel"><h4>Riscos médios por status</h4>
        <div class="bars"><div v-for="x in risks" :key="x.s"><span>{{ STATUS[x.s] }}</span><em :style="{ width: x.w + '%', '--c': `var(--st-${x.s})` }"></em><span>{{ x.v.toFixed(1) }}</span></div></div></div>
    </div>
  </div>
</template>

<style scoped>
.action-plan{margin-top:var(--sp-4)}
.action-list{display:grid;gap:8px;list-style:none;margin:0;padding:0}
.action-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:12px;align-items:center;width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:var(--r-md);background:var(--surf2);text-align:left;transition:border-color var(--t-fast),background var(--t-fast)}
.action-row:hover{border-color:var(--line2);background:var(--surf3)}
.action-main{display:grid;gap:2px;min-width:0}
.action-main b{font-size:var(--fs-sm);font-weight:600}
.action-main small{font-size:var(--fs-xs);color:var(--mut);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.action-meta{font-size:var(--fs-xs);color:var(--mut);white-space:nowrap}
.action-gain{font-family:var(--f-mono);font-size:var(--fs-sm);font-weight:600;color:var(--st-ativo);white-space:nowrap;font-variant-numeric:tabular-nums}
.action-plan .small{margin:var(--sp-3) 0 0;color:var(--mut);font-size:var(--fs-xs)}
@media (max-width:560px){.action-row{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"main gain" "meta meta"}.action-main{grid-area:main}.action-gain{grid-area:gain}.action-meta{grid-area:meta}}
.hope{margin-top:var(--sp-4)}
.hope-bars{display:grid;gap:10px;font-size:var(--fs-xs)}
.hope-bars > div{display:grid;grid-template-columns:104px 1fr 84px;gap:10px;align-items:center}
.hope-bars span:first-child{color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hope-track{position:relative;display:block;height:8px;border-radius:var(--r-full);background:var(--surf3);overflow:hidden}
.hope-track em{position:absolute;top:0;bottom:0;display:block}
.hope-track .cur{left:0;border-radius:var(--r-full);background:var(--c)}
.hope-track .gain{background:repeating-linear-gradient(135deg,var(--c) 0 4px,transparent 4px 8px);opacity:.55}
.hope-vals{font-family:var(--f-mono);text-align:right;font-variant-numeric:tabular-nums}
.hope-vals small{color:var(--mut)}
.hope .small{margin:var(--sp-3) 0 0;color:var(--mut);font-size:var(--fs-xs)}
</style>
