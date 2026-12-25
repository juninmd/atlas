import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

const iso = (days: number) => new Date(Date.now() - days * 86400000).toISOString()
const repo = (name: string, over: Record<string, unknown> = {}) => ({
  name, owner: { login: 'octo' }, description: `Projeto ${name}`, html_url: `https://github.com/octo/${name}`,
  private: false, fork: false, archived: false, language: 'TypeScript', stargazers_count: 10, topics: ['demo'],
  pushed_at: iso(5), updated_at: iso(5), created_at: iso(400), default_branch: 'main', license: { spdx_id: 'MIT' },
  open_issues_count: 1, size: 10, ...over,
})
const REPOS = [
  repo('alpha', { stargazers_count: 120, topics: ['cli'] }),
  repo('beta', { language: 'Python', license: null, description: '', topics: [], pushed_at: iso(500), stargazers_count: 4 }),
  repo('gamma', { language: 'Go', archived: true, stargazers_count: 12 }),
  repo('delta', { language: 'Python', stargazers_count: 20 }),
]
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,accept,x-github-api-version,content-type', 'access-control-expose-headers': 'x-ratelimit-remaining,x-ratelimit-limit,x-ratelimit-reset' }

async function mockGithub(page: Page) {
  await page.route('https://api.github.com/**', route => {
    const req = route.request(), url = new URL(req.url())
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const json = (body: unknown) => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json', 'x-ratelimit-limit': '60', 'x-ratelimit-remaining': '59', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 3600) }, body: JSON.stringify(body) })
    if (url.pathname === '/users/octo/repos') return json(REPOS)
    return json({ message: 'Not Found' })
  })
}

async function connect(page: Page) {
  await page.goto('/')
  await page.fill('#cUser', 'octo')
  await page.getByRole('button', { name: 'Só públicos, sem token' }).click()
  await expect(page.locator('#count')).toContainText('de 4 repositórios')
  await page.click('[data-view=grid]')
}

test('busca com operadores filtra, mostra chips clicáveis e preserva o texto livre', async ({ page }) => {
  await mockGithub(page)
  await connect(page)
  await page.fill('#q', 'status:abandonado lang:python')
  await expect(page.locator('#count')).toContainText('1 de 4 repositórios')
  await expect(page.locator('.repo-card')).toHaveCount(1)
  await expect(page.locator('.repo-card')).toContainText('beta')
  await expect(page.locator('#qchips')).toContainText('status:abandonado')
  await expect(page.locator('#qchips')).toContainText('lang:python')

  await page.getByRole('button', { name: 'Remover filtro lang:python' }).click()
  await expect(page.locator('#q')).toHaveValue('status:abandonado')
  await expect(page.locator('#count')).toContainText('2 de 4 repositórios')
  await expect(page.locator('#qchips')).not.toContainText('lang:python')

  await page.fill('#q', 'stars:>=10 is:public delta')
  await expect(page.locator('#count')).toContainText('1 de 4 repositórios')
  await expect(page.locator('.repo-card')).toContainText('delta')

  await page.fill('#q', 'status:inexistente')
  await expect(page.locator('#count')).toContainText('0 de 4 repositórios')
  await expect(page.locator('#qchips')).toHaveCount(0)
})

test('busca com operadores combina com os filtros da barra e sobrevive à ordenação', async ({ page }) => {
  await mockGithub(page)
  await connect(page)
  await page.selectOption('select[aria-label="Linguagem"]', 'Python')
  await page.fill('#q', 'stars:>10')
  await expect(page.locator('#count')).toContainText('1 de 4 repositórios')
  await expect(page.locator('.repo-card')).toContainText('delta')
  await page.click('#reset')
  await expect(page.locator('#count')).toContainText('4 de 4 repositórios')
  await expect(page.locator('#qchips')).toHaveCount(0)
})
