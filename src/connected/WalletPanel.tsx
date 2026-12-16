import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { History, LockKeyhole, Wallet } from 'lucide-react'
import { credit } from '../domain/rules'
import type { Tables } from '../lib/database.types'
import { loadPurchaseHistory, type CantinaClient, type Order } from './repository'
import { readRetryKey } from './retry'

type Cursor = Pick<Order, 'created_at' | 'id'>

type Props = {
  client: CantinaClient
  studentId: string
  wallet: Tables<'wallets'> | undefined
  userId: string
  ordersRevision: Order[]
  reload: () => Promise<void>
  renderOrder: (order: Order) => ReactNode
}

export function WalletPanel({
  client,
  studentId,
  wallet,
  userId,
  ordersRevision,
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
  const [amount, setAmount] = useState('20')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()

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

  function addCredit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!wallet?.test_topups_enabled) return
    const value = Number(amount)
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
            {wallet.test_topups_enabled ? (
              <button
                className="button primary"
                aria-expanded={recarga}
                aria-controls="test-topup"
                disabled={busy}
                onClick={() => setRecarga(!recarga)}
              >
                Adicionar saldo de teste
              </button>
            ) : (
              <p className="muted">Recarga por Pix ainda indisponível.</p>
            )}
            <button className="button secondary" disabled={busy} onClick={changeBlock}>
              <LockKeyhole size={16} aria-hidden="true" />
              {wallet.guardian_blocked ? 'Desbloquear compras' : 'Bloquear compras'}
            </button>
            {wallet.blocked && <p className="muted">A cantina está conferindo esta carteira.</p>}
            {wallet.test_topups_enabled && (
              <form
                id="test-topup"
                className="connected-topup"
                onSubmit={addCredit}
                hidden={!recarga}
              >
                <label>
                  Valor em créditos de teste
                  <input
                    type="number"
                    min="10"
                    max="200"
                    step="1"
                    inputMode="numeric"
                    required
                    value={amount}
                    disabled={busy}
                    onChange={(event) => setAmount(event.target.value)}
                  />
                </label>
                <button className="button primary" disabled={busy}>
                  Confirmar recarga de teste
                </button>
              </form>
            )}
          </div>
        </section>
      ) : (
        <p className="connected-empty">Carteira indisponível para este aluno.</p>
      )}
      {notice && (
        <p
          className={notice.error ? 'connected-error' : 'connected-success'}
          role={notice.error ? 'alert' : 'status'}
        >
          {notice.text}
        </p>
      )}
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
            <button className="button secondary" onClick={() => setHistoryRetry(historyRetry + 1)}>
              Tentar novamente
            </button>
          </div>
        ) : page.orders.length ? (
          <div className="orders-grid">{page.orders.map(renderOrder)}</div>
        ) : (
          <p className="connected-empty">As compras do aluno aparecem aqui.</p>
        )}
        {(cursor || page?.hasMore) && (
          <div className="connected-history-pagination">
            {cursor && (
              <button className="button secondary" onClick={() => setCursors(cursors.slice(0, -1))}>
                Compras mais recentes
              </button>
            )}
            {page?.hasMore && lastOrder && (
              <button
                className="button secondary"
                onClick={() => setCursors([...cursors, lastOrder])}
              >
                Compras anteriores
              </button>
            )}
          </div>
        )}
      </section>
    </>
  )
}
