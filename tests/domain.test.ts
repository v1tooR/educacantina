import test from 'node:test'
import assert from 'node:assert/strict'
import { createDemo } from '../src/demo/seed.ts'
import { checkout, operationalFee, schoolDate, transition } from '../src/domain/rules.ts'

const now = new Date('2026-12-10T13:00:00Z')
const input = {
  studentId: 'theo',
  items: [
    { productId: 'bread', quantity: 1 },
    { productId: 'juice', quantity: 1 },
  ],
  channel: 'preorder' as const,
  slotId: 'morning',
  idempotencyKey: 'one',
}

test('pedido antecipa débito, reserva estoque e conta limite na retirada', () => {
  const before = createDemo(now)
  const after = checkout(before, input, now)
  assert.equal(after.students[0].balanceCents, 6900)
  assert.equal(after.products[0].stock, 41)
  assert.equal(after.slots[0].reserved, 1)
  assert.equal(after.orders[0].date, '2026-12-11')
  assert.equal(before.students[0].balanceCents, 8000)
  assert.equal(checkout(after, input, now), after)
  assert.throws(
    () => checkout(after, { ...input, items: [{ productId: 'cake', quantity: 1 }] }, now),
    /outro pedido/,
  )
})
test('saldo, restrições, quantidade, capacidade, estoque e cutoff bloqueiam sem mutação', () => {
  const state = createDemo(now)
  assert.throws(
    () =>
      checkout(
        state,
        { ...input, studentId: 'alice', items: [{ productId: 'sandwich', quantity: 2 }] },
        now,
      ),
    /Saldo insuficiente/,
  )
  assert.throws(
    () => checkout(state, { ...input, items: [{ productId: 'soda', quantity: 1 }] }, now),
    /bloqueado/,
  )
  assert.throws(
    () => checkout(state, { ...input, items: [{ productId: 'bread', quantity: -1 }] }, now),
    /quantidade/,
  )
  assert.throws(
    () =>
      checkout(
        { ...state, slots: state.slots.map((s) => ({ ...s, reserved: s.capacity })) },
        input,
        now,
      ),
    /sem vagas/,
  )
  assert.throws(
    () =>
      checkout({ ...state, products: state.products.map((p) => ({ ...p, stock: 0 })) }, input, now),
    /estoque/,
  )
  assert.throws(() => checkout(state, input, new Date(state.slots[0].cutoff)), /encerrado/)
  assert.equal(state.orders.length, 0)
})
test('limite diário soma pedidos futuros e cancelamento devolve uma única vez', () => {
  const state = checkout(createDemo(now), input, now)
  assert.throws(
    () =>
      checkout(
        state,
        { ...input, idempotencyKey: 'two', items: [{ productId: 'sandwich', quantity: 2 }] },
        now,
      ),
    /limite diário/,
  )
  const reversed = transition(state, state.orders[0].id, 'cancelled', 'admin')
  assert.equal(reversed.students[0].balanceCents, 8000)
  assert.equal(reversed.products[0].stock, 42)
  assert.equal(reversed.slots[0].reserved, 0)
  assert.equal(transition(reversed, reversed.orders[0].id, 'cancelled', 'admin'), reversed)
})
test('preparo e retirada exigem papéis e ordem de estados', () => {
  const state = checkout(createDemo(now), input, now)
  const id = state.orders[0].id
  assert.throws(() => transition(state, id, 'delivered', 'cashier'), /não é permitida/)
  assert.throws(() => transition(state, id, 'preparing', 'guardian'), /não é permitida/)
  const preparing = transition(state, id, 'preparing', 'kitchen')
  const ready = transition(preparing, id, 'ready', 'kitchen')
  assert.throws(() => transition(ready, id, 'delivered', 'kitchen'), /não é permitida/)
  const delivered = transition(ready, id, 'delivered', 'cashier')
  assert.equal(transition(delivered, id, 'delivered', 'cashier'), delivered)
  assert.throws(() => transition(delivered, id, 'cancelled', 'admin'), /não é permitida/)
})
test('taxa de 1,5% usa centavos e data da escola usa São Paulo', () => {
  assert.equal(operationalFee(9801), 147)
  assert.equal(operationalFee(0), 0)
  assert.equal(operationalFee(100), 2)
  assert.throws(() => operationalFee(-1))
  assert.equal(schoolDate(new Date('2026-12-11T01:00:00Z')), '2026-12-10')
})
