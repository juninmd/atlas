// Classificacao sem ler o README: categorias, tipos de projeto e enriquecimento a partir de um resumo ja extraido.
// Nao importa markdown-it, para o app abrir sem o parser (ele so carrega quando um README chega).
import type { Enriched, ReadmeDoc, RepoMeta } from './types.ts'
export interface Category { name: string; topic: string; pattern: RegExp }
export const categories: Category[] = [
  { name: 'APIs e serviços', topic: 'backend', pattern: /\b(api|apis|backend|fastapi|express|nestjs)\b/i },
  { name: 'Documentação e estudos', topic: 'documentation', pattern: /\b(documentation|docs|tutorial|estudos|documentação)\b/i },
  { name: 'Design e recursos', topic: 'design-assets', pattern: /\b(brand|branding|logo|logos|design assets)\b/i },
  { name: 'Inteligência artificial', topic: 'artificial-intelligence', pattern: /\b(ai|llm|gpt|agent|agents|chatbot|ollama|vtuber)\b|intelig[eê]ncia artificial/i },
  { name: 'Automação e bots', topic: 'automation', pattern: /\b(bot|bots|scraper|automation|automação|monitor|scheduler)\b/i },
  { name: 'Ferramentas de desenvolvimento', topic: 'developer-tools', pattern: /\b(cli|sdk|compiler|developer|devtools|linter|generator)\b/i },
  { name: 'Jogos e mods', topic: 'gaming', pattern: /\b(game|games|gaming|minecraft|goldsrc|amxx|zombie|mod|mods)\b/i },
  { name: 'Infraestrutura', topic: 'infrastructure', pattern: /\b(kubernetes|docker|helm|terraform|devops|infrastructure|gitops)\b/i },
  { name: 'Aplicações web', topic: 'web-application', pattern: /\b(nextjs|vitepress|react|website|webapp|web application|dashboard)\b/i },
  { name: 'Desktop', topic: 'desktop-application', pattern: /\b(electron|tauri|desktop|widget)\b/i },
  { name: 'Mobile', topic: 'mobile-application', pattern: /\b(android|ios|flutter|react-native|expo)\b/i },
]
export const projectTypes: Record<string, string> = { application: 'Aplicação', library: 'Biblioteca', example: 'Exemplo de estudo', prototype: 'Protótipo', documentation: 'Documentação', assets: 'Recursos de design', placeholder: 'Implementação não confirmada' }
/** Igual a enrich() de catalog.ts, mas recebe o resumo do README pronto (vazio quando ainda nao foi lido). */
export function classify(repo: RepoMeta, documentation: ReadmeDoc = { status: 'unloaded', text: '' }, summary = ''): Enriched {
  const evidence = `${repo.name.replace(/[-_]/g, ' ')} ${repo.description || summary || ''} ${(repo.topics || []).join(' ')}`
  const matches = categories.filter(c => (repo.topics || []).includes(c.topic) || c.pattern.test(evidence))
  const language = (repo.language || '').toLowerCase().replace('c#', 'csharp').replace('c++', 'cpp').replace(/[^a-z0-9-]/g, '-')
  return { ...repo, categories: matches.map(c => c.name), purpose: repo.description || summary?.slice(0, 420) || 'Finalidade ainda não documentada. Consulte o README e complete a descrição no GitHub.',
    purposeSource: repo.description ? 'Descrição do GitHub' : summary ? 'Trecho do README' : 'Pendente',
    suggestedTopics: [...new Set([...matches.map(c => c.topic), ...(language ? [language] : [])])], readme: documentation }
}
