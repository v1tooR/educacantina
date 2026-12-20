import { Coffee } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { config } from './lib/environment'
import { Skeleton } from './components/ui/skeleton'
import { Card, CardContent, CardHeader } from './components/ui/card'
import { schoolAccessRequested } from './lib/runtime-config'

const Connected = lazy(() =>
  import('./Connected').then((module) => ({ default: module.Connected })),
)
const Demo = lazy(() => import('./demo/DemoApp').then((module) => ({ default: module.DemoApp })))

function LoadingApp() {
  return (
    <main
      className="flex min-h-dvh items-center justify-center px-4"
      role="status"
      aria-label="Abrindo a cantina"
    >
      <div className="w-full max-w-md space-y-3">
        <Skeleton className="mx-auto h-12 w-32" />
        <Skeleton className="h-32" />
        <Skeleton className="h-12" />
      </div>
    </main>
  )
}

export default function App() {
  if (
    config.mode === 'connected' &&
    (config.error ||
      schoolAccessRequested(
        window.location.search,
        window.location.hash,
        import.meta.env.VITE_TEST_ACCESS,
      ))
  )
    return (
      <Suspense fallback={<LoadingApp />}>
        <Connected />
      </Suspense>
    )
  if (config.mode === 'unconfigured')
    return (
      <main className="flex min-h-dvh items-center justify-center px-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <Coffee className="size-8 text-primary" aria-hidden />
            <h1 className="text-xl font-semibold">Configure a Cantina Educa</h1>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Defina o modo de execução no ambiente antes de publicar. Consulte o README do projeto
              para iniciar a demonstração ou conectar um ambiente de homologação.
            </p>
          </CardContent>
        </Card>
      </main>
    )
  return (
    <Suspense fallback={<LoadingApp />}>
      <Demo schoolAccessUrl={config.mode === 'connected' ? '?acesso=escola' : undefined} />
    </Suspense>
  )
}
