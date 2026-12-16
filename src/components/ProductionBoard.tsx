import { useState, type ReactNode } from 'react'
import { statusLabel, type OrderStatus } from '../domain/model'

const stages = [
  { status: 'confirmed', label: 'Novos' },
  { status: 'preparing', label: 'Em preparo' },
  { status: 'ready', label: 'Prontos' },
] as const

export function ProductionBoard<T extends { status: OrderStatus }>({
  orders,
  renderOrder,
}: {
  orders: T[]
  renderOrder: (order: T) => ReactNode
}) {
  const [stage, setStage] = useState<(typeof stages)[number]['status']>('confirmed')
  const groups = stages.map((step) => ({
    ...step,
    orders: orders.filter((order) => order.status === step.status),
  }))

  return (
    <section className="production-board" aria-label="Fila de preparo">
      <div className="production-stages" role="group" aria-label="Etapas de preparo">
        {groups.map(({ status, label, orders }) => (
          <button
            key={status}
            type="button"
            aria-pressed={stage === status}
            onClick={() => setStage(status)}
          >
            {label} <span>{orders.length}</span>
          </button>
        ))}
      </div>
      <div className="kanban">
        {groups.map(({ status, orders }) => (
          <section
            className={`kanban-column column-${status}`}
            key={status}
            data-stage-active={stage === status}
          >
            <h2>
              <span className="column-dot" aria-hidden="true" />
              {statusLabel[status]} <span className="count">{orders.length}</span>
            </h2>
            {orders.length ? (
              orders.map(renderOrder)
            ) : (
              <p className="column-empty">Nenhum pedido nesta etapa.</p>
            )}
          </section>
        ))}
      </div>
    </section>
  )
}
