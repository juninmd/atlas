import MarkdownIt from 'markdown-it'
import type { Enriched, ReadmeDoc, RepoMeta } from './types.ts'
import { classify } from './classify.ts'
export { categories, projectTypes, classify } from './classify.ts'
export type { Category } from './classify.ts'
export type { Enriched, Enrichment } from './types.ts'
const parser = new MarkdownIt({ html: false })
export function readmeSummary(text: string): string {
  text = text.replace(/^```markdown\s*\n/i, '').replace(/\n```\s*$/, '')
  const tokens = parser.parse(text, {})
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]!
    if (token.type !== 'inline' || !['paragraph_open', 'heading_open'].includes(tokens[index - 1]?.type ?? '')) continue
    const content = (token.children || []).filter(t => ['text', 'code_inline'].includes(t.type)).map(t => t.content).join(' ').trim()
    if (content.length < 45 || /^https?:|^(?:git clone|npm |pnpm |yarn |cd |cargo |pip )|^<|standard software project|installation|install dependencies|configure|clone the repository/i.test(content)) continue
    if (tokens[index - 1]?.type === 'heading_open' && content.length < 45) continue
    return content.slice(0, 420)
  }
  return ''
}
export function enrich(repo: RepoMeta, documentation: ReadmeDoc = { status: 'unloaded', text: '' }): Enriched {
  return classify(repo, documentation, readmeSummary(documentation.text))
}
