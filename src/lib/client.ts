import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { config } from './environment'
let client: SupabaseClient<Database> | null = null
let error = config.error
if (config.mode === 'connected' && !error && config.url && config.key) {
  try {
    client = createClient<Database>(config.url, config.key, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  } catch {
    error = 'Não foi possível configurar o acesso. Revise a URL e a chave publicável.'
  }
}
// Configuração incompleta nunca abre a demonstração nem derruba o módulo de entrada.
export const appMode = config.mode
export const configurationError = error
export const supabase = client
