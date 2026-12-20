import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { FieldError } from '@/components/ui/field-error'
import { History, LockKeyhole, Wallet } from 'lucide-react'
import { credit, reais } from '../domain/rules'
import type { Tables } from '../lib/database.types'
import { loadPurchaseHistory, type CantinaClient, type Order, type Product } from './repository'
import { readRetryKey } from './retry'
import { PixTopup } from './PixTopup'
import { WalletControls } from './WalletControls'
import { FeedbackNotice } from '../components/FeedbackNotice'

type Cursor = Pick<Order, 'created_at' | 'id'>
const testCreditSchema = z.object({
  amount: z
    .number({ error: 'Informe o valor.' })
    .int('Informe um valor inteiro.')
    .min(10, 'O mínimo são 10 créditos.')
    .max(200, 'O máximo são 200 créditos.'),
})

type Props = {
  client: CantinaClient
  studentId: string
  wallet: Tables<'wallets'> | undefined
  userId: string
  ordersRevision: Order[]
  products: Product[]
  restrictedIds: string[]
  reload: () => Promise<void>
  renderOrder: (order: Order) => ReactNode
}

export function WalletPanel({
  client,
  studentId,
  wallet,
  userId,
  ordersRevision,
  products,
  restrictedIds,
  reload,
  renderOrder,
}: Props) {
  const [cursors, setCursors] = useState<Cursor[]>([])
  const cursor = cursors.at(-1) ?? null
  const [history, setHistory] = useState<{
    cursor: Cursor | null
    page?: Awaited<ReturnType<typeof loadPurchaseHistory>>
  }>()
  const [historyRetry, setHistoryRetry] = useState(0)
  const [recarga, setRecarga] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof testCreditSchema>>({
    resolver: zodResolver(testCreditSchema),
    defaultValues: { amount: 20 },
  })
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()
  const [policy, setPolicy] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    void loadPurchaseHistory(client, studentId, cursor, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) setHistory({ cursor, page })
      })
      .catch(() => {
        if (!controller.signal.aborted) setHistory({ cursor })
      })
    return () => controller.abort()
  }, [client, cursor, historyRetry, ordersRevision, studentId])

  async function updateWallet(operation: () => PromiseLike<{ error: unknown }>, success: string) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setNotice(undefined)
    try {
      const { error } = await operation()
      if (error) throw error
      await reload()
      setNotice({ text: success })
    } catch {
      setNotice({ text: 'Não foi possível confirmar a alteração. Tente novamente.', error: true })
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  function changeBlock() {
    if (!wallet) return
    const blocked = !wallet.guardian_blocked
    void updateWallet(
      () =>
        client.rpc('set_wallet_guardian_block', { p_student_id: studentId, p_blocked: blocked }),
      blocked ? 'Novas compras bloqueadas.' : 'Bloqueio do responsável removido.',
    )
  }

  function addCredit({ amount: value }: z.infer<typeof testCreditSchema>) {
    if (!wallet?.test_topups_enabled) return
    if (!Number.isInteger(value) || value < 10 || value > 200) return
    const storageKey = `cantina:test-topup:${userId}:${studentId}`
    void updateWallet(async () => {
      const { error } = await client.rpc('add_wallet_test_credit', {
        p_student_id: studentId,
        p_amount_cents: value * 100,
        p_key: readRetryKey(storageKey, value),
      })
      if (!error) {
        sessionStorage.removeItem(storageKey)
        setRecarga(false)
      }
      return { error }
    }, `${value} créditos de teste adicionados.`)
  }

  const loadingHistory = !history || history.cursor !== cursor
  const page = loadingHistory ? undefined : history.page
  const lastOrder = page?.orders.at(-1)

  return (
    <>
      {wallet ? (
        <section className="connected-account" aria-label="Carteira do aluno">
          <div className="connected-account-balance">
            <h2>
              <Wallet size={18} aria-hidden="true" /> Saldo disponível
            </h2>
            <strong>{credit(wallet.balance_cents)} cr</strong>
            <p>
              {wallet.guardian_blocked || wallet.blocked
                ? 'Compras bloqueadas'
                : 'Compras liberadas'}
            </p>
          </div>
          <div className="connected-account-actions">
            {wallet.test_topups_enabled && (
              <Button
                variant="default"
                className="button"
                aria-expanded={recarga}
                aria-controls="test-topup"
                disabled={busy}
                onClick={() => setRecarga(!recarga)}
              >
                Adicionar saldo de teste
              </Button>
            )}
            <PixTopup
              client={client}
              studentId={studentId}
              userId={userId}
              test={wallet.test_topups_enabled}
              reload={reload}
            />
            <Button variant="outline" className="button" disabled={busy} onClick={changeBlock}>
              <LockKeyhole size={16} aria-hidden="true" />
              {wallet.guardian_blocked ? 'Desbloquear compras' : 'Bloquear compras'}
            </Button>
            <Button
              variant="outline"
              className="button"
              disabled={busy}
              onClick={() => setPolicy(!policy)}
            >
              Limite e produtos permitidos
            </Button>
            {policy && (
              <WalletControls
                dailyLimit={wallet.daily_limit_cents}
                restrictedIds={restrictedIds}
                products={products}
                busy={busy}
                save={(limit, blocked) =>
                  updateWallet(
                    () =>
                      client.rpc('set_student_policy', {
                        p_student_id: studentId,
                        p_daily_limit_cents: limit,
                        p_blocked_products: blocked,
                      }),
                    'Limite e restrições atualizados.',
                  )
                }
              />
            )}
            {wallet.blocked && <p className="muted">A cantina está conferindo esta carteira.</p>}
            {wallet.test_topups_enabled && (
              <form
                id="test-topup"
                className="connected-topup"
                noValidate
                onSubmit={(event) => void handleSubmit(addCredit)(event)}
                hidden={!recarga}
              >
                <label>
                  Valor em créditos de teste
                  <Input
                    type="number"
                    min="10"
                    max="200"
                    step="1"
                    inputMode="numeric"
                    {...register('amount', { valueAsNumber: true })}
                    readOnly={busy}
                    aria-invalid={!!errors.amount}
                    aria-describedby={errors.amount ? 'test-amount-error' : undefined}
                  />
                  <FieldError id="test-amount-error" message={errors.amount?.message} />
                </label>
                <Button variant="default" className="button" disabled={busy}>
                  Confirmar recarga de teste
                </Button>
              </form>
            )}
          </div>
        </section>
      ) : (
        <p className="connected-empty">Carteira indisponível para este aluno.</p>
      )}
      {notice && <FeedbackNotice {...notice} />}
      <WalletStatement client={client} studentId={studentId} revision={wallet?.balance_cents} />
      <section className="connected-section" aria-labelledby="purchase-history">
        <div className="connected-section-title">
          <History size={20} aria-hidden="true" />
          <h2 id="purchase-history">Histórico de compras</h2>
        </div>
        {loadingHistory ? (
          <p role="status">Buscando compras…</p>
        ) : !page ? (
          <div className="connected-error" role="alert">
            Não foi possível carregar o histórico.{' '}
            <Button
              variant="outline"
              className="button"
              onClick={() => setHistoryRetry(historyRetry + 1)}
            >
              Tentar novamente
            </Button>
          </div>
        ) : page.orders.length ? (
          <div className="orders-grid">{page.orders.map(renderOrder)}</div>
        ) : (
          <p className="connected-empty">As compras do aluno aparecem aqui.</p>
        )}
        {(cursor || page?.hasMore) && (
          <div className="connected-history-pagination">
            {cursor && (
              <Button
                variant="outline"
                className="button"
                onClick={() => setCursors(cursors.slice(0, -1))}
              >
                Compras mais recentes
              </Button>
            )}
            {page?.hasMore && lastOrder && (
              <Button
                variant="outline"
                className="button"
                onClick={() => setCursors([...cursors, lastOrder])}
              >
                Compras anteriores
              </Button>
            )}
          </div>
        )}
      </section>
    </>
  )
}

function WalletStatement({
  client,
  studentId,
  revision,
}: {
  client: CantinaClient
  studentId: string
  revision?: number
}) {
  const [page, setPage] = useState(0)
  const [result, setResult] = useState<{ page: number; entries?: Tables<'wallet_entries'>[] }>()
  useEffect(() => {
    const controller = new AbortController()
    void client
      .from('wallet_entries')
      .select('*')
      .eq('student_id', studentId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(page * 20, page * 20 + 20)
      .abortSignal(controller.signal)
      .then(({ data, error }) => {
        if (!controller.signal.aborted) setResult({ page, entries: error ? undefined : data })
      })
    return () => controller.abort()
  }, [client, studentId, revision, page])
  const labels: Record<string, string> = {
    topup: 'Recarga',
    purchase: 'Compra',
    reversal: 'Cancelamento de compra',
    refund: 'Estorno Pix',
  }
  const entries = result?.page === page ? result.entries : undefined
  return (
    <section className="connected-section">
      <div className="connected-section-title">
        <Wallet size={20} aria-hidden="true" />
        <h2>Extrato da carteira</h2>
      </div>
      {!result || result.page !== page ? (
        <p role="status">Buscando extrato…</p>
      ) : !entries ? (
        <p role="alert">Não foi possível consultar o extrato.</p>
      ) : !entries.length ? (
        <p className="connected-empty">Nenhum movimento registrado.</p>
      ) : (
        <ul className="wallet-statement">
          {entries.slice(0, 20).map((e) => (
            <li key={e.id}>
              <div>
                <strong>{labels[e.kind] ?? e.kind}</strong>
                <small>
                  {new Intl.DateTimeFormat('pt-BR', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                    timeZone: 'America/Sao_Paulo',
                  }).format(new Date(e.created_at))}
                </small>
              </div>
              <div>
                <strong>
                  {e.amount_cents > 0 ? '+' : '−'} {reais(Math.abs(e.amount_cents))}
                </strong>
                <small>Saldo {reais(e.balance_after_cents)}</small>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="connected-history-pagination">
        {page > 0 && (
          <Button variant="outline" className="button" onClick={() => setPage(page - 1)}>
            Mais recentes
          </Button>
        )}
        {(entries?.length ?? 0) > 20 && (
          <Button variant="outline" className="button" onClick={() => setPage(page + 1)}>
            Mais antigos
          </Button>
        )}
      </div>
    </section>
  )
}
