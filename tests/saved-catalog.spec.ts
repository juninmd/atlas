import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,accept,x-github-api-version', 'access-control-expose-headers': 'x-ratelimit-remaining,x-ratelimit-limit,x-ratelimit-reset' }
const repo = { name: 'alpha', owner: { login: 'octo' }, description: 'Projeto alpha', html_url: 'https://github.com/octo/alpha', private: false, fork: false, archived: false, language: 'Rust', stargazers_count: 1, topics: ['demo'], pushed_at: new Date().toISOString(), updated_at: null, created_at: null, default_branch: 'main', license: null }

/** Conecta com o GitHub de pé e devolve um botão para ele passar a falhar. */
async function visitOnce(page: Page) {
  const mode = { fail: '' as '' | 'limit' | 'offline' | 'token' }
  await page.route('https://api.github.com/**', route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (mode.fail === 'offline') return route.abort('internetdisconnected')
    const left = mode.fail === 'limit' ? '0' : '50'
    const headers = { ...cors, 'content-type': 'application/json', 'x-ratelimit-limit': '60', 'x-ratelimit-remaining': left, 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 3600) }
    if (mode.fail === 'limit') return route.fulfill({ status: 403, headers, body: '{}' })
    if (mode.fail === 'token') return route.fulfill({ status: 401, headers, body: '{}' })
    return route.fulfill({ status: 200, headers, body: JSON.stringify([repo]) })
  })
  await page.goto('/#grade')
  await page.fill('#cUser', 'octo')
  await page.getByRole('button', { name: 'Só públicos, sem token' }).click()
  await expect(page.locator('#count')).toContainText('de 1 repositórios')
  // Volta uma hora depois: o catálogo salvo já passou dos 30 minutos em que vale sem consultar o GitHub.
  await page.addInitScript(() => { const now = Date.now; Date.now = () => now() + 3600e3 })
  return mode
}

for (const [fail, reason] of [['limit', 'O limite de requisições do GitHub esgotou'], ['offline', 'Não foi possível falar com o GitHub']] as const) {
  test(`volta com falha passageira (${fail}): abre o catálogo salvo e diz de quando é`, async ({ page }) => {
    const mode = await visitOnce(page)
    mode.fail = fail
    await page.reload()
    await expect(page.locator('#notice')).toContainText('Mostrando o catálogo salvo em', { timeout: 15000 })
    await expect(page.locator('#notice')).toContainText(reason)
    await expect(page.locator('#count')).toContainText('1 de 1 repositórios')
    await expect(page.locator('#connect')).toBeHidden()

    mode.fail = ''
    await page.locator('#refreshBtn').click()
    await expect(page.locator('#notice')).toHaveCount(0)
  })
}

test('credencial recusada continua pedindo a conexão, mesmo com catálogo salvo', async ({ page }) => {
  const mode = await visitOnce(page)
  mode.fail = 'token'
  await page.reload()
  await expect(page.locator('#connect')).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('Token inválido')
})
