import type { CantinaState, Order, OrderStatus, Role } from './model.ts'

export function normalizeSearch(text: string): string {
  return text.trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR')
}

export function credit(cents: number): string {
  if (!Number.isSafeInteger(cents)) throw new Error('Valor monetário inválido.')
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(cents / 100)
}
export function reais(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
}
export function schoolDate(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}
export function dateLabel(date: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`))
}
export function spentOn(state: CantinaState, studentId: string, date: string): number {
  return state.orders
    .filter((o) => o.studentId === studentId && o.date === date && o.status !== 'cancelled')
    .reduce((sum, o) => sum + o.totalCents, 0)
}
export interface Checkout {
  studentId: string
  items: { productId: string; quantity: number }[]
  channel: 'preorder' | 'pos'
  slotId: string | null
  idempotencyKey: string
}
// Motor exclusivo da demonstração. A autoridade financeira real é a transação SQL.
export function checkout(state: CantinaState, input: Checkout, now = new Date()): CantinaState {
  const fingerprint = JSON.stringify({
    ...input,
    idempotencyKey: undefined,
    items: [...input.items].sort((a, b) => a.productId.localeCompare(b.productId)),
  })
  const existing = state.orders.find((o) => o.idempotencyKey === input.idempotencyKey)
  if (existing) {
    if (existing.fingerprint !== fingerprint)
      throw new Error('Esta confirmação já foi usada para outro pedido.')
    return state
  }
  const student = state.students.find((s) => s.id === input.studentId)
  if (!student || !input.idempotencyKey) throw new Error('Selecione o aluno antes de confirmar.')
  if (student.spendingBlocked) throw new Error('As compras deste aluno estão bloqueadas.')
  if (
    !input.items.length ||
    input.items.length > 30 ||
    new Set(input.items.map((i) => i.productId)).size !== input.items.length
  )
    throw new Error('Revise os itens do pedido.')
  const items = input.items.map((item) => {
    const product = state.products.find((p) => p.id === item.productId)
    if (
      !product?.active ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 20
    )
      throw new Error('Produto ou quantidade indisponível.')
    if (student.blockedProductIds.includes(product.id))
      throw new Error(`${product.name} está bloqueado para ${student.name.split(' ')[0]}.`)
    if (product.stock < item.quantity)
      throw new Error(`Não há estoque suficiente de ${product.name}.`)
    return {
      productId: product.id,
      name: product.name,
      quantity: item.quantity,
      priceCents: product.priceCents,
    }
  })
  const totalCents = items.reduce((sum, i) => sum + i.priceCents * i.quantity, 0)
  if (totalCents > student.balanceCents)
    throw new Error('Saldo insuficiente. Faça uma recarga antes de confirmar.')
  const slot = state.slots.find((s) => s.id === input.slotId)
  if (
    input.channel === 'preorder' &&
    (!slot ||
      now.getTime() >= Date.parse(slot.cutoff) ||
      slot.reserved >= slot.capacity ||
      slot.date < schoolDate(now))
  )
    throw new Error('Este intervalo está encerrado ou sem vagas. Escolha outro horário.')
  const date = input.channel === 'preorder' ? slot!.date : schoolDate(now)
  if (
    student.dailyLimitCents !== null &&
    spentOn(state, student.id, date) + totalCents > student.dailyLimitCents
  )
    throw new Error('O pedido ultrapassa o limite diário deste aluno para a data escolhida.')
  const id = crypto.randomUUID()
  const order: Order = {
    id,
    code: Math.max(4800, ...state.orders.map((o) => o.code)) + 1,
    studentId: student.id,
    date,
    slotId: input.channel === 'preorder' ? input.slotId : null,
    channel: input.channel,
    status: input.channel === 'pos' ? 'delivered' : 'confirmed',
    items,
    totalCents,
    createdAt: now.toISOString(),
    idempotencyKey: input.idempotencyKey,
    fingerprint,
  }
  return {
    ...state,
    students: state.students.map((s) =>
      s.id === student.id ? { ...s, balanceCents: s.balanceCents - totalCents } : s,
    ),
    products: state.products.map((p) => ({
      ...p,
      stock: p.stock - (items.find((i) => i.productId === p.id)?.quantity ?? 0),
    })),
    slots: state.slots.map((s) => (s.id === order.slotId ? { ...s, reserved: s.reserved + 1 } : s)),
    orders: [order, ...state.orders],
    movements: [
      {
        id: crypto.randomUUID(),
        studentId: student.id,
        kind: 'purchase',
        amountCents: -totalCents,
        label: `Pedido #${order.code}`,
        createdAt: now.toISOString(),
        referenceId: id,
      },
      ...state.movements,
    ],
  }
}
export function canTransition(from: OrderStatus, to: OrderStatus, role: Role): boolean {
  if (from === to) return true
  if (to === 'cancelled') return role === 'admin' && from === 'confirmed'
  if ((from === 'confirmed' && to === 'preparing') || (from === 'preparing' && to === 'ready'))
    return role === 'kitchen' || role === 'admin'
  if (from === 'ready' && to === 'delivered') return role === 'cashier' || role === 'admin'
  return false
}
export function transition(
  state: CantinaState,
  orderId: string,
  status: OrderStatus,
  role: Role,
): CantinaState {
  const order = state.orders.find((o) => o.id === orderId)
  if (!order || !canTransition(order.status, status, role))
    throw new Error('Esta alteração não é permitida para o pedido.')
  if (order.status === status) return state
  if (status !== 'cancelled')
    return { ...state, orders: state.orders.map((o) => (o.id === orderId ? { ...o, status } : o)) }
  return {
    ...state,
    orders: state.orders.map((o) => (o.id === orderId ? { ...o, status } : o)),
    students: state.students.map((s) =>
      s.id === order.studentId ? { ...s, balanceCents: s.balanceCents + order.totalCents } : s,
    ),
    products: state.products.map((p) => ({
      ...p,
      stock: p.stock + (order.items.find((i) => i.productId === p.id)?.quantity ?? 0),
    })),
    slots: state.slots.map((s) => (s.id === order.slotId ? { ...s, reserved: s.reserved - 1 } : s)),
    movements: [
      {
        id: crypto.randomUUID(),
        studentId: order.studentId,
        kind: 'reversal',
        amountCents: order.totalCents,
        label: `Devolução do pedido #${order.code}`,
        createdAt: new Date().toISOString(),
        referenceId: order.id,
      },
      ...state.movements,
    ],
  }
}
// A taxa é apurada sobre a base líquida mensal, com arredondamento ao final.
export function operationalFee(netCents: number): number {
  if (!Number.isSafeInteger(netCents) || netCents < 0) throw new Error('Base líquida inválida.')
  return Number((BigInt(netCents) * 15n + 500n) / 1000n)
}
