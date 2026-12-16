import { useId, useRef, useState } from 'react'
import { CheckCircle2, Coffee, LogOut, RefreshCw, ShoppingBag } from 'lucide-react'
import { statusLabel, type OrderStatus } from '../domain/model'
import { credit, dateLabel } from '../domain/rules'
import { CardSale } from './CardSale'
import {
  actionFor,
  businessFailure,
  type CantinaClient,
  type Order,
  type Profile,
} from './repository'
import { PurchasePanel } from './PurchasePanel'
import { useOperation } from './useOperation'
import { WalletPanel } from './WalletPanel'
import './operation.css'

const titles = {
  guardian: 'Portal do responsável',
  kitchen: 'Central de produção',
  cashier: 'Balcão da cantina',
  admin: 'Operação da cantina',
}

const purchaseDate = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  dateStyle: 'short',
  timeStyle: 'short',
})

export function Operation({
  client,
  profile,
  logout,
}: {
  client: CantinaClient
  profile: Profile
  logout: () => void
}) {
  const { data, error, reload } = useOperation(client, profile)
  const studentLabelId = useId()
  const [cashierTab, setCashierTab] = useState<'pickup' | 'sales'>(
    profile.role === 'cashier' ? 'sales' : 'pickup',
  )
  const [guardianTab, setGuardianTab] = useState<'wallet' | 'preorder'>('wallet')
  const [studentId, setStudentId] = useState('')
  const [pending, setPending] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()
  const lock = useRef(false)
  const guardian = profile.role === 'guardian'
  const kitchen = profile.role === 'kitchen' || profile.role === 'admin'
  const cashier = profile.role === 'cashier' || profile.role === 'admin'
  const orders = data?.orders ?? []
  const student = data?.students.find((item) => item.id === studentId) ?? data?.students[0]
  const preorders = orders.filter((o) => o.student_id === student?.id && o.channel === 'preorder')
  const current = orders.filter((o) => ['confirmed', 'preparing', 'ready'].includes(o.status))
  const recent = orders.filter((o) => o.status === 'delivered' || o.status === 'cancelled')

  async function advance(order: Order, status: OrderStatus) {
    if (lock.current) return
    lock.current = true
    setPending(order.id)
    setNotice(undefined)
    try {
      const { error } = await client.rpc('set_order_status', {
        p_order_id: order.id,
        p_status: status,
      })
      if (error) {
        setNotice({
          text:
            businessFailure(error.message) ||
            'Não conseguimos atualizar o pedido. Tente novamente.',
          error: true,
        })
      } else {
        setNotice({ text: `Pedido #${order.code} · ${statusLabel[status]}.` })
      }
    } catch {
      setNotice({ text: 'Não conseguimos atualizar o pedido. Tente novamente.', error: true })
    } finally {
      await reload()
      lock.current = false
      setPending(null)
    }
  }

  function renderOrder(order: Order) {
    const action = actionFor(profile.role, order.status)
    return (
      <article key={order.id} className="order-card connected-order">
        <div className="order-top">
          <strong>#{order.code}</strong>
          <span className={`status status-${order.status}`}>
            <span />
            {statusLabel[order.status]}
          </span>
        </div>
        <h3>{order.student?.name ?? 'Aluno'}</h3>
        <p className="muted">
          {order.student?.class_name}
          {!guardian && order.student?.registration ? ` · ${order.student.registration}` : ''}
        </p>
        <p className="connected-order-date">
          {dateLabel(order.service_date)} · {order.pickup?.label ?? 'Venda no balcão'}
        </p>
        {guardian && (
          <p className="muted">Compra em {purchaseDate.format(new Date(order.created_at))}</p>
        )}
        <ul className="order-lines">
          {order.items.map((item) => (
            <li key={item.product_id}>
              <span>
                {item.quantity}× {item.product_name}
              </span>
              {!kitchen && <span>{credit(item.unit_price_cents * item.quantity)} cr</span>}
            </li>
          ))}
        </ul>
        {!kitchen && (
          <p className="order-total">
            <span>Total</span>
            <strong>{credit(order.total_cents)} créditos</strong>
          </p>
        )}
        {action && (
          <button
            className="button primary full"
            disabled={pending !== null || error}
            onClick={() => void advance(order, action.status)}
          >
            {pending === order.id ? 'Atualizando…' : action.label}
          </button>
        )}
      </article>
    )
  }

  return (
    <div className="connected-operation">
      <header className="connected-topbar">
        <div className="connected-brand">
          <span className="brand-mark">
            <Coffee size={23} />
          </span>
          <strong>Cantina Educa</strong>
        </div>
        <button className="button secondary" onClick={logout}>
          <LogOut size={17} /> Sair
        </button>
      </header>
      <main className="connected-main">
        <div className="connected-heading">
          <div>
            <p className="muted">{profile.display_name}</p>
            <h1>{titles[profile.role]}</h1>
          </div>
          <button className="button secondary" onClick={() => void reload()}>
            <RefreshCw size={16} /> Atualizar
          </button>
        </div>
        <p className="notice connected-environment">Homologação com alunos e créditos de teste.</p>
        {error && (
          <p className="connected-error" role="alert">
            A conexão com a cantina falhou. Use Atualizar para tentar de novo.
          </p>
        )}
        {!data && !error && <p role="status">Buscando dados da cantina…</p>}
        {data && (
          <>
            {guardian && student && (
              <>
                <div className="connected-family-nav">
                  <div
                    className="tabs connected-tabs"
                    role="group"
                    aria-label="Portal do responsável"
                  >
                    <button
                      className={guardianTab === 'wallet' ? 'active' : ''}
                      aria-pressed={guardianTab === 'wallet'}
                      onClick={() => setGuardianTab('wallet')}
                    >
                      Carteira e compras
                    </button>
                    <button
                      className={guardianTab === 'preorder' ? 'active' : ''}
                      aria-pressed={guardianTab === 'preorder'}
                      onClick={() => setGuardianTab('preorder')}
                    >
                      Pedido antecipado
                    </button>
                  </div>
                  <label className="connected-student-select">
                    <span id={studentLabelId}>Aluno</span>
                    <select
                      aria-labelledby={studentLabelId}
                      value={student.id}
                      onChange={(event) => setStudentId(event.target.value)}
                    >
                      {data.students.map((item) => (
                        <option value={item.id} key={item.id}>
                          {item.name} · {item.class_name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {guardianTab === 'wallet' && (
                  <WalletPanel
                    key={student.id}
                    client={client}
                    studentId={student.id}
                    wallet={data.wallets.find((wallet) => wallet.student_id === student.id)}
                    userId={profile.id}
                    ordersRevision={data.orders}
                    reload={reload}
                    renderOrder={renderOrder}
                  />
                )}
              </>
            )}
            {guardian && !student && (
              <div className="connected-empty">
                <h2>Nenhum aluno vinculado</h2>
                <p>Peça à escola para liberar o acesso.</p>
              </div>
            )}
            {cashier && (
              <div className="tabs connected-tabs" role="group" aria-label="Operações do balcão">
                <button
                  className={cashierTab === 'sales' ? 'active' : ''}
                  aria-pressed={cashierTab === 'sales'}
                  onClick={() => setCashierTab('sales')}
                >
                  Venda no balcão
                </button>
                <button
                  className={cashierTab === 'pickup' ? 'active' : ''}
                  aria-pressed={cashierTab === 'pickup'}
                  onClick={() => setCashierTab('pickup')}
                >
                  {kitchen ? 'Pedidos' : 'Retiradas'}
                </button>
              </div>
            )}
            {!error && guardian && guardianTab === 'preorder' && student && (
              <PurchasePanel
                key={student.id}
                client={client}
                data={data}
                userId={profile.id}
                student={student}
                wallet={data.wallets.find((wallet) => wallet.student_id === student.id)}
                reload={reload}
              />
            )}
            {!error && cashier && cashierTab === 'sales' && (
              <CardSale client={client} data={data} userId={profile.id} reload={reload} />
            )}
            {notice && (
              <p
                role={notice.error ? 'alert' : 'status'}
                className={notice.error ? 'connected-error' : 'connected-success'}
              >
                {notice.text}
              </p>
            )}

            {guardian && student && guardianTab === 'preorder' && (
              <section className="connected-section" aria-labelledby="my-orders">
                <div className="connected-section-title">
                  <ShoppingBag size={20} />
                  <h2 id="my-orders">Pedidos antecipados</h2>
                </div>
                {preorders.length ? (
                  <div className="orders-grid">{preorders.map(renderOrder)}</div>
                ) : (
                  <p className="connected-empty">
                    Seus pedidos aparecem aqui depois da confirmação.
                  </p>
                )}
              </section>
            )}

            {kitchen && cashierTab === 'pickup' && (
              <section className="connected-section" aria-label="Fila de preparo">
                <div className="kanban">
                  {(['confirmed', 'preparing', 'ready'] as const).map((status) => {
                    const group = current.filter((o) => o.status === status)
                    return (
                      <section className={`kanban-column column-${status}`} key={status}>
                        <h2>
                          <span className="column-dot" />
                          {statusLabel[status]} <span className="count">{group.length}</span>
                        </h2>
                        {group.length ? (
                          group.map(renderOrder)
                        ) : (
                          <p className="column-empty">Nenhum pedido nesta etapa.</p>
                        )}
                      </section>
                    )
                  })}
                </div>
              </section>
            )}

            {cashier && !kitchen && cashierTab === 'pickup' && (
              <section className="connected-section" aria-labelledby="ready-orders">
                <div className="connected-section-title">
                  <CheckCircle2 size={20} />
                  <h2 id="ready-orders">Prontos para retirada</h2>
                </div>
                <p className="muted connected-pickup-hint">
                  Confira o nome e a matrícula do aluno antes de confirmar.
                </p>
                {current.some((o) => o.status === 'ready') ? (
                  <div className="orders-grid">
                    {current.filter((o) => o.status === 'ready').map(renderOrder)}
                  </div>
                ) : (
                  <p className="connected-empty">Nenhum lanche aguardando retirada.</p>
                )}
              </section>
            )}

            {!guardian && cashierTab === 'pickup' && recent.length > 0 && (
              <section className="connected-section" aria-labelledby="completed-orders">
                <div className="connected-section-title">
                  <CheckCircle2 size={20} />
                  <h2 id="completed-orders">Pedidos encerrados recentemente</h2>
                </div>
                <div className="orders-grid">{recent.map(renderOrder)}</div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  )
}
