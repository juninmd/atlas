<script setup lang="ts">
import { STATUS, statusOf, statusVar, healthOf, initial } from '../lib/format.ts'
import { hue } from '../lib/constellation.ts'
import type { Repo } from '../core/types.ts'
withDefaults(defineProps<{ repo: Repo; index?: number }>(), { index: 0 })
defineEmits<{ open: [repo: Repo] }>()
// Inclinação e brilho seguem o ponteiro, no máximo uma vez por quadro (pointermove dispara bem mais que 60x/s).
const canHover = matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)')
let frame = 0, el: HTMLElement | null = null, px = 0, py = 0
function apply(): void {
  frame = 0
  if (!el) return
  const b = el.getBoundingClientRect(), x = (px - b.left) / b.width, y = (py - b.top) / b.height
  el.style.setProperty('--ry', (x - .5) * 7 + 'deg'); el.style.setProperty('--rx', (.5 - y) * 7 + 'deg'); el.style.setProperty('--mx', x * 100 + '%'); el.style.setProperty('--my', y * 100 + '%')
}
function tilt(e: PointerEvent): void {
  if (!canHover.matches) return
  el = e.currentTarget as HTMLElement; px = e.clientX; py = e.clientY
  if (!frame) frame = requestAnimationFrame(apply)
}
function untilt(e: PointerEvent): void {
  if (frame) cancelAnimationFrame(frame)
  frame = 0; el = null
  const t = e.currentTarget as HTMLElement; t.style.setProperty('--rx', '0deg'); t.style.setProperty('--ry', '0deg')
}
</script>

<template>
  <button class="card repo-card" :style="{ '--h': hue(repo.language), '--d': (index % 24) * 28 + 'ms', '--c': statusVar(repo) }" @click="$emit('open', repo)" @pointermove="tilt" @pointerleave="untilt">
    <div class="c-top">
      <span class="mg">{{ initial(repo) }}</span>
      <span class="chips"><span v-if="repo.private" class="tag t-warn">privado</span><span class="pill">{{ STATUS[statusOf(repo)] }}</span></span>
    </div>
    <h3>{{ repo.name }}</h3>
    <p>{{ repo.purpose }}</p>
    <div class="c-foot">
      <span class="lang"><i aria-hidden="true"></i>{{ repo.language || 'Sem linguagem' }}</span>
      <span>{{ repo.scan.riskCount }} {{ repo.scan.riskCount === 1 ? 'risco' : 'riscos' }}</span>
      <span class="hbar"><span aria-hidden="true"><b :style="{ width: healthOf(repo) + '%' }"></b></span>{{ healthOf(repo) }}</span>
    </div>
  </button>
</template>
