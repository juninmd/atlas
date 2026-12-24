import { healthBreakdown } from './analyze.ts'
import type { Repo, Severity } from './types.ts'

// Plano de ação: agrega cada tipo de risco no filtro atual pelo ganho real de saúde ao corrigi-lo.
export interface ActionItem {
  id: string
  label: string
  fix: string
  sev: Severity
  count: number
  gainTotal: number
  gainAvg: number
  top: Repo
  topGain: number
}

const LABELS: Record<string, string> = {
  stale: 'Repositório parado',
  'no-description': 'Sem descrição',
  'no-topics': 'Sem topics',
  'no-license': 'Sem licença',
  'many-issues': 'Muitas issues abertas',
  'no-ci': 'Sem workflow de CI',
  'no-lockfile': 'Sem lockfile',
  'docker-latest': 'Imagem Docker sem versão fixa',
  'bad-manifest': 'Manifesto inválido',
}
const SEV_WEIGHT: Record<Severity, number> = { alta: 4, media: 2.5, baixa: 1 }

export function actionPlan(repos: Repo[], now = Date.now()): ActionItem[] {
  const items = new Map<string, ActionItem>()
  for (const repo of repos) {
    const risks = repo.scan.risks
    if (!risks.length) continue
    const before = healthBreakdown(repo.scan.status, repo, risks, now).health
    const seen = new Set<string>()
    for (const risk of risks) {
      if (seen.has(risk.id)) continue
      seen.add(risk.id)
      const without = risks.filter(r => r.id !== risk.id)
      const gain = Math.max(0, healthBreakdown(repo.scan.status, repo, without, now).health - before)
      const cur = items.get(risk.id)
      if (!cur) {
        items.set(risk.id, {
          id: risk.id, label: LABELS[risk.id] ?? risk.text, fix: risk.fix, sev: risk.sev,
          count: 1, gainTotal: gain, gainAvg: gain, top: repo, topGain: gain,
        })
        continue
      }
      cur.count += 1
      cur.gainTotal += gain
      cur.gainAvg = cur.gainTotal / cur.count
      if (risk.sev === 'alta' || SEV_WEIGHT[risk.sev] > SEV_WEIGHT[cur.sev]) cur.sev = risk.sev
      if (gain > cur.topGain) { cur.top = repo; cur.topGain = gain }
    }
  }
  return [...items.values()].sort((a, b) =>
    b.gainTotal - a.gainTotal
    || b.count - a.count
    || SEV_WEIGHT[b.sev] - SEV_WEIGHT[a.sev]
    || a.label.localeCompare(b.label, 'pt-BR'))
}
