import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { asaasEnvironment, createAsaasClient } from '../_shared/asaas.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
}
const roles = ['guardian', 'cashier', 'kitchen', 'admin']
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

Deno.serve(async (request) => {
  const reply = (data: object, status = 200) => Response.json(data, { status, headers: cors })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (request.method !== 'POST') return reply({ error: 'Método inválido.' }, 405)
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return reply({ error: 'Acesso necessário.' }, 401)

  const client = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  )
  const { data: identity, error: identityError } = await client.auth.getUser(token)
  if (identityError || !identity.user?.email_confirmed_at)
    return reply({ error: 'Acesso necessário.' }, 401)
  const actor = identity.user.id
  const permission = await client.rpc('cantina_service_access', {
    p_action: 'authorize_admin',
    p_input: { actor },
  })
  if (permission.error || permission.data !== true)
    return reply({ error: 'Acesso administrativo obrigatório.' }, 403)

  try {
    const input = await request.json()
    if (input.action === 'link_payer') {
      const profileId = input.profile_id
      const customerId = typeof input.customer_id === 'string' ? input.customer_id.trim() : ''
      if (
        typeof profileId !== 'string' ||
        !uuid.test(profileId) ||
        !/^cus_[a-zA-Z0-9_-]{1,120}$/.test(customerId)
      )
        return reply({ error: 'Identificador do pagador inválido.' }, 400)
      const guardian = await client.auth.admin.getUserById(profileId)
      if (guardian.error || !guardian.data.user?.email_confirmed_at || !guardian.data.user.email)
        return reply({ error: 'O responsável deve confirmar seu e-mail.' }, 409)
      const key = Deno.env.get('ASAAS_API_KEY')?.trim()
      if (!key)
        return reply(
          { error: 'Configure a credencial Asaas na cantina antes de verificar pagadores.' },
          503,
        )
      const environment = asaasEnvironment(Deno.env.get('ASAAS_ENVIRONMENT')?.trim())
      const customer = await createAsaasClient(environment, key).readCustomer(customerId)
      const email = guardian.data.user.email.toLowerCase()
      if (
        customer.deleted ||
        customer.id !== customerId ||
        customer.email?.trim().toLowerCase() !== email
      )
        return reply(
          {
            error: 'O e-mail do pagador Asaas deve coincidir com o e-mail validado do responsável.',
          },
          409,
        )
      const result = await client.rpc('confirm_admin_payer', {
        p_actor: actor,
        p_profile_id: profileId,
        p_environment: environment,
        p_customer_id: customerId,
        p_email: email,
      })
      return result.error
        ? reply({ error: 'Não foi possível registrar o pagador.' }, 409)
        : reply({ ok: true })
    }
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
    const name = typeof input.name === 'string' ? input.name.trim() : ''
    const role = input.role
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      name.length < 1 ||
      name.length > 120 ||
      !roles.includes(role)
    ) {
      return reply({ error: 'Confira o nome, e-mail e perfil.' }, 400)
    }
    if (
      (input.student_id || input.source_id) &&
      (role !== 'guardian' ||
        ![input.student_id, input.source_id]
          .filter(Boolean)
          .every((value) => typeof value === 'string' && uuid.test(value)))
    ) {
      return reply({ error: 'Vínculo inválido.' }, 400)
    }

    let uid: string | undefined
    for (let page = 1; !uid; page++) {
      const list = await client.auth.admin.listUsers({ page, perPage: 1000 })
      if (list.error) return reply({ error: 'Não foi possível conferir os acessos.' }, 503)
      uid = list.data.users.find((user) => user.email?.toLowerCase() === email)?.id
      if (list.data.users.length < 1000) break
    }
    if (!uid) {
      const result = await client.auth.admin.createUser({
        email,
        password: crypto.randomUUID() + crypto.randomUUID(),
        email_confirm: false,
      })
      if (result.error || !result.data.user)
        return reply(
          { error: 'Não foi possível criar o acesso. Confira se o e-mail já está cadastrado.' },
          409,
        )
      uid = result.data.user.id
    }
    const result = await client.rpc('cantina_service_access', {
      p_action: 'manage_user',
      p_input: {
        actor,
        user_id: uid,
        email,
        name,
        role,
        student_id: input.student_id || null,
        source_id: input.source_id || null,
      },
    })
    if (result.error)
      return reply(
        {
          error: 'O cadastro ou vínculo é incompatível com um acesso existente. Confira os dados.',
        },
        409,
      )
    return reply({ ok: true })
  } catch {
    return reply({ error: 'Não foi possível salvar o acesso.' }, 400)
  }
})
