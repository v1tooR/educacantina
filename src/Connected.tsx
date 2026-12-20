import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { lazy, Suspense, useEffect, useState } from 'react'
import {
  LogOut,
  ShieldCheck,
  Mail,
  ArrowLeft,
  ArrowRight,
  Wallet,
  QrCode,
  ShoppingBag,
  Loader2,
  Info,
} from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { SchoolMark } from './components/SchoolMark'
import { configurationError, supabase } from './lib/client'
import type { Profile } from './connected/repository'
import type { Role } from './domain/model'

const Operation = lazy(() =>
  import('./connected/Operation').then((module) => ({ default: module.Operation })),
)

function isRole(role: string): role is Role {
  return role === 'guardian' || role === 'kitchen' || role === 'cashier' || role === 'admin'
}

export function Connected() {
  const [userId, setUserId] = useState<string | null | undefined>()
  const [loaded, setLoaded] = useState<{ id: string; profile: Profile | null; error?: string }>()
  const [sent, setSent] = useState(false)
  const [message, setMessage] = useState('')
  const [messageError, setMessageError] = useState(false)
  const schema = z.object({
    email: z.string().trim().email('Informe um e-mail válido.'),
    token: sent
      ? z
          .string()
          .trim()
          .regex(/^\d{6,10}$/, 'Informe o código recebido por e-mail.')
      : z.string(),
  })
  const {
    register,
    handleSubmit,
    setValue,
    clearErrors,
    formState: { errors, isSubmitting: busy },
  } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', token: '' },
  })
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
      setMessageError(true)
      return
    }
    setSent(false)
    setValue('token', '')
    setMessage('')
  }
  async function submit({ email, token }: z.infer<typeof schema>) {
    if (!supabase) return
    setMessage('')
    setMessageError(false)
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
        setValue('token', '')
      }
    } catch {
      setMessageError(true)
      setMessage(
        'Não foi possível concluir o acesso. Confira os dados ou tente novamente em alguns minutos.',
      )
    }
  }
  const access = loaded?.id === userId ? loaded : undefined
  const profile = access?.profile
  if (supabase && profile)
    return (
      <Suspense
        fallback={
          <main
            className="mx-auto w-full max-w-5xl space-y-4 px-4 py-8"
            role="status"
            aria-label="Carregando a operação"
          >
            <Skeleton className="h-12 w-64 max-w-full" />
            <Skeleton className="h-32" />
            <Skeleton className="h-24" />
          </main>
        }
      >
        <Operation
          key={profile.id}
          client={supabase}
          profile={profile}
          logout={() => void logout()}
        />
      </Suspense>
    )
  const highlights = [
    { icon: Wallet, text: 'Carteira individual e recarga por Pix' },
    { icon: QrCode, text: 'Compras com a carteirinha do aluno' },
    { icon: ShoppingBag, text: 'Histórico de consumo e pedidos antecipados' },
  ]
  return (
    <main className="flex min-h-dvh flex-col bg-background lg:flex-row">
      <aside className="surface-grid hidden bg-gradient-to-br from-primary via-primary to-brand p-10 text-primary-foreground lg:flex lg:w-[46%] lg:flex-col lg:justify-between">
        <SchoolMark className="w-full justify-center [&>img]:size-16" />
        <div className="max-w-md space-y-6">
          <h2 className="text-3xl font-bold leading-tight tracking-tight text-primary-foreground">
            Cantina Educa
          </h2>
          <p className="text-primary-foreground/90">Sua cantina escolar em um só lugar.</p>
          <ul className="space-y-3">
            {highlights.map(({ icon: Icon, text }) => (
              <li className="flex items-center gap-3 text-sm" key={text}>
                <span className="flex size-9 items-center justify-center rounded-lg bg-white/15">
                  <Icon className="size-4" aria-hidden />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-primary-foreground/85">Educa Baby e Kids</p>
      </aside>
      <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-3 lg:hidden">
            <SchoolMark className="w-full justify-center" />
            <p className="text-center text-xl font-bold text-foreground">Cantina Educa</p>
            <p className="text-center text-sm text-muted-foreground">
              Acesso de responsáveis e equipe da escola
            </p>
          </div>
          <Card>
            <CardHeader>
              <span className="flex size-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                <ShieldCheck className="size-5" aria-hidden />
              </span>
              <h1 className="text-xl font-semibold tracking-tight">
                {userId ? 'Seu acesso à cantina' : sent ? 'Digite o código' : 'Acesse a cantina'}
              </h1>
              <CardDescription>
                {sent
                  ? 'Use o código que chegou ao seu e-mail.'
                  : 'Use o e-mail validado pela escola para acessar.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {configurationError ? (
                <Alert variant="destructive">
                  <Info aria-hidden />
                  <AlertDescription>{configurationError}</AlertDescription>
                </Alert>
              ) : userId === undefined ? (
                <div role="status" aria-label="Conferindo sua sessão" className="space-y-3">
                  <Skeleton className="h-11" />
                  <Skeleton className="h-11" />
                </div>
              ) : userId ? (
                <div className="space-y-4">
                  <Alert variant={access?.error ? 'destructive' : 'info'}>
                    <Info aria-hidden />
                    <AlertDescription>
                      {access?.error ?? 'Validando seu acesso com a escola.'}
                    </AlertDescription>
                  </Alert>
                  <Button variant="outline" className="w-full" onClick={() => void logout()}>
                    <LogOut aria-hidden /> Sair
                  </Button>
                </div>
              ) : (
                <form className="space-y-5" noValidate onSubmit={handleSubmit(submit)}>
                  <div className="space-y-2">
                    <Label htmlFor="access-email">E-mail</Label>
                    <div className="relative">
                      <Mail
                        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                        aria-hidden
                      />
                      <Input
                        id="access-email"
                        {...register('email')}
                        type="email"
                        autoComplete="email"
                        readOnly={sent}
                        placeholder="nome@email.com"
                        className="pl-9 read-only:bg-muted"
                        aria-invalid={!!errors.email}
                        aria-describedby={errors.email ? 'email-error' : undefined}
                      />
                    </div>
                    {errors.email && (
                      <p id="email-error" className="text-sm text-destructive" role="alert">
                        {errors.email.message}
                      </p>
                    )}
                  </div>
                  {sent && (
                    <div className="space-y-2">
                      <Label htmlFor="access-code">Código recebido</Label>
                      <Input
                        id="access-code"
                        {...register('token')}
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={10}
                        placeholder="Cole ou digite o código"
                        className="text-center text-2xl font-bold tracking-[.15em] tabular-nums"
                        aria-invalid={!!errors.token}
                        aria-describedby={errors.token ? 'token-error' : undefined}
                        autoFocus
                      />
                      {errors.token && (
                        <p id="token-error" className="text-sm text-destructive" role="alert">
                          {errors.token.message}
                        </p>
                      )}
                    </div>
                  )}
                  {message && (
                    <Alert variant={messageError ? 'destructive' : 'info'}>
                      <Info aria-hidden />
                      <AlertDescription>{message}</AlertDescription>
                    </Alert>
                  )}
                  <Button type="submit" size="lg" className="w-full" disabled={busy}>
                    {busy && <Loader2 className="animate-spin" aria-hidden />}
                    {busy ? 'Aguarde…' : sent ? 'Entrar' : 'Receber código de acesso'}
                    {!busy && <ArrowRight aria-hidden />}
                  </Button>
                  {sent && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="w-full"
                      disabled={busy}
                      onClick={() => {
                        setSent(false)
                        setValue('token', '')
                        clearErrors()
                        setMessage('')
                      }}
                    >
                      <ArrowLeft aria-hidden /> Usar outro e-mail
                    </Button>
                  )}
                </form>
              )}
              {userId && message && (
                <Alert variant="destructive" className="mt-4">
                  <AlertDescription>{message}</AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  )
}
