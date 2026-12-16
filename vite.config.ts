import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import process from 'node:process'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  if (key && !key.startsWith('sb_publishable_'))
    throw new Error(
      'Use apenas chave publicável em VITE_SUPABASE_PUBLISHABLE_KEY. Chaves administrativas não podem entrar no frontend.',
    )
  return { plugins: [react()], server: { port: 5174, strictPort: true } }
})
