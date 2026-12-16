import { Coffee } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { config } from './lib/environment'
import { DemoApp } from './demo/DemoApp'

const Connected = lazy(() =>
  import('./Connected').then((module) => ({ default: module.Connected })),
)

export default function App() {
  if (config.mode === 'connected')
    return (
      <Suspense
        fallback={
          <main className="access-page">
            <p role="status">Abrindo a cantina…</p>
          </main>
        }
      >
        <Connected />
      </Suspense>
    )
  if (config.mode === 'unconfigured')
    return (
      <main className="access-page">
        <div className="access-card">
          <Coffee size={36} />
          <h1>Configure a Cantina Educa</h1>
          <p>
            Defina o modo de execução no ambiente antes de publicar. Consulte o README do projeto
            para iniciar a demonstração ou conectar um ambiente de homologação.
          </p>
        </div>
      </main>
    )
  return <DemoApp />
}
