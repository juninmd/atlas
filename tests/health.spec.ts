import { test, expect } from '@playwright/test'
import type { Page, Route } from '@playwright/test'

const iso = (days: number) => new Date(Date.now() - days * 86400000).toISOString()
const repo = (name: string, over: Record<string, unknown> = {}) => ({ name, owner: { login: 'octo' }, description: `Projeto ${name} para testes`, html_url: `https://github.com/octo/${name}`, private: false, fork: false, archived: false,
  language: 'TypeScript', stargazers_count: 3, topics: ['demo'], pushed_at: iso(5), updated_at: iso(5), created_at: iso(400), default_branch: 'main', license: { spdx_id: 'MIT' }, open_issues_count: 1, size: 10, ...over })
const REPOS = [
  repo('nebula-api', { open_issues_count: 24 }),
  repo('orbit-lab', { language: 'Python', license: null, topics: [], open_issues_count: 32, pushed_at: iso(200) }),
  repo('legacy-dash', { language: 'JavaScript', archived: true, pushed_at: iso(700) }),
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

async function connectPublic(page: Page) {
  await page.goto('/')
  await page.fill('#cUser', 'octo')
  await page.getByRole('button', { name: 'Só públicos, sem token' }).click()
  await expect(page.locator('#count')).toContainText('de 3 repositórios')
}

test('visão Saúde mostra saúde atual e potencial por status', async ({ page }) => {
  await mockGithub(page)
  await connectPublic(page)
  await page.click('[data-view=health]')
  const panel = page.locator('.hope')
  await expect(panel.getByRole('heading', { name: 'Potencial de saúde por status' })).toBeVisible()
  // Ativo: saúde 76 (80 - 3,75), potencial 80. Manutenção: saúde 49, potencial 58. Abandonado: 24/24.
  await expect(panel.getByRole('img', { name: 'Ativo: saúde média 76, potencial 80' })).toBeVisible()
  await expect(panel.getByRole('img', { name: 'Manutenção: saúde média 49, potencial 58' })).toBeVisible()
  await expect(panel.getByRole('img', { name: 'Abandonado: saúde média 24, potencial 24' })).toBeVisible()
  await expect(page.locator('#mosaic header').first()).toContainText('potencial 80')
  await expect(page.locator('#mosaic .cell').first()).toHaveAttribute('aria-label', 'nebula-api, saúde 76, potencial 80')
})

test('raio-X decompõe a nota em base, bônus e riscos e mostra o potencial', async ({ page }) => {
  await mockGithub(page)
  await connectPublic(page)
  await page.click('[data-view=health]')
  await page.locator('#mosaic .cell').first().click()
  await page.getByRole('tab', { name: 'Raio-X' }).click()
  const box = page.locator('.score-box')
  await expect(box.getByRole('heading', { name: 'De onde vem a saúde' })).toBeVisible()
  await expect(box).toContainText('Base Ativo+72')
  await expect(box).toContainText('Push nos últimos 30 dias+8')
  await expect(box).toContainText('Riscos (1)−3,75')
  await expect(box).toContainText('Corrigindo todos os riscos, a saúde sobe para 80 (+4).')
  await expect(box.getByRole('img', { name: 'Saúde atual 76 e potencial 80' })).toBeVisible()
})

test('visão Saúde prioriza correções por ganho somado no filtro atual', async ({ page }) => {
  await mockGithub(page)
  await connectPublic(page)
  await page.click('[data-view=health]')
  const panel = page.locator('#action-plan')
  await expect(panel.getByRole('heading', { name: 'O que corrigir primeiro' })).toBeVisible()
  const rows = panel.locator('.action-row')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(0)).toContainText('Muitas issues abertas')
  await expect(rows.nth(0)).toContainText('2 repositórios')
  await expect(rows.nth(0)).toContainText('+8 pts')
  await expect(rows.nth(1)).toContainText('Sem licença')
  await expect(rows.nth(1)).toContainText('+4 pts')
  await expect(rows.nth(2)).toContainText('Sem topics')
  await expect(rows.nth(2)).toContainText('+2 pts')
  await rows.nth(0).click()
  await expect(page.locator('#drawer')).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Riscos e melhorias' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('#drawer')).toContainText('24 issues abertas.')
})

test('raio-X de repositório sem riscos mostra potencial igual à saúde', async ({ page }) => {
  await mockGithub(page)
  await connectPublic(page)
  await page.click('[data-view=grid]')
  await page.fill('#q', 'legacy-dash')
  await page.locator('.repo-card').first().click()
  await page.getByRole('tab', { name: 'Raio-X' }).click()
  const box = page.locator('.score-box')
  await expect(box).toContainText('Sem riscos pendentes: a saúde já está no teto do status.')
  const img = box.getByRole('img', { name: 'Saúde atual 24 e potencial 24' })
  await expect(img).toBeVisible()
  const label = await img.getAttribute('aria-label')
  const [, health, potential] = (label ?? '').match(/Saúde atual (\d+) e potencial (\d+)/) ?? []
  expect(health).toBe(potential)
})
