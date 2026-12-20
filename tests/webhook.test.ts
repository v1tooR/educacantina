import test from 'node:test'
import assert from 'node:assert/strict'
import { createWebhookHandler, toCents } from '../supabase/functions/asaas-webhook/handler.ts'

const token = 'test-token-with-at-least-32-characters'
const payload = {
  id: 'evt_1',
  event: 'PAYMENT_RECEIVED',
  payment: { id: 'pay_1', billingType: 'PIX', status: 'RECEIVED', value: 100, netValue: 98.01 },
}
function request(body: unknown, secret = token) {
  return new Request('http://localhost/webhook', {
    method: 'POST',
    headers: { 'asaas-access-token': secret },
    body: JSON.stringify(body),
  })
}

test('webhook autentica antes de qualquer crédito e confirma o bruto integral', async () => {
  const calls: unknown[] = []
  const handler = createWebhookHandler({
    token,
    received: async (p) => {
      calls.push(p)
    },
    record: async (p) => {
      calls.push(p)
    },
  })
  assert.equal((await handler(request(payload, 'wrong'))).status, 401)
  assert.equal(calls.length, 0)
  assert.equal((await handler(request(payload))).status, 200)
  assert.deepEqual(calls, [
    { eventId: 'evt_1', paymentId: 'pay_1', grossCents: 10000, netCents: 9801 },
  ])
})
test('PAYMENT_CONFIRMED não credita Pix; estorno entra em conferência', async () => {
  const recorded: unknown[] = []
  const handler = createWebhookHandler({
    token,
    received: async () => assert.fail('não deve creditar'),
    record: async (p) => {
      recorded.push(p)
    },
  })
  await handler(request({ ...payload, event: 'PAYMENT_CONFIRMED' }))
  await handler(request({ ...payload, event: 'PAYMENT_REFUNDED' }))
  assert.deepEqual(recorded, [
    { eventId: 'evt_1', eventType: 'PAYMENT_CONFIRMED', paymentId: 'pay_1', freeze: false },
    { eventId: 'evt_1', eventType: 'PAYMENT_REFUNDED', paymentId: 'pay_1', freeze: true },
  ])
})
test('falha de banco é retryable; rejeita payload, estado e precisão inválidos', async () => {
  const handler = createWebhookHandler({
    token,
    received: async () => {
      throw new Error('db failure')
    },
    record: async () => {},
  })
  assert.equal((await handler(request(payload))).status, 503)
  assert.equal((await handler(request(null))).status, 400)
  assert.equal((await handler(request({ ...payload, payment: null }))).status, 400)
  assert.equal(
    (await handler(request({ ...payload, payment: { ...payload.payment, status: 'CONFIRMED' } })))
      .status,
    422,
  )
  assert.equal(
    (await handler(request({ ...payload, payment: { ...payload.payment, value: 1.001 } }))).status,
    422,
  )
  assert.equal((await handler(request({ id: 'a'.repeat(66000), event: 'X' }))).status, 413)
  assert.equal(toCents(0.29), 29)
  assert.throws(() => toCents(NaN))
  assert.throws(() => toCents(-1))
  assert.throws(() => toCents('100'))
})

test('a conta compartilhada ignora pagamentos da matrícula e processa a recarga da cantina', async () => {
  const visited: string[] = []
  const handler = createWebhookHandler({
    token,
    matches: async (payment) => payment.externalReference === 'cantina-topup:fixture',
    received: async ({ paymentId }) => {
      visited.push(paymentId)
    },
    record: async () => assert.fail(),
  })
  const legacy = {
    ...payload,
    payment: { ...payload.payment, billingType: 'BOLETO', externalReference: 'matricula-fixture' },
  }
  assert.equal((await handler(request(legacy))).status, 200)
  assert.deepEqual(visited, [])
  assert.equal(
    (
      await handler(
        request({
          ...payload,
          payment: { ...payload.payment, externalReference: 'cantina-topup:fixture' },
        }),
      )
    ).status,
    200,
  )
  assert.deepEqual(visited, ['pay_1'])
})
