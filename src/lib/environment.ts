import { runtimeConfig } from './runtime-config'

export const config = runtimeConfig(
  {
    mode: import.meta.env.VITE_APP_MODE,
    url: import.meta.env.VITE_SUPABASE_URL,
    key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  },
  import.meta.env.DEV,
)
