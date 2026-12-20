import { toCents } from '../_shared/asaas.ts'
export { toCents } from '../_shared/asaas.ts'

export interface PaymentEvent {
  id: string
  event: string
  payment?: {
    id?: string
    billingType?: string
    status?: string
    value?: number
    netValue?: number
    customer?: string
    externalReference?: string
  }
}
export interface WebhookDependencies {
  token: string
  matches?: (payment: NonNullable<PaymentEvent['payment']>) => Promise<boolean>
  received: (input: {
    eventId: string
    paymentId: string
    grossCents: number
    netCents: number
  }) => Promise<unknown>
  record: (input: {
    eventId: string
    eventType: string
    paymentId: string | null
    freeze: boolean
  }) => Promise<unknown>
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}
async function equalTokens(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder()
  const [first, second] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ])
  const left = new Uint8Array(first),
    right = new Uint8Array(second)
  let diff = 0
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i]
  return diff === 0
}
const reviewEvents = new Set([
  'PAYMENT_REFUNDED',
  'PAYMENT_PARTIALLY_REFUNDED',
  'PAYMENT_REFUND_IN_PROGRESS',
  'PAYMENT_CHARGEBACK_REQUESTED',
  'PAYMENT_CHARGEBACK_DISPUTE',
  'PAYMENT_AWAITING_CHARGEBACK_REVERSAL',
  'PAYMENT_DELETED',
])
export function createWebhookHandler(deps: WebhookDependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return json({ error: 'Método inválido.' }, 405)
    if (deps.token.length < 32) return json({ error: 'Webhook não configurado.' }, 503)
    const token = request.headers.get('asaas-access-token') ?? ''
    if (token.length > 512 || !(await equalTokens(token, deps.token)))
      return json({ error: 'Não autorizado.' }, 401)
    // Limita o stream, inclusive quando Content-Length não é fornecido.
    const reader = request.body?.getReader()
    if (!reader) return json({ error: 'Evento ausente.' }, 400)
    let size = 0
    const chunks: Uint8Array[] = []
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 65536) {
        await reader.cancel()
        return json({ error: 'Evento muito grande.' }, 413)
      }
      chunks.push(value)
    }
    let event: PaymentEvent
    try {
      const bytes = new Uint8Array(size)
      let offset = 0
      for (const chunk of chunks) {
        bytes.set(chunk, offset)
        offset += chunk.length
      }
      event = JSON.parse(new TextDecoder().decode(bytes))
      if (
        !event ||
        typeof event.id !== 'string' ||
        !event.id.trim() ||
        event.id.length > 200 ||
        typeof event.event !== 'string' ||
        !event.event.trim() ||
        event.event.length > 120
      )
        throw new Error()
      if (
        event.payment !== undefined &&
        (!event.payment ||
          typeof event.payment !== 'object' ||
          typeof event.payment.id !== 'string' ||
          !event.payment.id ||
          event.payment.id.length > 200)
      )
        throw new Error()
    } catch {
      return json({ error: 'Evento inválido.' }, 400)
    }
    try {
      if (deps.matches && (!event.payment || !(await deps.matches(event.payment))))
        return json({ received: true })
      if (event.event === 'PAYMENT_RECEIVED') {
        const payment = event.payment
        if (!payment || payment.billingType !== 'PIX' || payment.status !== 'RECEIVED')
          return json({ error: 'Estado de pagamento incompatível.' }, 422)
        let grossCents: number, netCents: number
        try {
          grossCents = toCents(payment.value)
          netCents = toCents(payment.netValue)
          if (grossCents <= 0 || netCents > grossCents) throw new Error()
        } catch {
          return json({ error: 'Valores de pagamento inválidos.' }, 422)
        }
        await deps.received({ eventId: event.id, paymentId: payment.id!, grossCents, netCents })
      } else {
        await deps.record({
          eventId: event.id,
          eventType: event.event,
          paymentId: event.payment?.id ?? null,
          freeze: reviewEvents.has(event.event),
        })
      }
      return json({ received: true })
    } catch {
      // Falha de persistência/conciliação retorna erro para o Asaas tentar novamente.
      // Não registrar payload, credenciais ou dados pessoais nos logs.
      return json({ error: 'Evento não conciliado. Tente novamente.' }, 503)
    }
  }
}
