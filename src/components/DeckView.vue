<script setup lang="ts">
import { ref, watch, computed, onMounted, onBeforeUnmount } from 'vue'
import { state, filtered, openRepo, removeRepo, loadReadme, renderFor, projectTypes } from '../store.ts'
import { STATUS, statusOf, statusVar, healthOf, fmtDate } from '../lib/format.ts'
import type { ReadmeDoc } from '../core/types.ts'
const cursor = ref(0), swap = ref(0), readme = ref<ReadmeDoc>({ status: 'unloaded', text: '' }), loading = ref(false)
let req = 0
const repo = computed(() => filtered.value[cursor.value])
const html = computed(() => repo.value && readme.value.text ? renderFor(repo.value, readme.value.text) : '')
watch(filtered, () => { cursor.value = Math.min(cursor.value, Math.max(0, filtered.value.length - 1)) })
watch(repo, async r => {
  swap.value++
  if (!r) { readme.value = { status: 'missing', text: '' }; return }
  const id = ++req; readme.value = r.readme || { status: 'missing', text: '' }; loading.value = true
  const d = await loadReadme(r); if (id === req) { readme.value = d; loading.value = false }
}, { immediate: true })
const step = (n: number) => cursor.value = Math.max(0, Math.min(filtered.value.length - 1, cursor.value + n))
function key(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const t = e.target as HTMLElement | null
  if (t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable)) return
  if (state.selected || state.palette || state.connectOpen) return
  if (e.key === 'ArrowRight') { step(1); e.preventDefault() }
  else if (e.key === 'ArrowLeft') { step(-1); e.preventDefault() }
}
onMounted(() => addEventListener('keydown', key))
onBeforeUnmount(() => removeEventListener('keydown', key))
let sx = 0
</script>

<template>
  <div class="view" id="v-deck" tabindex="-1">
    <div v-if="!repo" class="empty">
      <span class="empty-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 5h14v14H5zM2 8v8M22 8v8" /></svg></span>
      <h3>Nenhum repositório no filtro.</h3><p>Mude a busca ou os filtros para folhear os repositórios aqui.</p></div>
    <div v-else class="deck">
      <div class="deck-bar">
        <button class="nb" aria-label="Anterior" :disabled="cursor <= 0" @click="step(-1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg></button>
        <button class="nb" aria-label="Próximo" :disabled="cursor >= filtered.length - 1" @click="step(1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></button>
        <span class="deck-count">{{ cursor + 1 }} / {{ filtered.length }}</span>
        <div class="prog" aria-hidden="true"><b :style="{ '--p': ((cursor + 1) / filtered.length * 100) + '%' }"></b></div>
        <button class="danger" title="Remover este repositório do catálogo" @click="removeRepo(repo)">Remover</button>
      </div>
      <article :key="swap" class="slide swap" tabindex="0" aria-live="polite" :style="{ '--c': statusVar(repo) }" @pointerdown="sx = $event.clientX" @pointerup="Math.abs($event.clientX - sx) > 60 && step($event.clientX < sx ? 1 : -1)">
        <div class="l">
          <div class="chips"><span class="pill">{{ STATUS[statusOf(repo)] }}</span><span class="tag t-cat">{{ repo.private ? 'privado' : 'público' }}</span><span v-if="repo.fork" class="tag t-warn">fork</span><span v-if="repo.projectType" class="tag t-new">{{ projectTypes[repo.projectType] || repo.projectType }}</span></div>
          <h3>{{ repo.name }}</h3>
          <p class="big">{{ repo.purpose }}</p>
          <p v-if="repo.categories.length" class="meta-line">{{ repo.categories.join(' · ') }}</p>
          <div v-if="repo.topics.length" class="chips"><span v-for="t in repo.topics" :key="t" class="tag t-cat">{{ t }}</span></div>
          <div class="facts">
            <div class="fact"><span>Saúde</span><b>{{ healthOf(repo) }}</b></div>
            <div class="fact"><span>Riscos</span><b>{{ repo.scan.riskCount }}</b></div>
            <div class="fact"><span>Estrelas</span><b>{{ repo.stars }}</b></div>
            <div class="fact"><span>Último push</span><b class="sm">{{ fmtDate(repo.pushed_at) }}</b></div>
          </div>
          <div class="actions slide-actions"><button class="btn pri" @click="openRepo(repo)">Abrir raio-X</button><a class="btn" :href="repo.url" target="_blank" rel="noopener noreferrer">GitHub ↗</a></div>
        </div>
        <div class="r readme-pane">
          <h4 class="sec-title">README</h4>
          <p v-if="loading || (readme.status === 'ok' && readme.text && !html)" class="muted">Carregando…</p>
          <div v-else-if="html" class="readme" v-html="html"></div>
          <p v-else class="muted">{{ readme.status === 'error' ? (readme.message || 'Não foi possível ler o README.') : 'Este repositório não tem README.' }}</p>
        </div>
      </article>
    </div>
  </div>
</template>
