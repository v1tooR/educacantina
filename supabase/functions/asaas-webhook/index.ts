import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { asaasEnvironment, toCents } from '../_shared/asaas.ts'
import { createWebhookHandler } from './handler.ts'

const url = Deno.env.get('SUPABASE_URL') ?? ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const token = Deno.env.get('ASAAS_WEBHOOK_TOKEN') ?? ''
const environment = asaasEnvironment(Deno.env.get('ASAAS_ENVIRONMENT')?.trim())

if (!url || !serviceKey) {
  Deno.serve(() => new Response('Backend não configurado.', { status: 503 }))
} else {
  const client = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  Deno.serve(
    createWebhookHandler({
      token,
      async matches(payment) {
        // A conta também recebe as cobranças de matrícula. Só processamos recargas da cantina.
        const { data: known, error: lookupError } = await client.rpc('is_pix_topup', {
          p_payment_id: payment.id,
          p_environment: environment,
        })
        if (lookupError) throw lookupError
        if (known) return true
        if (
          typeof payment.externalReference === 'string' &&
          payment.externalReference.startsWith('cantina-topup:') &&
          payment.billingType === 'PIX'
        ) {
          const { data, error } = await client.rpc('link_pix_topup', {
            p_reference: payment.externalReference,
            p_environment: environment,
            p_payment_id: payment.id,
            p_customer_id: payment.customer ?? null,
            p_amount_cents: toCents(payment.value),
          })
          if (error) throw error
          return !!data
        }
        return false
      },
      async received(input) {
        const { data, error } = await client.rpc('process_payment_received', {
          p_event_id: input.eventId,
          p_payment_id: input.paymentId,
          p_gross_cents: input.grossCents,
          p_net_cents: input.netCents,
        })
        if (error) throw error
        return data
      },
      async record(input) {
        const { error } = await client.rpc('record_payment_event', {
          p_event_id: input.eventId,
          p_event_type: input.eventType,
          p_payment_id: input.paymentId,
          p_freeze: input.freeze,
        })
        if (error) throw error
      },
    }),
  )
}
