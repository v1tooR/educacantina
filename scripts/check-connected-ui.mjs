import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { QRCodeWriter, BarcodeFormat } from '@zxing/library'
import AxeBuilder from '@axe-core/playwright'

const api = 'https://cantina-ui-test.supabase.co'
const base = 'http://127.0.0.1:5176'
const server = spawn(
  process.execPath,
  [
    'node_modules/vite/bin/vite.js',
    '--host',
    '127.0.0.1',
    '--port',
    '5176',
    '--strictPort',
    '--bypass-lock',
  ],
  {
    env: {
      ...process.env,
      VITE_APP_MODE: 'connected',
      VITE_TEST_ACCESS: 'true',
      VITE_SUPABASE_URL: api,
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ui_test_only',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  },
)
let serverLog = ''
server.stderr.on('data', (data) => {
  serverLog += data.toString()
})
server.stdout.resume()
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const student = {
  id: id(1),
  name: 'Aluno de teste',
  registration: 'UI-001',
  class_name: '1º ano',
  active: true,
}
const wallet = {
  student_id: student.id,
  balance_cents: 5000,
  daily_limit_cents: null,
  blocked: false,
  guardian_blocked: false,
  test_topups_enabled: true,
}
const product = {
  id: id(2),
  name: 'Pão de queijo',
  category: 'Salgados',
  description: 'Porção individual',
  price_cents: 500,
  stock_remaining: 30,
  dietary_information: '',
  image_path: '/menu/pao-de-queijo.jpg',
  active: true,
}
const nextDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
const slot = {
  id: id(3),
  label: 'Manhã',
  service_date: nextDate,
  starts_at: '09:30:00',
  cutoff_at: `${nextDate}T12:00:00Z`,
  capacity: 100,
  reserved_count: 0,
  active: true,
}
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
}

async function simulate(context, role) {
  const email = `${role}@example.test`
  const user = {
    id: id(10),
    email,
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: {},
    created_at: new Date().toISOString(),
  }
  const jwt = [
    Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'),
    Buffer.from(
      JSON.stringify({
        sub: user.id,
        role: 'authenticated',
        aud: 'authenticated',
        exp: Math.floor(Date.now() / 1000) + 3600,
        email,
      }),
    ).toString('base64url'),
    'test-signature',
  ].join('.')
  const profile = { id: user.id, display_name: `Equipe de teste`, role, active: true }
  const calls = []
  await context.route(`${api}/**`, async (route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const path = new URL(req.url()).pathname
    const body = req.postData() ? req.postDataJSON() : undefined
    calls.push({ path, body })
    const json = (data) =>
      route.fulfill({
        status: 200,
        headers: cors,
        contentType: 'application/json',
        body: JSON.stringify(data),
      })
    if (path.endsWith('/auth/v1/otp')) return json({})
    if (path.endsWith('/auth/v1/verify'))
      return json({
        access_token: jwt,
        refresh_token: 'test-refresh-token',
        expires_in: 3600,
        token_type: 'bearer',
        user,
      })
    if (path.endsWith('/auth/v1/user')) return json(user)
    if (path.endsWith('/auth/v1/logout')) return route.fulfill({ status: 204, headers: cors })
    if (path.endsWith('/rpc/admin_cantina')) {
      const registry = {
        overview: {
          students: 1,
          cards: 0,
          staff: 1,
          families_pending: 18,
          stock_low: 0,
          orders: 0,
          sales_cents: 0,
          settings: { sales_enabled: true, recharges_enabled: true },
        },
        students: [{ ...student, wallet, card_active: false }],
        staff: [],
        guardians: [],
        registry: [],
        issue_cards: [
          {
            student_id: student.id,
            name: student.name,
            registration: student.registration,
            class_name: student.class_name,
            token: 'a'.repeat(64),
          },
        ],
        finance: {
          sales: { amount_cents: 0, orders: 0 },
          topups: { gross_cents: 0, net_cents: 0, fee_cents: 0, pending: 0, review_required: 0 },
          review: [],
          orders: [],
          receipts: [],
        },
      }
      return json(registry[body.p_action] ?? { id: student.id })
    }
    if (path.endsWith('/rpc/admin_payer_registry')) return json([])
    if (path.endsWith('/functions/v1/admin-users')) return json({ ok: true })
    if (path.endsWith('/functions/v1/pix-topup'))
      return json({
        status: 'pending',
        amountCents: body.amountCents,
        topupId: id(5),
        payload: 'pix-simulado',
        environment: 'sandbox',
      })
    if (path.endsWith('/rpc/resolve_student_card')) return json(student.id)
    if (path.endsWith('/rpc/place_order') || path.endsWith('/rpc/place_card_order'))
      return json(id(4))
    const table = path.split('/').at(-1)
    const rows =
      {
        profiles: [profile],
        students: [student],
        wallets: [wallet],
        products: [product],
        pickup_slots: [slot],
        orders: [],
        wallet_entries: [],
        student_product_restrictions: [],
      }[table] ?? []
    return json(req.headers().accept?.includes('vnd.pgrst.object') ? (rows[0] ?? null) : rows)
  })
  await context.routeWebSocket(`wss://cantina-ui-test.supabase.co/**`, (socket) => socket.close())
  return { email, calls }
}

async function checkAccessibility(page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  assert.deepEqual(
    result.violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) })),
    [],
  )
}

async function login(page, email) {
  await page.goto(`${base}/?acesso=escola`)
  await page.getByRole('button', { name: 'Receber código de acesso' }).waitFor()
  if (email.startsWith('guardian')) {
    await page.screenshot({ path: 'output/screenshots/login-mobile-390.png', fullPage: true })
    await checkAccessibility(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.screenshot({ path: 'output/screenshots/login-desktop.png', fullPage: true })
    await checkAccessibility(page)
    await page.setViewportSize({ width: 390, height: 844 })
  }
  await page.getByRole('button', { name: 'Receber código de acesso' }).click()
  await page.getByText('Informe um e-mail válido.').waitFor()
  await page.getByLabel('E-mail', { exact: true }).fill(email)
  await page.getByRole('button', { name: 'Receber código de acesso' }).click()
  await page.getByLabel('Código recebido', { exact: true }).fill('123456')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

async function testCardImage(context) {
  const matrix = new QRCodeWriter().encode('b'.repeat(64), BarcodeFormat.QR_CODE, 0, 0, new Map())
  const size = matrix.getWidth()
  let path = ''
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) if (matrix.get(x, y)) path += `M${x},${y}h1v1h-1z`
  const page = await context.newPage({ viewport: { width: 240, height: 240 } })
  await page.setContent(
    `<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="white"/><path d="${path}" fill="black"/></svg></body>`,
  )
  const buffer = await page.locator('svg').screenshot()
  await page.close()
  return { name: 'cartao-teste.png', mimeType: 'image/png', buffer }
}

let browser
try {
  let ready = false
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error(`Vite encerrou: ${serverLog}`)
    try {
      if ((await fetch(base)).ok) {
        ready = true
        break
      }
    } catch {
      /* servidor iniciando */
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  assert.ok(ready, `Vite indisponível: ${serverLog}`)
  const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || (existsSync(chrome) ? chrome : undefined),
    headless: true,
  })
  await mkdir('output/screenshots', { recursive: true })
  const testContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const previewRequests = []
  await testContext.route(`${api}/**`, (route) => {
    previewRequests.push(route.request().url())
    return route.abort()
  })
  await testContext.routeWebSocket('wss://cantina-ui-test.supabase.co/**', (ws) => ws.close())
  const preview = await testContext.newPage()
  await preview.goto(base)
  await preview.getByRole('heading', { name: 'Escolha um perfil' }).waitFor()
  assert.equal(await preview.getByRole('button', { name: 'Receber código de acesso' }).count(), 0)
  for (const width of [320, 390]) {
    await preview.setViewportSize({ width, height: 844 })
    assert.ok(await preview.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  }
  await preview.screenshot({ path: 'output/screenshots/perfis-teste-mobile.png', fullPage: true })
  await preview.getByRole('button', { name: 'Responsável', exact: true }).click()
  await preview.getByRole('heading', { name: 'Olá, Juliana.' }).waitFor()
  await preview.getByRole('button', { name: 'Trocar perfil', exact: true }).click()
  await preview.getByRole('button', { name: 'Balcão', exact: true }).click()
  await preview.getByRole('button', { name: 'Usar carteirinha de teste' }).waitFor()
  assert.deepEqual(previewRequests, [])
  await testContext.close()
  console.log('Entrada de teste validada no modo conectado, sem acesso ao banco.')
  for (const role of ['guardian', 'cashier', 'admin']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const { email, calls } = await simulate(context, role)
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await login(page, email)
    if (role === 'guardian') {
      await page.getByRole('heading', { name: 'Portal do responsável' }).waitFor()
      await page.screenshot({
        path: 'output/screenshots/carteira-conectada-mobile-390.png',
        fullPage: true,
      })
      await page.getByRole('button', { name: 'Limite e produtos permitidos' }).click()
      await page.locator('input[name=limit]').fill('25.50')
      const restriction = page.getByRole('checkbox', { name: 'Pão de queijo' })
      await page.locator('label').filter({ has: restriction }).click()
      assert.equal(await restriction.isChecked(), true)
      await page.getByRole('button', { name: 'Salvar controles' }).click()
      await page.getByText('Limite e restrições atualizados.').waitFor()
      const policy = calls.find((c) => c.path.endsWith('/rpc/set_student_policy'))
      assert.equal(policy.body.p_daily_limit_cents, 2550)
      assert.deepEqual(policy.body.p_blocked_products, [product.id])
      await page.getByRole('button', { name: 'Pix de teste' }).click()
      await page.locator('input[name=value]').fill('5')
      await page.getByRole('button', { name: 'Gerar Pix' }).click()
      await page
        .getByText('Informe um valor entre R$ 10,00 e R$ 200,00, com até duas casas decimais.')
        .waitFor()
      await page.locator('input[name=value]').fill('20')
      await page.getByRole('button', { name: 'Gerar Pix' }).click()
      const pixPayload = page.getByLabel('Pix copia e cola')
      await pixPayload.waitFor()
      assert.equal(await pixPayload.inputValue(), 'pix-simulado')
      assert.equal(
        calls.find((c) => c.path.endsWith('/functions/v1/pix-topup')).body.amountCents,
        2000,
      )
      await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click()
      await page.getByRole('button', { name: 'Pedido antecipado' }).click()
      await page.getByRole('button', { name: 'Adicionar Pão de queijo' }).click()
      await page.getByRole('button', { name: 'Revisar pedido' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Confirmar pedido' }).click()
      await page.getByText('Pedido confirmado. A cozinha já pode começar o preparo.').waitFor()
      const order = calls.find((c) => c.path.endsWith('/rpc/place_order'))
      assert.equal(order.body.p_student_id, student.id)
      assert.equal(order.body.p_slot_id, slot.id)
      assert.deepEqual(order.body.p_items, [{ product_id: product.id, quantity: 1 }])
    } else if (role === 'cashier') {
      await page.getByRole('button', { name: 'Ler QR pela foto' }).waitFor()
      await page.locator('input[type=file]').setInputFiles(await testCardImage(context))
      await page.getByRole('heading', { name: student.name }).waitFor()
      await page.getByRole('button', { name: 'Adicionar Pão de queijo' }).click()
      await page.getByRole('button', { name: 'Revisar venda' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Confirmar e descontar' }).click()
      await page.getByText('Venda concluída. O saldo foi descontado.').waitFor()
      const sale = calls.find((c) => c.path.endsWith('/rpc/place_card_order'))
      assert.deepEqual(sale.body.p_items, [{ product_id: product.id, quantity: 1 }])
      assert.ok(sale.body.p_token.length >= 32)
    } else {
      await page.getByText('Alunos ativos', { exact: true }).waitFor()
      await checkAccessibility(page)
      await page.screenshot({ path: 'output/screenshots/gestao-mobile-390.png', fullPage: true })
      await page.getByRole('button', { name: 'Abrir menu' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Alunos e cartões' }).click()
      await page.getByRole('button', { name: 'Novo aluno' }).click()
      await page.getByRole('button', { name: 'Salvar aluno' }).click()
      await page.getByText('Informe o nome.', { exact: true }).waitFor()
      await page.locator('input[name=name]').fill('Novo aluno fictício')
      await page.locator('input[name=registration]').fill('TEST-002')
      await page.locator('input[name=class_name]').fill('2º ano')
      await page.getByRole('button', { name: 'Salvar aluno' }).click()
      await page.getByRole('button', { name: 'Salvar aluno' }).waitFor({ state: 'hidden' })
      assert.equal(
        calls.find((c) => c.body?.p_action === 'save_student').body.p_input.name,
        'Novo aluno fictício',
      )
      await page.getByRole('checkbox', { name: `Selecionar ${student.name}` }).check()
      await page.getByRole('button', { name: 'Emitir (1)' }).click()
      await page.locator('.card-print-sheet svg').waitFor()
      await page.emulateMedia({ media: 'print' })
      assert.equal(await page.locator('.admin-fieldset').isVisible(), false)
      assert.equal(await page.locator('.card-print-sheet').isVisible(), true)
      await page.emulateMedia({ media: 'screen' })
      await page.getByRole('button', { name: 'Concluir lote' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()
      assert.equal(await page.locator('.card-print-sheet svg').count(), 1)
      await page.getByRole('button', { name: 'Concluir lote' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Confirmar', exact: true }).click()
      await page.locator('.card-print-sheet').waitFor({ state: 'hidden' })
      await page.getByRole('button', { name: 'Abrir menu' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Cardápio' }).click()
      await page.getByRole('button', { name: 'Novo produto' }).click()
      await page.getByRole('button', { name: 'Salvar produto' }).click()
      await page.getByText('Informe o nome.', { exact: true }).waitFor()
      await page.locator('input[name=name]').fill('Produto fictício')
      await page.locator('input[name=category]').fill('Frutas')
      await page.locator('input[name=price]').fill('7.50')
      await page.locator('input[name=stock]').fill('12')
      await page.getByRole('button', { name: 'Salvar produto' }).click()
      await page.getByRole('button', { name: 'Salvar produto' }).waitFor({ state: 'hidden' })
      const savedProduct = calls.find((c) => c.body?.p_action === 'save_product').body.p_input
      assert.equal(savedProduct.price_cents, 750)
      assert.equal(savedProduct.stock_delta, 12)
      await page.getByRole('button', { name: 'Novo horário' }).click()
      await page.getByRole('button', { name: 'Salvar horário' }).click()
      await page.getByRole('button', { name: 'Salvar horário' }).waitFor({ state: 'hidden' })
      assert.equal(
        calls.find((c) => c.body?.p_action === 'save_slot').body.p_input.starts_at,
        '09:30',
      )
      await page.getByRole('button', { name: 'Abrir menu' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Acessos' }).click()
      await page.locator('input[name=name]').fill('Responsável de teste')
      await page.locator('input[name=email]').fill('responsavel@example.test')
      await page.locator('select[name=student_id]').selectOption(student.id)
      await page.getByRole('button', { name: 'Liberar acesso' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Confirmar', exact: true }).click()
      await page
        .getByText('Acesso liberado. O usuário pode solicitar o código pelo e-mail cadastrado.')
        .waitFor()
      assert.equal(
        calls.find((c) => c.path.endsWith('/functions/v1/admin-users')).body.student_id,
        student.id,
      )
      await page.getByRole('button', { name: 'Abrir menu' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Financeiro' }).click()
      await page.getByRole('button', { name: 'Consultar período' }).click()
      await page.getByText('Taxa contratual (1,5%)', { exact: true }).waitFor()
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.locator('.admin-sidebar').getByRole('button', { name: 'Visão geral' }).click()
      await page.getByText('Alunos ativos', { exact: true }).waitFor()
      assert.equal(
        await page.locator('.admin-sidebar [aria-current=page]').innerText(),
        'Visão geral',
      )
      await page.screenshot({ path: 'output/screenshots/gestao-desktop.png', fullPage: true })
    }
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        `Overflow em ${role} a ${width}px`,
      )
    }
    assert.deepEqual(errors, [])
    await page.getByRole('button', { name: 'Sair', exact: true }).filter({ visible: true }).click()
    await page.getByRole('button', { name: 'Receber código de acesso' }).waitFor()
    await context.close()
    console.log(`Fluxo conectado (${role}) validado com API simulada.`)
  }
} finally {
  await browser?.close()
  server.kill()
}
