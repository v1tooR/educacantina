import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { asaasEnvironment, createAsaasClient, toCents } from '../_shared/asaas.ts'
import { createPixHandler, type Intent } from './handler.ts'

const url = Deno.env.get('SUPABASE_URL') ?? ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const environment = asaasEnvironment(Deno.env.get('ASAAS_ENVIRONMENT')?.trim())
const key = Deno.env.get('ASAAS_API_KEY')?.trim()
const api = key ? createAsaasClient(environment, key) : undefined

function dueDate() {
  const configured = Number(Deno.env.get('ASAAS_PAYMENT_DUE_DAYS') ?? '1')
  const days = Number.isInteger(configured) && configured >= 1 && configured <= 30 ? configured : 1
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() + days * 86400000))
}

if (!url || !serviceKey) {
  Deno.serve(() => new Response('Backend não configurado.', { status: 503 }))
} else {
  const client = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const call = async (name: string, args: Record<string, unknown>) => {
    const { data, error } = await client.rpc(name, args)
    if (error) throw new Error(error.message)
    return data
  }

  Deno.serve(
    createPixHandler({
      environment,
      dueDate,
      ready: !!api && (Deno.env.get('ASAAS_WEBHOOK_TOKEN')?.length ?? 0) >= 32,
      async userId(token) {
        const { data, error } = await client.auth.getUser(token)
        return error ? null : (data.user?.id ?? null)
      },
      async begin(guardianId, input) {
        return (await call('begin_pix_topup', {
          p_guardian_id: guardianId,
          p_student_id: input.studentId,
          p_amount_cents: input.amountCents,
          p_request_key: input.requestKey,
          p_environment: environment,
        })) as Intent
      },
      async link(reference, charge) {
        const id = await call('link_pix_topup', {
          p_reference: reference,
          p_environment: environment,
          p_payment_id: charge.id,
          p_customer_id: charge.customer,
          p_amount_cents: toCents(charge.value),
        })
        if (typeof id !== 'string') throw new Error('Intenção de recarga não encontrada.')
        return id
      },
      async reject(reference) {
        await call('reject_pix_topup', { p_reference: reference, p_environment: environment })
      },
      create: (input) => api!.createPix(input),
      find: (reference) => api!.findPix(reference),
      code: (paymentId) => api!.readCode(paymentId),
    }),
  )
}
