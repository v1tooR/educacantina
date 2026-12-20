import { chromium } from 'playwright-core'
import AxeBuilder from '@axe-core/playwright'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

const profileLabels = {
  guardian: 'Responsável',
  cashier: 'Balcão',
  kitchen: 'Cozinha',
  admin: 'Administração',
}
async function switchProfile(page, role) {
  await page.getByRole('button', { name: 'Trocar perfil', exact: true }).click()
  await page.getByRole('button', { name: profileLabels[role], exact: true }).click()
}

const server = spawn(
  process.execPath,
  [
    'node_modules/vite/bin/vite.js',
    '--host',
    '127.0.0.1',
    '--port',
    '5175',
    '--strictPort',
    '--bypass-lock',
  ],
  {
    env: { ...process.env, VITE_APP_MODE: 'demo' },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  },
)
const base = 'http://127.0.0.1:5175'
const errors = []
server.stderr.on('data', (chunk) => errors.push(chunk.toString()))
server.stdout.resume()
let browser
try {
  let ready = false
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null) throw new Error(`Servidor encerrou: ${errors.join('')}`)
    try {
      if ((await fetch(base)).ok) {
        ready = true
        break
      }
    } catch {
      /* servidor ainda iniciando */
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  assert.ok(ready, 'Servidor local deve iniciar')
  const windowsChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  const executablePath =
    process.env.CHROME_PATH || (existsSync(windowsChrome) ? windowsChrome : undefined)
  browser = await chromium.launch({ executablePath, headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const pageErrors = [],
    failedRequests = [],
    remoteRequests = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('request', (request) => {
    if (new URL(request.url()).hostname.endsWith('.supabase.co')) remoteRequests.push(request.url())
  })
  page.on('response', (response) => {
    if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`)
  })
  await page.goto(base)
  await page.getByRole('heading', { name: 'Escolha um perfil' }).waitFor()
  assert.equal(await page.getByRole('textbox').count(), 0)
  for (const label of Object.values(profileLabels))
    await page.getByRole('button', { name: label, exact: true }).waitFor()
  const entryAccessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  assert.deepEqual(
    entryAccessibility.violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) })),
    [],
  )
  await mkdir('output/screenshots', { recursive: true })
  await page.screenshot({ path: 'output/screenshots/perfis-teste-desktop.png', fullPage: true })
  await page.getByRole('button', { name: 'Responsável', exact: true }).click()
  await page.getByRole('heading', { name: 'Olá, Juliana.' }).waitFor()
  console.log('Validando pedido e preparo…')
  await page.evaluate(() => document.fonts.ready)
  const accessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  assert.deepEqual(
    accessibility.violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) })),
    [],
    'Acessibilidade automatizada da página inicial',
  )
  await mkdir('output/screenshots', { recursive: true })
  await page.screenshot({ path: 'output/screenshots/responsavel-desktop.png', fullPage: true })
  await page.getByRole('button', { name: 'Pedido antecipado', exact: true }).click()
  await page.getByRole('button', { name: 'Adicionar Pão de queijo', exact: true }).click()
  await page.getByRole('button', { name: 'Adicionar Suco de laranja', exact: true }).click()
  await page.getByRole('button', { name: 'Escolher horário', exact: true }).click()
  await page.getByRole('button', { name: 'Confirmar pedido', exact: true }).click()
  await page.getByRole('heading', { name: 'Meus pedidos', exact: true }).waitFor()
  assert.match(await page.locator('.order-card').innerText(), /11 créditos/)
  await switchProfile(page, 'kitchen')
  await page.getByRole('button', { name: 'Começar preparo', exact: true }).click()
  await page.getByRole('button', { name: 'Marcar como pronto', exact: true }).click()
  await page.screenshot({ path: 'output/screenshots/cozinha-desktop.png', fullPage: true })
  await switchProfile(page, 'cashier')
  console.log('Validando entrega…')
  await page.getByRole('button', { name: 'Retiradas', exact: true }).click()
  await page.getByRole('button', { name: 'Confirmar entrega', exact: true }).click()
  assert.match(await page.locator('.order-card').innerText(), /Entregue/)
  await switchProfile(page, 'guardian')
  console.log('Validando controles e saldo…')
  assert.match(await page.locator('.balance').innerText(), /69/)
  await page.getByRole('button', { name: 'Controle de consumo', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Pão de queijo Salgados', exact: true }).check()
  await page.getByRole('button', { name: 'Salvar combinados', exact: true }).click()
  await page.getByRole('button', { name: 'Pedido antecipado', exact: true }).click()
  assert.equal(
    await page.getByRole('button', { name: 'Adicionar Pão de queijo', exact: true }).isDisabled(),
    true,
  )
  await page
    .getByRole('button', { name: 'Selecionar Alice Oliveira, 1º ano A', exact: true })
    .click()
  await page
    .getByRole('button', { name: 'Adicionar Sanduíche de presunto e queijo', exact: true })
    .click()
  await page
    .getByRole('button', { name: 'Adicionar Sanduíche de presunto e queijo', exact: true })
    .click()
  await page.getByRole('button', { name: 'Escolher horário', exact: true }).click()
  await page.getByRole('button', { name: 'Confirmar pedido', exact: true }).click()
  assert.match(await page.getByRole('alert').innerText(), /Saldo insuficiente/)
  await page.getByRole('button', { name: 'Fechar', exact: true }).click()
  await switchProfile(page, 'admin')
  console.log('Validando painéis e mobile…')
  await page.screenshot({ path: 'output/screenshots/administracao-desktop.png', fullPage: true })
  await switchProfile(page, 'cashier')
  assert.equal(
    await page.getByRole('button', { name: 'Adicionar Suco de laranja', exact: true }).count(),
    0,
  )
  await page.getByRole('button', { name: 'Usar carteirinha de teste', exact: true }).click()
  await page.getByText('Théo Oliveira', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Adicionar Suco de laranja', exact: true }).click()
  await page.getByRole('button', { name: 'Conferir venda', exact: true }).click()
  await page.getByRole('button', { name: 'Confirmar e descontar', exact: true }).click()
  await page.getByRole('heading', { name: 'Ler carteirinha', exact: true }).waitFor()
  await page.screenshot({ path: 'output/screenshots/balcao-desktop.png', fullPage: true })
  await switchProfile(page, 'guardian')
  await page
    .getByRole('button', { name: 'Selecionar Théo Oliveira, Maternal II', exact: true })
    .click()
  assert.match(await page.locator('.balance').innerText(), /63/)
  await page.getByRole('button', { name: 'Bloquear compras', exact: true }).click()
  await switchProfile(page, 'cashier')
  await page.getByRole('button', { name: 'Usar carteirinha de teste', exact: true }).click()
  await page.getByText('As compras deste aluno estão bloqueadas.', { exact: true }).waitFor()
  assert.ok(
    await page.getByRole('button', { name: 'Adicionar Suco de laranja', exact: true }).isDisabled(),
  )
  await switchProfile(page, 'guardian')
  await page.getByRole('button', { name: 'Desbloquear compras', exact: true }).click()
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await page.getByRole('button', { name: 'Início', exact: true }).click()
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `Sem overflow a ${width}px`,
    )
    await page.getByRole('button', { name: 'Recarregar', exact: true }).click()
    await page.getByRole('button', { name: 'Adicionar créditos fictícios', exact: true }).click()
    await page.screenshot({
      path: `output/screenshots/responsavel-mobile-${width}.png`,
      fullPage: true,
    })
    await page.getByRole('button', { name: 'Antecipar', exact: true }).click()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    const add = page.getByRole('button', { name: 'Adicionar Suco de laranja', exact: true })
    assert.ok((await add.boundingBox()).height >= 44, 'Área de toque dos produtos')
    await add.click()
    await page.getByRole('button', { name: 'Escolher horário', exact: true }).click()
    const review = page.getByRole('dialog')
    await review.waitFor()
    assert.ok((await review.boundingBox()).width <= width, 'Revisão dentro da tela')
    await page.keyboard.press('Escape')
    await review.waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Remover Suco de laranja', exact: true }).click()
    await switchProfile(page, 'kitchen')
    await page.getByRole('button', { name: /Em preparo/ }).click()
    assert.ok(await page.locator('.column-preparing').isVisible())
    assert.equal(await page.locator('.column-confirmed').isVisible(), false)
    await switchProfile(page, 'guardian')
  }
  assert.deepEqual(pageErrors, [], 'Sem erros JS no navegador')
  assert.deepEqual(failedRequests, [], 'Sem assets quebrados')
  assert.deepEqual(remoteRequests, [], 'A demonstração funciona sem consultar o Supabase')
  console.log(
    'UI validada: pedido, retirada, QR de demonstração, venda, bloqueio e recarga, sem Supabase. Mobile 320/390px. Capturas em output/screenshots/.',
  )
} finally {
  await browser?.close()
  server.kill()
}
