// Resumo de um repositório em Markdown, para colar em issues, PRs ou notas.
import type { Repo } from '../core/types.ts'
import { SEV, STATUS, fmtDate, healthOf } from './format.ts'

const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim()

/** Monta um resumo autocontido com saúde, metadados, stack analisada e riscos em checklist. */
export function buildRepoSummary(r: Repo): string {
  const lines: string[] = [`# ${oneLine(r.name)}`, '']
  const purpose = oneLine(r.purpose || r.description || '')
  if (purpose) lines.push(purpose, '')

  const meta = [`**Status:** ${STATUS[r.scan.status]}`, `**Saúde:** ${healthOf(r)}/100`]
  if (r.scan.potential > healthOf(r)) meta.push(`**Potencial:** ${r.scan.potential}/100`)
  lines.push(meta.join(' · '))

  const facts: string[] = []
  if (r.language) facts.push(`**Linguagem:** ${oneLine(r.language)}`)
  facts.push(`**Estrelas:** ${r.stars}`, `**Issues:** ${r.open_issues}`)
  if (r.pushed_at) facts.push(`**Último push:** ${fmtDate(r.pushed_at)}`)
  lines.push(facts.join(' · '), `**Link:** ${r.url}`)
  if (r.categories.length) lines.push(`**Categorias:** ${r.categories.map(oneLine).join(' · ')}`)
  if (r.topics.length) lines.push(`**Topics:** ${r.topics.map(oneLine).join(', ')}`)

  if (r.scan.techs.length) {
    lines.push('', `## Stack (${r.scan.techs.length})`, '', r.scan.techs.map(t => `- ${oneLine(t.name)} \`${oneLine(t.range)}\``).join('\n'))
  }

  if (r.scan.risks.length) {
    lines.push('', `## Riscos e melhorias (${r.scan.risks.length})`, '')
    for (const x of r.scan.risks) lines.push(`- [ ] **${SEV[x.sev]}:** ${oneLine(x.text)} — ${oneLine(x.fix)}`)
  } else {
    lines.push('', '## Riscos e melhorias', '', 'Nenhum risco pendente.')
  }

  return lines.join('\n') + '\n'
}
