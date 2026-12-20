export type AsaasEnvironment = 'sandbox' | 'production'

export type PixCharge = {
  id: string
  customer: string
  billingType: string
  externalReference: string | null
  value: number
}

export type PixCode = { encodedImage: string; payload: string; expirationDate: string }

export function toCents(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100000)
    throw new Error('Valor inválido.')
  const cents = Math.round(value * 100)
  if (Math.abs(value * 100 - cents) > 0.000001) throw new Error('Precisão inválida.')
  return cents
}

export class AsaasApiError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`Asaas HTTP ${status}`)
    this.status = status
  }
}

export function asaasEnvironment(value = 'sandbox'): AsaasEnvironment {
  if (value !== 'sandbox' && value !== 'production') throw new Error('Ambiente Asaas inválido.')
  return value
}

export function createAsaasClient(environment: AsaasEnvironment, key: string, request = fetch) {
  // Mesma separação de ambientes e autenticação do portal Educa Baby e Kids.
  const expectedPrefix = environment === 'sandbox' ? '$aact_hmlg_' : '$aact_prod_'
  if (!key.startsWith(expectedPrefix)) throw new Error('Chave Asaas ausente ou de outro ambiente.')
  const baseUrl =
    environment === 'sandbox' ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3'

  async function call<T>(path: string, body?: Record<string, unknown>): Promise<T> {
    const response = await request(baseUrl + path, {
      redirect: 'error',
      method: body ? 'POST' : 'GET',
      signal: AbortSignal.timeout(12000),
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': `CantinaEduca/1.0 (${environment})`,
        access_token: key,
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!response.ok) throw new AsaasApiError(response.status)
    return (await response.json()) as T
  }

  return {
    readCustomer: (customerId: string) =>
      call<{ id: string; email: string | null; deleted?: boolean }>(
        `/customers/${encodeURIComponent(customerId)}`,
      ),
    createPix: (input: {
      customerId: string
      amountCents: number
      reference: string
      dueDate: string
    }) =>
      call<PixCharge>('/payments', {
        customer: input.customerId,
        billingType: 'PIX',
        value: input.amountCents / 100,
        dueDate: input.dueDate,
        description: 'Recarga Cantina Educa',
        externalReference: input.reference,
      }),
    findPix: (reference: string) =>
      call<{ data: PixCharge[]; hasMore: boolean }>(
        `/payments?externalReference=${encodeURIComponent(reference)}&limit=2`,
      ),
    readCode: (paymentId: string) =>
      call<PixCode>(`/payments/${encodeURIComponent(paymentId)}/pixQrCode`),
  }
}
