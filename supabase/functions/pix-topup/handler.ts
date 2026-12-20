import {
  AsaasApiError,
  toCents,
  type AsaasEnvironment,
  type PixCharge,
  type PixCode,
} from '../_shared/asaas.ts'

export type Intent = {
  reference: string
  shouldIssue: boolean
  customerId: string
  amountCents: number
  state: 'issuing' | 'linked' | 'rejected'
  topupId: string | null
  paymentId: string | null
  paymentStatus: 'pending' | 'confirmed' | 'review_required' | 'refunded' | null
}

type RequestInput = { studentId: string; amountCents: number; requestKey: string }

export type PixDependencies = {
  environment: AsaasEnvironment
  dueDate: () => string
  ready: boolean
  userId: (token: string) => Promise<string | null>
  begin: (userId: string, input: RequestInput) => Promise<Intent>
  link: (reference: string, charge: PixCharge) => Promise<string>
  reject: (reference: string) => Promise<void>
  create: (input: {
    reference: string
    customerId: string
    amountCents: number
    dueDate: string
  }) => Promise<PixCharge>
  find: (reference: string) => Promise<{ data: PixCharge[]; hasMore: boolean }>
  code: (paymentId: string) => Promise<PixCode>
}

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json',
}
const rejectedStatuses = new Set([400, 401, 403, 404, 405, 422])
const setupErrors = new Set([
  'Recargas temporariamente suspensas.',
  'Cadastro de pagamento pendente.',
  'Recarga real indisponível para carteira de teste.',
  'Pix de teste disponível apenas para carteira de homologação.',
  'Chave de recarga reutilizada com dados diferentes.',
])

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: cors })
}

export function createPixHandler(deps: PixDependencies) {
  return async (request: Request) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (request.method !== 'POST') return json({ error: 'Método inválido.' }, 405)
    const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
    if (!token || token.length > 8192)
      return json({ error: 'Entre na sua conta para continuar.' }, 401)
    try {
      const userId = await deps.userId(token)
      if (!userId) return json({ error: 'Entre na sua conta para continuar.' }, 401)
      if (!deps.ready)
        return json({ status: 'unavailable', message: 'Recarga por Pix ainda indisponível.' })

      const input = (await request.json().catch(() => null)) as RequestInput | null
      if (
        !input ||
        typeof input.studentId !== 'string' ||
        !uuid.test(input.studentId) ||
        typeof input.requestKey !== 'string' ||
        !uuid.test(input.requestKey) ||
        !Number.isInteger(input.amountCents) ||
        input.amountCents < 1000 ||
        input.amountCents > 20000
      ) {
        return json({ status: 'rejected', message: 'Informe um valor de R$ 10 a R$ 200.' })
      }

      const intent = await deps.begin(userId, input)
      const display = { environment: deps.environment, amountCents: intent.amountCents }
      if (intent.state === 'rejected')
        return json({
          ...display,
          status: 'rejected',
          message: 'O Asaas recusou a emissão. Tente novamente.',
        })
      if (intent.paymentStatus && intent.paymentStatus !== 'pending') {
        return json({ ...display, status: intent.paymentStatus, topupId: intent.topupId })
      }

      let paymentId = intent.paymentId
      let topupId = intent.topupId
      if (!paymentId) {
        let charge: PixCharge | undefined
        if (intent.shouldIssue) {
          try {
            charge = await deps.create({ ...intent, dueDate: deps.dueDate() })
          } catch (error) {
            if (error instanceof AsaasApiError && rejectedStatuses.has(error.status)) {
              await deps.reject(intent.reference)
              return json({
                ...display,
                status: 'rejected',
                message: 'O Asaas recusou a emissão. Tente novamente.',
              })
            }
            throw error
          }
        } else {
          // Uma resposta perdida pode esconder uma cobrança criada. Consulte pela referência sem repetir o POST.
          const matches = await deps.find(intent.reference)
          if (matches.hasMore || matches.data.length > 1)
            throw new Error('Referência com múltiplas cobranças.')
          charge = matches.data[0]
          if (!charge)
            return json({
              ...display,
              status: 'issuing',
              message: 'Aguardando emissão do Pix. Consulte novamente.',
            })
        }

        if (
          charge.externalReference !== intent.reference ||
          charge.customer !== intent.customerId ||
          charge.billingType !== 'PIX' ||
          toCents(charge.value) !== intent.amountCents
        ) {
          throw new Error('Dados da cobrança divergentes.')
        }
        topupId = await deps.link(intent.reference, charge)
        paymentId = charge.id
      }
      const code = await deps.code(paymentId)
      if (
        typeof code.encodedImage !== 'string' ||
        !/^[A-Za-z0-9+/=]{32,200000}$/.test(code.encodedImage) ||
        typeof code.payload !== 'string' ||
        code.payload.length < 10 ||
        code.payload.length > 2000
      ) {
        throw new Error('Pix retornado sem código válido.')
      }
      return json({
        ...display,
        status: 'pending',
        topupId,
        encodedImage: code.encodedImage,
        payload: code.payload,
        expirationDate: code.expirationDate,
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      if (message === 'Vínculo não autorizado.') return json({ status: 'unavailable', message })
      if (setupErrors.has(message)) return json({ status: 'unavailable', message })
      return json({
        status: 'issuing',
        message: 'A emissão ainda não foi confirmada. Consulte novamente.',
      })
    }
  }
}
