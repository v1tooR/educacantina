import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Copy, QrCode } from 'lucide-react'
import { Dialog } from '../components/Dialog'
import { reais } from '../domain/rules'
import type { CantinaClient } from './repository'
import { readRetryKey } from './retry'

type PixResult = {
  status:
    | 'pending'
    | 'issuing'
    | 'confirmed'
    | 'review_required'
    | 'refunded'
    | 'unavailable'
    | 'rejected'
  environment?: 'sandbox' | 'production'
  amountCents?: number
  topupId?: string
  encodedImage?: string
  payload?: string
  message?: string
}

export function PixTopup({
  client,
  studentId,
  userId,
  test,
  reload,
}: {
  client: CantinaClient
  studentId: string
  userId: string
  test: boolean
  reload: () => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('20')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<PixResult>()
  const [copyNotice, setCopyNotice] = useState('')
  const lock = useRef(false)
  const storageKey = `cantina:pix:${userId}:${studentId}`
  const pendingId = result?.status === 'pending' ? result.topupId : undefined

  useEffect(() => {
    if (!open || !pendingId) return
    const controller = new AbortController()
    async function check() {
      const { data } = await client
        .from('topups')
        .select('status')
        .eq('id', pendingId!)
        .abortSignal(controller.signal)
        .maybeSingle()
      if (
        controller.signal.aborted ||
        (data?.status !== 'confirmed' &&
          data?.status !== 'review_required' &&
          data?.status !== 'refunded')
      )
        return
      const status = data.status
      sessionStorage.removeItem(storageKey)
      setResult((current) => (current?.topupId === pendingId ? { ...current, status } : current))
      void reload()
    }
    void check()
    const timer = window.setInterval(() => void check(), 5000)
    return () => {
      controller.abort()
      window.clearInterval(timer)
    }
  }, [client, open, pendingId, reload, storageKey])

  async function requestCode(event: FormEvent) {
    event.preventDefault()
    if (lock.current) return
    const amount = Math.round(Number(value) * 100)
    if (!Number.isSafeInteger(amount) || amount < 1000 || amount > 20000) return
    lock.current = true
    setBusy(true)
    setCopyNotice('')
    try {
      const { data, error } = await client.functions.invoke<PixResult>('pix-topup', {
        body: { studentId, amountCents: amount, requestKey: readRetryKey(storageKey, amount) },
      })
      if (error || !data) throw error
      if (
        data.status === 'rejected' ||
        data.status === 'confirmed' ||
        data.status === 'review_required' ||
        data.status === 'refunded'
      ) {
        sessionStorage.removeItem(storageKey)
      }
      setResult(data)
      if (['confirmed', 'review_required', 'refunded'].includes(data.status)) await reload()
    } catch {
      setResult({
        status: 'issuing',
        message: 'Não foi possível confirmar a emissão. Consulte novamente.',
      })
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  async function copyCode() {
    if (!result?.payload) return
    try {
      await navigator.clipboard.writeText(result.payload)
      setCopyNotice('Código Pix copiado.')
    } catch {
      setCopyNotice('Selecione e copie o código Pix no campo abaixo.')
    }
  }

  return (
    <>
      <button
        type="button"
        className={`button ${test ? 'secondary' : 'primary'}`}
        onClick={() => setOpen(true)}
      >
        <QrCode size={17} aria-hidden="true" /> {test ? 'Pix de teste' : 'Recarregar por Pix'}
      </button>
      {open && (
        <Dialog
          title={test ? 'Recarga Pix de teste' : 'Recarga por Pix'}
          onClose={() => {
            if (!busy) setOpen(false)
          }}
        >
          {result?.status === 'pending' ? (
            <div className="pix-payment">
              <p role="status">
                Aguardando pagamento de <strong>{reais(result.amountCents ?? 0)}</strong>.
              </p>
              {result.environment === 'sandbox' && (
                <p className="muted">Cobrança do ambiente de testes do Asaas.</p>
              )}
              {result.encodedImage && (
                <img
                  src={`data:image/png;base64,${result.encodedImage}`}
                  alt="QR Code do Pix"
                  width="216"
                  height="216"
                />
              )}
              <button type="button" className="button primary full" onClick={() => void copyCode()}>
                <Copy size={16} aria-hidden="true" /> Copiar código Pix
              </button>
              <label>
                Pix copia e cola
                <textarea
                  rows={3}
                  readOnly
                  value={result.payload ?? ''}
                  onFocus={(event) => event.currentTarget.select()}
                />
              </label>
              {copyNotice && <p role="status">{copyNotice}</p>}
            </div>
          ) : result?.status === 'confirmed' ||
            result?.status === 'review_required' ||
            result?.status === 'refunded' ? (
            <div>
              <p role="status">
                {result.status === 'confirmed'
                  ? 'Pagamento recebido. Saldo atualizado.'
                  : result.status === 'refunded'
                    ? 'Estorno conciliado pela cantina.'
                    : 'Recarga em conferência pela cantina.'}
              </p>
              <button
                className="button secondary full"
                onClick={() => {
                  setResult(undefined)
                  setOpen(false)
                }}
              >
                Concluir
              </button>
            </div>
          ) : (
            <form onSubmit={requestCode}>
              <label>
                Valor da recarga em reais
                <input
                  type="number"
                  inputMode="decimal"
                  min="10"
                  max="200"
                  step="0.01"
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                  required
                  disabled={busy || result?.status === 'issuing'}
                />
              </label>
              {result?.message && (
                <p className="notice" role="status">
                  {result.message}
                </p>
              )}
              <button className="button primary full" disabled={busy}>
                {busy
                  ? 'Consultando Pix…'
                  : result?.status === 'issuing'
                    ? 'Consultar emissão'
                    : 'Gerar Pix'}
              </button>
            </form>
          )}
        </Dialog>
      )}
    </>
  )
}
