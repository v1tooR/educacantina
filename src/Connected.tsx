import { useEffect, useState, type FormEvent } from 'react'
import { LogOut, ShieldCheck, Mail } from 'lucide-react'
import { configurationError, supabase } from './lib/client'
import { Operation } from './connected/Operation'
import type { Profile } from './connected/repository'
import type { Role } from './domain/model'

function isRole(role: string): role is Role {
  return role === 'guardian' || role === 'kitchen' || role === 'cashier' || role === 'admin'
}

export function Connected() {
  const [userId, setUserId] = useState<string | null | undefined>()
  const [loaded, setLoaded] = useState<{ id: string; profile: Profile | null; error?: string }>()
  const [email, setEmail] = useState('')
  const [token, setToken] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    const client = supabase
    if (!client) return
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null)
      if (!session) setLoaded(undefined)
    })
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (!userId || !supabase) return
    let active = true
    void supabase
      .from('profiles')
      .select('id,display_name,role')
      .eq('id', userId)
      .eq('active', true)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setLoaded({
            id: userId,
            profile: null,
            error: 'Não foi possível carregar seu perfil. Entre novamente.',
          })
        } else if (data && isRole(data.role)) {
          setLoaded({ id: userId, profile: { ...data, role: data.role } })
        } else {
          setLoaded({ id: userId, profile: null, error: 'A escola precisa liberar o seu perfil.' })
        }
      })
    return () => {
      active = false
    }
  }, [userId])

  async function logout() {
    const result = await supabase?.auth.signOut({ scope: 'local' })
    if (result?.error) {
      setMessage('Não foi possível sair. Tente novamente.')
      return
    }
    setSent(false)
    setToken('')
    setMessage('')
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setMessage('')
    try {
      const result = sent
        ? await supabase.auth.verifyOtp({ email: email.trim(), token: token.trim(), type: 'email' })
        : await supabase.auth.signInWithOtp({
            email: email.trim(),
            options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
          })
      if (result.error) throw result.error
      if (!sent) {
        setSent(true)
        setMessage('Se o e-mail tiver acesso, você receberá o código. Confira também o spam.')
      } else {
        setSent(false)
        setToken('')
      }
    } catch {
      setMessage(
        'Não foi possível concluir o acesso. Confira os dados ou tente novamente em alguns minutos.',
      )
    } finally {
      setBusy(false)
    }
  }
  const access = loaded?.id === userId ? loaded : undefined
  const profile = access?.profile
  if (supabase && profile)
    return (
      <Operation
        key={profile.id}
        client={supabase}
        profile={profile}
        logout={() => void logout()}
      />
    )
  return (
    <main className="access-page">
      <div className="access-brand">
        <img src="/educa-kids-logo.png" alt="Educa Kids" />
        <span>Cantina Educa</span>
      </div>
      <div className="access-card">
        <ShieldCheck size={32} />
        <h1>{userId ? 'Seu acesso à cantina' : 'Bom ter você por aqui.'}</h1>
        {configurationError ? (
          <p role="alert">{configurationError}</p>
        ) : userId === undefined ? (
          <p role="status">Conferindo sua sessão…</p>
        ) : userId ? (
          <>
            <p role={access?.error ? 'alert' : 'status'}>
              {access?.error ?? 'Validando seu acesso com a escola.'}
            </p>
            <button className="button secondary" onClick={() => void logout()}>
              <LogOut size={17} /> Sair
            </button>
          </>
        ) : (
          <form onSubmit={submit}>
            <p>Use o e-mail que a escola validou no seu cadastro.</p>
            <label>
              E-mail
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                disabled={sent}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            {sent && (
              <label>
                Código recebido
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6,10}"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
              </label>
            )}
            <button className="button primary" disabled={busy}>
              <Mail size={17} />
              {busy ? 'Aguarde…' : sent ? 'Entrar' : 'Receber código de acesso'}
            </button>
            {sent && (
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setSent(false)
                  setToken('')
                }}
              >
                Usar outro e-mail
              </button>
            )}
          </form>
        )}
        <p className="form-message" role="status">
          {message}
        </p>
      </div>
      <p className="muted">Educa Baby e Kids · Alimentando bons momentos.</p>
    </main>
  )
}
