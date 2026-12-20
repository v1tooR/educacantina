export function runtimeConfig(
  input: { mode?: string; url?: string; key?: string },
  development: boolean,
) {
  const mode = input.mode || (development ? 'demo' : 'unconfigured')
  if (mode !== 'demo' && mode !== 'connected') return { mode: 'unconfigured' as const, error: null }
  if (mode === 'demo') return { mode: 'demo' as const, error: null }
  const url = input.url?.trim(),
    key = input.key?.trim()
  const error =
    'Configure a URL HTTPS e a chave publicável do novo projeto Supabase. Use HTTP apenas no ambiente local.'
  if (!url || !key?.startsWith('sb_publishable_')) return { mode: 'connected' as const, error }
  try {
    const parsed = new URL(url)
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)
    if (
      (parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash ||
      parsed.pathname !== '/'
    )
      throw new Error()
  } catch {
    return { mode: 'connected' as const, error }
  }
  return { mode: 'connected' as const, error: null, url, key }
}

export function schoolAccessRequested(search: string, hash: string, testAccess?: string) {
  if (testAccess?.trim().toLowerCase() === 'false') return true
  const params = new URLSearchParams(search)
  const fragment = new URLSearchParams(hash.replace(/^#/, ''))
  return (
    params.get('acesso') === 'escola' ||
    params.has('code') ||
    params.has('error_code') ||
    fragment.has('access_token') ||
    fragment.has('error_code')
  )
}
