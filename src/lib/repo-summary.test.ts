import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Repo } from '../core/types.ts'
import { buildRepoSummary } from './repo-summary.ts'

const base = (over: Partial<Repo> = {}): Repo => ({
  name: 'alpha', owner: 'octo', description: 'Projeto alpha', url: 'https://github.com/octo/alpha',
  private: false, fork: false, archived: false, language: 'TypeScript', stars: 3, topics: ['cli', 'demo'],
  pushed_at: '2026-12-19T12:00:00.000Z', updated_at: null, created_at: null, branch: 'main',
  license: 'MIT', open_issues: 1, size: 10, purpose: 'Ferramenta de linha de comando', purposeSource: 'Descrição do GitHub',
  categories: ['Ferramentas'], suggestedTopics: [], projectType: 'cli', readme: { status: 'missing', text: '' }, _i: 0,
  scan: {
    status: 'ativo', health: 76, potential: 80,
    risks: [{ id: 'no-topics', sev: 'baixa', text: 'Sem topics.', fix: 'Adicione topics para facilitar a busca.' }],
    riskCount: 1, deep: false, signals: null, techs: [], runtimes: {},
  },
  ...over,
})

test('resumo inclui metadados, saúde, potencial e riscos em checklist', () => {
  const md = buildRepoSummary(base())
  assert.match(md, /^# alpha\n\nFerramenta de linha de comando\n/)
  assert.match(md, /\*\*Status:\*\* Ativo · \*\*Saúde:\*\* 76\/100 · \*\*Potencial:\*\* 80\/100/)
  assert.match(md, /\*\*Linguagem:\*\* TypeScript · \*\*Estrelas:\*\* 3 · \*\*Issues:\*\* 1/)
  assert.match(md, /\*\*Topics:\*\* cli, demo/)
  assert.match(md, /## Riscos e melhorias \(1\)/)
  assert.match(md, /- \[ \] \*\*Baixa:\*\* Sem topics\. — Adicione topics para facilitar a busca\./)
  assert.ok(md.endsWith('\n'))
})

test('sem riscos, sem stack e sem topics omite seções vazias e não inventa ganho', () => {
  const md = buildRepoSummary(base({
    language: null, topics: [], categories: [], pushed_at: null,
    scan: { status: 'abandonado', health: 24, potential: 24, risks: [], riskCount: 0, deep: false, signals: null, techs: [], runtimes: {} },
  }))
  assert.doesNotMatch(md, /Potencial/)
  assert.doesNotMatch(md, /Linguagem|Último push|Topics|Categorias|## Stack/)
  assert.match(md, /Nenhum risco pendente\./)
})

test('inclui stack analisada e normaliza quebras de linha para manter o checklist legível', () => {
  const md = buildRepoSummary(base({
    purpose: 'Linha 1\nLinha 2',
    scan: {
      status: 'ativo', health: 60, potential: 76, riskCount: 1, deep: true, signals: null, runtimes: {},
      risks: [{ id: 'x', sev: 'media', text: 'Texto\nquebrado', fix: 'Corrija\nassim' }],
      techs: [{ name: 'vue', range: '^3.5.0', ecosystem: 'npm', kind: 'prod' }, { name: 'vite', range: '^8.0.0', ecosystem: 'npm', kind: 'dev' }],
    },
  }))
  assert.match(md, /^# alpha\n\nLinha 1 Linha 2\n/)
  assert.match(md, /## Stack \(2\)/)
  assert.match(md, /- vue `\^3\.5\.0`/)
  assert.match(md, /- \[ \] \*\*Média:\*\* Texto quebrado — Corrija assim\n/)
})
