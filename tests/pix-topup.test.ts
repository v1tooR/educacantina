import test from 'node:test'
import assert from 'node:assert/strict'
import { AsaasApiError, createAsaasClient } from '../supabase/functions/_shared/asaas.ts'
import { createPixHandler, type PixDependencies } from '../supabase/functions/pix-topup/handler.ts'

const studentId = '00000000-0000-4000-8000-000000000001'
const requestKey = '00000000-0000-4000-8000-000000000002'
const reference = `cantina-topup:${requestKey}`
const charge = {
  id: 'pay_cantina',
  customer: 'cus_escola',
  externalReference: reference,
  billingType: 'PIX',
  value: 20,
}
const issue = {
  reference,
  shouldIssue: true,
  customerId: charge.customer,
  amountCents: 2000,
  state: 'issuing' as const,
  topupId: null,
  paymentId: null,
  paymentStatus: null,
}
const code = {
  encodedImage: 'a'.repeat(64),
  payload: 'codigo-copia-e-cola',
  expirationDate: '2027-01-02 23:59:59',
}

function configuration(overrides: Partial<PixDependencies> = {}): PixDependencies {
  return {
    environment: 'sandbox',
    ready: true,
    dueDate: () => '2027-01-01',
    userId: async () => studentId,
    begin: async () => issue,
    link: async () => requestKey,
    reject: async () => {},
    create: async () => charge,
    find: async () => ({ data: [charge], hasMore: false }),
    code: async () => code,
    ...overrides,
  }
}

function request(token = 'Bearer test') {
  return new Request('https://cantina.example/pix', {
    method: 'POST',
    headers: { Authorization: token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ studentId, requestKey, amountCents: 2000 }),
  })
}

test('emissão autentica, usa o Pix da mesma conta e retorna só os dados do pagamento', async () => {
  let issued = 0
  const handler = createPixHandler(
    configuration({
      userId: async (token) => (token === 'test' ? studentId : null),
      create: async (args) => {
        issued += 1
        assert.equal(args.customerId, 'cus_escola')
        return charge
      },
    }),
  )
  assert.equal((await handler(request('Bearer invalid'))).status, 401)
  assert.equal(issued, 0)
  assert.deepEqual(await (await handler(request())).json(), {
    environment: 'sandbox',
    amountCents: 2000,
    status: 'pending',
    topupId: requestKey,
    ...code,
  })
  assert.equal(issued, 1)
})

test('recupera uma cobrança de resposta perdida sem repetir a emissão', async () => {
  let issued = 0
  let linked = 0
  let first = true
  const handler = createPixHandler(
    configuration({
      begin: async () => {
        const intent = { ...issue, shouldIssue: first }
        first = false
        return intent
      },
      create: async () => {
        issued += 1
        throw new Error('timeout após emissão')
      },
      find: async (query) => {
        assert.equal(query, reference)
        return { data: [charge], hasMore: false }
      },
      link: async (ref, recovered) => {
        assert.equal(ref, reference)
        assert.equal(recovered.id, 'pay_cantina')
        linked += 1
        return requestKey
      },
    }),
  )
  assert.equal((await (await handler(request())).json()).status, 'issuing')
  assert.equal((await (await handler(request())).json()).status, 'pending')
  assert.equal(issued, 1)
  assert.equal(linked, 1)
})

test('divergência não vincula cobrança e rejeição definitiva libera nova intenção', async () => {
  let rejected = 0
  const divergent = createPixHandler(
    configuration({
      create: async () => ({ ...charge, value: 21 }),
      link: async () => assert.fail(),
    }),
  )
  assert.equal((await (await divergent(request())).json()).status, 'issuing')
  const rejectedHandler = createPixHandler(
    configuration({
      create: async () => {
        throw new AsaasApiError(400)
      },
      reject: async () => {
        rejected += 1
      },
    }),
  )
  assert.equal((await (await rejectedHandler(request())).json()).status, 'rejected')
  assert.equal(rejected, 1)
})

test('cliente Asaas usa sandbox e Pix com referência dedicada', async () => {
  assert.throws(() => createAsaasClient('sandbox', '$aact_prod_teste'))
  const client = createAsaasClient('sandbox', '$aact_hmlg_teste', async (url, options) => {
    assert.equal(url, 'https://api-sandbox.asaas.com/v3/payments')
    assert.equal(options?.method, 'POST')
    const body = JSON.parse(String(options?.body))
    assert.equal(body.externalReference, reference)
    assert.equal(body.billingType, 'PIX')
    assert.equal(body.value, 20)
    return Response.json(charge)
  })
  await client.createPix({
    customerId: 'cus_escola',
    amountCents: 2000,
    reference,
    dueDate: '2027-01-01',
  })
})
