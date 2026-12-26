import { test, expect } from '@playwright/test'

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,accept,x-github-api-version' }
const b64 = (text: string) => ({ encoding: 'base64', content: Buffer.from(text).toString('base64') })
const repo = { name: 'alpha', owner: { login: 'octo' }, description: 'Projeto alpha', html_url: 'https://github.com/octo/alpha', private: false, fork: false, archived: false, language: 'TypeScript', stargazers_count: 1, topics: ['demo'], pushed_at: new Date().toISOString(), updated_at: null, created_at: null, default_branch: 'main', license: null }
// Dependências suficientes para o painel rolar: era aí que a tabela encolhia.
const dependencies = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`pacote-de-exemplo-${i}`, '^1.0.0']))

test('raio-X mostra todas as linhas da tabela de sinais mesmo com muitas dependências', async ({ page }) => {
  await page.route('https://api.github.com/**', route => {
    const { pathname } = new URL(route.request().url())
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    if (route.request().method() === 'OPTIONS') return json('', 200)
    if (pathname === '/users/octo/repos') return json([repo])
    if (pathname.endsWith('/git/trees/main')) return json({ tree: [{ type: 'blob', path: 'package.json' }, { type: 'blob', path: 'pnpm-lock.yaml' }] })
    if (pathname.endsWith('/contents/package.json')) return json(b64(JSON.stringify({ engines: { node: '>=22' }, dependencies })))
    return json({}, 404)
  })
  await page.goto('/#grade')
  await page.fill('#cUser', 'octo')
  await page.getByRole('button', { name: 'Só públicos, sem token' }).click()
  await page.locator('#grid').getByText('alpha', { exact: true }).click()
  await page.getByRole('tab', { name: 'Raio-X' }).click()
  await page.getByRole('button', { name: 'Analisar este repositório' }).click()

  const table = page.locator('.tbl')
  await expect(table).toContainText('Runtime node')
  const { shown, needed } = await table.evaluate(el => ({ shown: el.clientHeight, needed: el.scrollHeight }))
  expect(shown).toBeGreaterThanOrEqual(needed)
})
