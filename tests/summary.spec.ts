import { test, expect } from '@playwright/test'
import type { Page, Route } from '@playwright/test'

const iso = (days: number) => new Date(Date.now() - days * 86400000).toISOString()
const repo = (name: string, over: Record<string, unknown> = {}) => ({
  name, owner: { login: 'octo' }, description: `Projeto ${name} para testes`, html_url: `https://github.com/octo/${name}`,
  private: false, fork: false, archived: false, language: 'TypeScript', stargazers_count: 3, topics: ['demo'],
  pushed_at: iso(5), updated_at: iso(5), created_at: iso(400), default_branch: 'main', license: { spdx_id: 'MIT' },
  open_issues_count: 1, size: 10, ...over,
})
const REPOS = [
  repo('alpha'),
  repo('beta', { language: 'Python', license: null, topics: [], description: 'Projeto beta para testes' }),
]
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,accept,x-github-api-version,content-type', 'access-control-expose-headers': 'x-ratelimit-remaining,x-ratelimit-limit,x-ratelimit-reset' }

async function mockGithub(page: Page) {
  await page.route('https://api.github.com/**', async (route: Route) => {
    const req = route.request(), url = new URL(req.url())
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json', 'x-ratelimit-limit': '60', 'x-ratelimit-remaining': '59', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 3600) }, body: JSON.stringify(body) })
    if (url.pathname === '/users/octo/repos') return json(REPOS)
    return json({ message: 'Not Found' }, 404)
  })
}

async function connect(page: Page) {
  await page.goto('/')
  await page.fill('#cUser', 'octo')
  await page.getByRole('button', { name: 'Só públicos, sem token' }).click()
  await expect(page.locator('#count')).toContainText('de 2 repositórios')
  await page.click('[data-view=grid]')
  await page.fill('#q', 'beta')
  await page.locator('.repo-card').first().click()
  await expect(page.locator('#drawer')).toBeVisible()
}

test('copiar resumo coloca o Markdown do repositório na área de transferência', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await mockGithub(page)
  await connect(page)
  await page.click('#copySummary')
  await expect(page.locator('#copyStatus')).toContainText('Resumo em Markdown copiado.')
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toContain('# beta')
  expect(text).toContain('Projeto beta para testes')
  expect(text).toContain('**Saúde:** 49/100')
  expect(text).toContain('**Potencial:** 54/100')
  expect(text).toContain('## Riscos e melhorias (2)')
  expect(text).toContain('- [ ] **Média:** Sem licença declarada. — Inclua um arquivo LICENSE.')
  expect(text).toContain('- [ ] **Baixa:** Sem topics. — Adicione topics para facilitar a busca.')
})

test('falha da área de transferência mostra aviso sem fecha o painel', async ({ page }) => {
  await mockGithub(page)
  await connect(page)
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } })
  })
  await page.click('#copySummary')
  await expect(page.locator('#copyStatus')).toContainText('Não foi possível copiar')
  await expect(page.locator('#drawer')).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Visão geral' })).toHaveAttribute('aria-selected', 'true')
})
