import { test, expect } from '@playwright/test'
import type { Page, Route } from '@playwright/test'
import { readFile, readdir } from 'node:fs/promises'

const TOKEN = 'github_pat_TESTTOKEN0123456789abcdefghijkl'
const iso = (days: number) => new Date(Date.now() - days * 86400000).toISOString()
const repo = (name: string, over: Record<string, unknown> = {}) => ({ name, owner: { login: 'octo' }, description: `Projeto ${name} para testes`, html_url: `https://github.com/octo/${name}`, private: false, fork: false, archived: false,
  language: 'JavaScript', stargazers_count: 3, topics: ['demo'], pushed_at: iso(5), updated_at: iso(5), created_at: iso(400), default_branch: 'main', license: { spdx_id: 'MIT' }, open_issues_count: 1, size: 10, ...over })
const PUBLIC = [repo('alpha'), repo('beta', { language: 'Python', license: null, description: '', topics: [], pushed_at: iso(500) }), repo('gamma', { language: 'Rust', archived: true })]
const PRIVATE = [...PUBLIC, repo('secreto', { private: true, language: 'Go' })]
const b64 = (text: string) => ({ encoding: 'base64', content: Buffer.from(text).toString('base64') })
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,accept,x-github-api-version,content-type', 'access-control-expose-headers': 'x-ratelimit-remaining,x-ratelimit-limit,x-ratelimit-reset' }

// Simula api.github.com e registra o que foi enviado.
async function mockGithub(page: Page, { unauthorized = false }: { unauthorized?: boolean } = {}) {
  const seen: { path: string; auth: string | null }[] = []
  await page.route('https://api.github.com/**', async (route: Route) => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname + url.search
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    seen.push({ path, auth: req.headers().authorization || null })
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json', 'x-ratelimit-limit': req.headers().authorization ? '5000' : '60', 'x-ratelimit-remaining': '4990', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 3600) }, body: JSON.stringify(body) })
    if (unauthorized) return json({ message: 'Bad credentials' }, 401)
    if (url.pathname === '/user') return json({ login: 'octo' })
    if (url.pathname === '/user/repos') return json(PRIVATE)
    if (url.pathname === '/users/octo/repos') return json(PUBLIC)
    if (url.pathname === '/users/ghost/repos') return json({ message: 'Not Found' }, 404)
    if (url.pathname.endsWith('/readme')) return json({ path: 'README.md', ...b64('# Olá\n\nTexto do README com [link](https://example.com) e <script>alert(1)</script>.') })
    if (url.pathname === '/repos/octo/alpha/git/trees/main') return json({ tree: [{ type: 'blob', path: 'package.json' }, { type: 'blob', path: 'pnpm-lock.yaml' }, { type: 'blob', path: '.github/workflows/ci.yml' }] })
    if (url.pathname === '/repos/octo/alpha/contents/package.json') return json(b64('{"engines":{"node":">=22"},"dependencies":{"vue":"^3.5.0"},"devDependencies":{"vite":"^6.0.0"}}'))
    if (url.pathname === '/repos/octo/alpha/contents/.github/workflows/ci.yml') return json(b64('name: CI\non: push\n'))
    if (url.pathname === '/repos/octo/beta/git/trees/main') return json({ tree: [{ type: 'blob', path: 'package.json' }] })
    if (url.pathname === '/repos/octo/beta/contents/package.json') return json(b64('{"engines":{"node":">=18"},"dependencies":{"express":"^4"}}'))
    return json({ message: 'Not Found' }, 404)
  })
  return seen
}
const modal = (page: Page) => page.locator('#connect')
async function connectPublic(page: Page) {
  await page.fill('#cUser', 'octo')
  await page.getByRole('button', { name: 'Só públicos, sem token' }).click()
  await expect(page.locator('#count')).toContainText('de 3 repositórios')
}

test('primeira visita abre a conexão e não chama o GitHub antes de enviar', async ({ page }) => {
  const seen = await mockGithub(page)
  await page.goto('/')
  await expect(modal(page)).toBeVisible()
  await expect(page.locator('#cToken')).toHaveAttribute('type', 'password')
  expect(seen).toHaveLength(0)
})

test('sem token: só públicos, sem Authorization e nada guardado como credencial', async ({ page }) => {
  const seen = await mockGithub(page)
  await page.goto('/')
  await connectPublic(page)
  expect(seen.every(s => s.auth === null)).toBeTruthy()
  expect(seen.map(s => s.path).join()).not.toContain('user/repos')
  expect(await page.evaluate(() => [JSON.stringify(localStorage), JSON.stringify(sessionStorage)].join())).not.toMatch(/atlas-token/)
  await expect(page.locator('#netTxt')).toContainText('Só públicos')
})

test('com token: inclui privados, Authorization só para api.github.com, token só em sessionStorage', async ({ page }) => {
  const seen = await mockGithub(page)
  const outside: string[] = []
  page.on('request', r => { if (!r.url().startsWith('https://api.github.com') && !r.url().startsWith('http://127.0.0.1')) outside.push(r.url()) })
  await page.goto('/')
  await page.fill('#cUser', 'octo'); await page.fill('#cToken', TOKEN)
  await page.locator('#connect button[type=submit]').click()
  await expect(page.locator('#count')).toContainText('de 4 repositórios')
  expect(seen.some(s => s.auth === `Bearer ${TOKEN}`)).toBeTruthy()
  expect(seen.some(s => s.path.startsWith('/user/repos'))).toBeTruthy()
  expect(seen.every(s => !s.path.includes(TOKEN))).toBeTruthy()
  expect(outside).toEqual([])
  const st = await page.evaluate(() => ({ s: sessionStorage.getItem('atlas-token'), l: localStorage.getItem('atlas-token') }))
  expect(st).toEqual({ s: TOKEN, l: null })
  await expect(page.locator('#netTxt')).toContainText('Com privados')
  expect(await page.content()).not.toContain(TOKEN)
})

test('lembrar token persiste no reload e "Sair e apagar dados" limpa tudo', async ({ page }) => {
  await mockGithub(page)
  await page.goto('/')
  await page.fill('#cUser', 'octo'); await page.fill('#cToken', TOKEN); await page.check('#cRemember')
  await page.locator('#connect button[type=submit]').click()
  await expect(page.locator('#count')).toContainText('de 4')
  await page.reload()
  await expect(page.locator('#count')).toContainText('de 4')
  await page.click('#connBtn')
  await page.getByRole('button', { name: 'Sair e apagar dados' }).click()
  await expect(page.locator('#welcome')).toBeVisible()
  await expect(modal(page)).toBeHidden()
  expect(await page.evaluate(() => [JSON.stringify(localStorage), JSON.stringify(sessionStorage)].join())).not.toMatch(/atlas-token|atlas-user/)
  await page.reload()
  await expect(modal(page)).toBeVisible()
})

test('falha ao reconectar não sobrescreve o token válido salvo', async ({ page }) => {
  await mockGithub(page)
  await page.goto('/')
  await page.fill('#cUser', 'octo'); await page.fill('#cToken', TOKEN); await page.check('#cRemember')
  await page.locator('#connect button[type=submit]').click()
  await expect(page.locator('#count')).toContainText('de 4')
  await page.click('#connBtn')
  await page.unroute('https://api.github.com/**')
  await mockGithub(page, { unauthorized: true })
  await page.fill('#cToken', 'github_pat_WRONGTOKEN0123456789abcdefghij')
  await page.locator('#connect button[type=submit]').click()
  await expect(modal(page)).toContainText('Token inválido ou expirado')
  const stored = await page.evaluate(() => ({ token: sessionStorage.getItem('atlas-token') || localStorage.getItem('atlas-token'), user: localStorage.getItem('atlas-user') }))
  expect(stored).toEqual({ token: TOKEN, user: 'octo' })
  await page.unroute('https://api.github.com/**')
  await mockGithub(page)
  await page.reload()
  await expect(page.locator('#count')).toContainText('de 4')
})

test('erros do GitHub viram mensagens claras', async ({ page }) => {
  await mockGithub(page, { unauthorized: true })
  await page.goto('/')
  await page.fill('#cUser', 'octo'); await page.fill('#cToken', 'x'.repeat(20))
  await page.locator('#connect button[type=submit]').click()
  await expect(modal(page)).toContainText('Token inválido ou expirado')
  await page.unroute('https://api.github.com/**')
  await mockGithub(page)
  await page.fill('#cUser', 'ghost'); await page.fill('#cToken', '')
  await page.getByRole('button', { name: 'Só públicos, sem token' }).click()
  await expect(modal(page)).toContainText('Usuário não encontrado')
})

test('raio-X: abas do drawer seguem o padrão WAI-ARIA e respondem às setas', async ({ page }) => {
  await mockGithub(page)
  await page.goto('/')
  await connectPublic(page)
  await page.click('[data-view=grid]')
  await page.locator('.repo-card').first().click()
  const over = page.getByRole('tab', { name: 'Visão geral' }), tech = page.getByRole('tab', { name: 'Raio-X' })
  await expect(over).toHaveAttribute('aria-controls', 'dbody')
  await expect(page.locator('#dbody')).toHaveAttribute('aria-labelledby', 'dtab-over')
  await over.focus()
  await page.keyboard.press('ArrowRight')
  await expect(tech).toHaveAttribute('aria-selected', 'true')
  await expect(tech).toBeFocused()
  await expect(over).toHaveAttribute('tabindex', '-1')
  await page.keyboard.press('ArrowLeft')
  await expect(over).toBeFocused()
  await page.keyboard.press('End')
  await expect(page.getByRole('tab', { name: 'Ficha' })).toHaveAttribute('aria-selected', 'true')
})

test('abrir repositório com descrição não busca o README antes da aba README', async ({ page }) => {
  const seen = await mockGithub(page)
  await page.goto('/')
  await connectPublic(page)
  await page.click('[data-view=grid]')
  await page.fill('#q', 'alpha')
  await page.locator('.repo-card').first().click()
  await expect(page.locator('#dbody')).toContainText('Projeto alpha para testes')
  expect(seen.some(s => s.path.endsWith('/readme'))).toBe(false)
  await page.getByRole('tab', { name: 'README' }).click()
  await expect(page.locator('.readme h1')).toHaveText('Olá')
  expect(seen.filter(s => s.path.endsWith('/readme'))).toHaveLength(1)
})

test('raio-X: riscos por metadados, README seguro e análise a fundo', async ({ page }) => {
  await mockGithub(page)
  await page.goto('/')
  await connectPublic(page)
  await page.click('[data-view=grid]')
  await page.fill('#q', 'beta')
  await page.locator('.repo-card').first().click()
  await page.getByRole('tab', { name: 'Riscos e melhorias' }).click()
  await expect(page.locator('#dbody')).toContainText('Sem licença declarada')
  await page.keyboard.press('Escape')
  await page.fill('#q', 'alpha')
  await page.locator('.repo-card').first().click()
  await page.getByRole('tab', { name: 'README' }).click()
  await expect(page.locator('.readme h1')).toHaveText('Olá')
  await expect(page.locator('.readme script')).toHaveCount(0)
  await page.getByRole('tab', { name: 'Raio-X' }).click()
  await page.getByRole('button', { name: 'Analisar este repositório' }).click()
  await expect(page.locator('#dbody')).toContainText('workflow encontrado')
  await expect(page.locator('#dbody')).toContainText('vue')
  await page.keyboard.press('Escape')
  await page.click('[data-view=stack]')
  await page.fill('#who', 'vue')
  await expect(page.locator('#whoRes')).toContainText('alpha')
})

test('visões, paleta e remover com desfazer', async ({ page }) => {
  await mockGithub(page)
  await page.goto('/')
  await connectPublic(page)
  await expect(page.locator('#v-const canvas')).toBeVisible()
  await page.click('[data-view=deck]')
  await page.getByRole('button', { name: 'Remover', exact: true }).click()
  await expect(page.locator('#count')).toContainText('de 3 repositórios')
  await expect(page.locator('.toast')).toContainText('removido')
  await page.getByRole('button', { name: 'Desfazer' }).click()
  await page.keyboard.press('Control+k')
  await page.fill('#palq', 'saúde'); await page.keyboard.press('Enter')
  await expect(page.locator('#mosaic .cell').first()).toBeVisible()
})

test('exportar: CSV, JSON, Markdown e plano de topics respeitam o filtro', async ({ page }) => {
  await mockGithub(page)
  await page.goto('/')
  await connectPublic(page)
  await page.click('[data-view=grid]')
  await page.fill('#q', 'alpha')
  const grab = async (label: string) => {
    await page.click('#exportBtn')
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: label }).click()])
    return { name: dl.suggestedFilename(), text: await readFile(await dl.path() as string, 'utf8') }
  }
  const csv = await grab('Planilha (CSV)')
  expect(csv.name).toMatch(/^atlas-octo-\d{4}-\d{2}-\d{2}\.csv$/)
  expect(csv.text.trimEnd().split('\n')).toHaveLength(2)
  expect(csv.text).toContain('alpha')
  expect(csv.text).not.toContain('beta')
  const json = JSON.parse((await grab('Dados (JSON)')).text) as { name: string }[]
  expect(json.map(r => r.name)).toEqual(['alpha'])
  expect((await grab('Relatório (Markdown)')).text).toContain('# Atlas · Raio-X de octo')
  const plan = JSON.parse((await grab('Plano de topics')).text) as { name: string; before: string[] }[]
  expect(plan[0]).toMatchObject({ name: 'alpha', before: ['demo'] })
})

test('deck responde às setas mesmo com o foco fora da visão', async ({ page }) => {
  await mockGithub(page)
  await page.goto('/')
  await connectPublic(page)
  await page.click('[data-view=deck]')
  await expect(page.locator('#v-deck .deck-count')).toHaveText('1 / 3')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#v-deck .deck-count')).toHaveText('2 / 3')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('#v-deck .deck-count')).toHaveText('1 / 3')
})

test('a visão vira o hash da URL e o hash abre a visão', async ({ page }) => {
  await mockGithub(page)
  await page.goto('/#saude')
  await connectPublic(page)
  await expect(page.locator('#mosaic .cell').first()).toBeVisible()
  await page.click('[data-view=grid]')
  await expect(page).toHaveURL(/#grade$/)
  await page.click('[data-view=stack]')
  await expect(page).toHaveURL(/#stack$/)
})

test('quem usa?: divergência de Node entre repositórios analisados', async ({ page }) => {
  await mockGithub(page)
  await page.goto('/')
  await connectPublic(page)
  await page.click('[data-view=grid]')
  for (const name of ['alpha', 'beta']) {
    await page.fill('#q', name)
    await page.locator('.repo-card').first().click()
    await page.getByRole('tab', { name: 'Raio-X' }).click()
    await page.getByRole('button', { name: 'Analisar este repositório' }).click()
    await expect(page.locator('#dbody')).toContainText('Dependências')
    await page.keyboard.press('Escape')
  }
  await page.click('[data-view=stack]')
  await expect(page.locator('#divergences')).toContainText('Node (engines / .nvmrc)')
  await expect(page.locator('#divergences')).toContainText('>=22')
  await expect(page.locator('#divergences')).toContainText('>=18')
})

test('mobile sem rolagem horizontal', async ({ page }) => {
  await mockGithub(page)
  await page.setViewportSize({ width: 400, height: 850 })
  await page.goto('/')
  await connectPublic(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400)
})

test('celular: filtros recolhidos deixam a maior parte da tela para o conteúdo', async ({ page }) => {
  await mockGithub(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#grade')
  await connectPublic(page)
  const stage = page.locator('.stage'), toggle = page.getByRole('button', { name: /^Filtros/ })
  expect((await stage.boundingBox())!.height).toBeGreaterThan(844 * 0.6)
  await expect(page.getByLabel('Linguagem')).toBeHidden()
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await page.getByLabel('Linguagem').selectOption('Rust')
  await expect(page.locator('#count')).toContainText('1 de 3 repositórios')
  await toggle.click()
  await expect(page.getByLabel('Linguagem')).toBeHidden()
  await expect(toggle).toContainText('1')
})

test('build sem nada hardcoded: CSP, sem usuário fixo e sem credencial', async () => {
  const html = await readFile('dist/index.html', 'utf8')
  expect(html).toContain("connect-src 'self' https://api.github.com")
  expect(html).toContain("script-src 'self'")
  const walk = async (dir: string): Promise<string[]> => (await Promise.all((await readdir(dir, { withFileTypes: true })).map(e => e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]))).flat()
  for (const f of (await walk('dist')).filter((f: string) => /\.(js|css|html|json|webmanifest)$/.test(f))) {
    const text = await readFile(f, 'utf8')
    expect(text, f).not.toMatch(/juninmd/i)
    expect(text, f).not.toMatch(/gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/)
  }
})

test('Atualizar informa sucesso e falha (o modal com o erro está fechado)', async ({ page }) => {
  await mockGithub(page)
  await page.goto('/')
  await connectPublic(page)
  await page.locator('.rail').getByRole('button', { name: 'Atualizar', exact: true }).click()
  await expect(page.locator('.toast')).toContainText('Catálogo atualizado: 3 repositórios.')
  await page.route('https://api.github.com/users/octo/repos**', route => route.fulfill({ status: 403, headers: { ...cors, 'content-type': 'application/json', 'x-ratelimit-remaining': '0', 'x-ratelimit-limit': '60', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 600) }, body: '{"message":"API rate limit exceeded"}' }))
  await page.locator('.rail').getByRole('button', { name: 'Atualizar', exact: true }).click()
  await expect(page.locator('.toast')).toContainText('Não foi possível atualizar. O limite de requisições do GitHub esgotou')
  await expect(modal(page)).toBeHidden()
  await expect(page.locator('#count')).toContainText('de 3 repositórios')
})

test('tooltip fica dentro da tela depois de redimensionar a janela', async ({ page }) => {
  await mockGithub(page)
  await page.goto('/')
  await connectPublic(page)
  await page.click('[data-view=health]')
  await page.setViewportSize({ width: 600, height: 800 })
  await page.locator('#mosaic .cell').first().dispatchEvent('pointerenter', { clientX: 590, clientY: 100 })
  const box = await page.locator('.tip').boundingBox()
  expect(box!.x + box!.width).toBeLessThanOrEqual(600)
})
