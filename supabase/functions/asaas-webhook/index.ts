import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { createWebhookHandler } from './handler.ts'

const url = Deno.env.get('SUPABASE_URL') ?? ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const token = Deno.env.get('ASAAS_WEBHOOK_TOKEN') ?? ''

if (!url || !serviceKey) {
  Deno.serve(() => new Response('Backend não configurado.', { status: 503 }))
} else {
  const client = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  Deno.serve(createWebhookHandler({
    token,
    async received(input) {
      const { data, error } = await client.rpc('process_payment_received', {
        p_event_id: input.eventId, p_payment_id: input.paymentId,
        p_gross_cents: input.grossCents, p_net_cents: input.netCents,
      })
      if (error) throw error
      return data
    },
    async record(input) {
      const { error } = await client.rpc('record_payment_event', {
        p_event_id: input.eventId, p_event_type: input.eventType,
        p_payment_id: input.paymentId, p_freeze: input.freeze,
      })
      if (error) throw error
    },
  }))
}
