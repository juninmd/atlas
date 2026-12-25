<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch, nextTick } from 'vue'
import { state, activeSet, openRepo, resetFilters, setTip } from '../store.ts'
import { createConstellation } from '../lib/constellation.ts'
import { STATUS, STATUS_ORDER, statusOf } from '../lib/format.ts'
const cv = ref<HTMLCanvasElement | null>(null); let c: ReturnType<typeof createConstellation> | undefined
onMounted(() => {
  c = createConstellation(cv.value!, {
    labels: true, getRepos: () => state.repos, isActive: i => activeSet.value.has(i), colorMode: () => state.colorBy,
    onPick: r => openRepo(r), onHover: (r, x, y) => setTip(r ? `${r.name} · ${r.language || '—'} · ${STATUS[statusOf(r)]}` : null, x, y),
  })
})
onBeforeUnmount(() => c?.destroy())
watch(() => state.repos, () => c?.refresh())
watch(activeSet, () => { if (state.view === 'const') c?.draw() })
watch(() => state.colorBy, () => { if (state.view === 'const') c?.draw() })
watch(() => state.theme, () => nextTick(() => c?.recolor()))
watch(() => state.view, v => { if (v === 'const') nextTick(() => c?.size()) })
</script>

<template>
  <div class="view cv-full" id="v-const">
    <div class="cv-top">
      <ul v-if="state.colorBy === 'status'" class="legend" aria-label="Legenda de status">
        <li v-for="s in STATUS_ORDER" :key="s" :style="{ '--c': `var(--st-${s})` }"><i aria-hidden="true"></i>{{ STATUS[s] }}</li>
      </ul>
      <button class="chip" @click="state.colorBy = state.colorBy === 'status' ? 'lang' : 'status'">Cor por: {{ state.colorBy === 'status' ? 'status' : 'linguagem' }}</button>
    </div>
    <canvas ref="cv" aria-label="Constelação interativa com um ponto por repositório" role="img"></canvas>
    <div v-if="!activeSet.size" class="cv-none" role="status">Nenhum repositório neste filtro. <button class="chip" @click="resetFilters">Limpar filtros</button></div>
    <p v-else class="hint">Clique em uma estrela para abrir o raio-X</p>
  </div>
</template>
