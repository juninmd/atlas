import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,accept,x-github-api-version' }
const repo = { name: 'alpha', owner: { login: 'octo' }, description: 'Projeto alpha', html_url: 'https://github.com/octo/alpha', private: false, fork: false, archived: false, language: 'Rust', stargazers_count: 1, topics: ['demo'], pushed_at: new Date().toISOString(), updated_at: null, created_at: null, default_branch: 'main', license: null }

async function connect(page: Page, repos: unknown[]) {
  await page.route('https://api.github.com/**', r => r.fulfill({ status: r.request().method() === 'OPTIONS' ? 204 : 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(repos) }))
  await page.goto('/')
  await page.fill('#cUser', 'octo')
  await page.getByRole('button', { name: 'Só públicos, sem token' }).click()
  await expect(page.locator('#count')).toContainText(`de ${repos.length} repositórios`)
}

test('usuário sem repositórios públicos vê o motivo e o caminho, em qualquer visão', async ({ page }) => {
  await connect(page, [])
  for (const view of ['const', 'grid', 'deck', 'health', 'stack']) {
    await page.click(`[data-view=${view}]`)
    await expect(page.locator('#noRepos')).toContainText('octo não tem repositórios públicos no GitHub.')
  }
  await page.getByRole('button', { name: 'Trocar usuário ou token' }).click()
  await expect(page.locator('#connect')).toBeVisible()
})

test('constelação avisa quando o filtro não acha nada e deixa limpar', async ({ page }) => {
  await connect(page, [repo])
  await expect(page.locator('.cv-none')).toHaveCount(0)
  await page.fill('#q', 'nada-parecido')
  await expect(page.locator('.cv-none')).toBeVisible()
  await page.getByRole('button', { name: 'Limpar filtros' }).click()
  await expect(page.locator('.cv-none')).toHaveCount(0)
  await expect(page.locator('#count')).toContainText('1 de 1')
})
