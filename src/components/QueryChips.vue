<script setup lang="ts">
import { state, parsedQuery } from '../store.ts'
import { withoutToken } from '../core/query.ts'
</script>

<template>
  <div v-if="parsedQuery.filters.length" id="qchips" class="qchips" role="group" aria-label="Filtros interpretados da busca">
    <span class="qchips-lbl">Filtros da busca:</span>
    <button v-for="f in parsedQuery.filters" :key="f.raw" class="chip qchip" :aria-label="`Remover filtro ${f.raw}`" @click="state.q = withoutToken(state.q, f.raw)">
      {{ f.raw }} <span aria-hidden="true">×</span>
    </button>
  </div>
</template>
