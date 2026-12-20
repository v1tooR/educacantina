import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Action, Product, Slot } from './types'
import { money } from './shared'
import { ProductEditor, SlotEditor } from './MenuEditors'
import { Badge } from '@/components/ui/badge'

export function MenuPanel({
  products,
  slots,
  action,
}: {
  products: Product[]
  slots: Slot[]
  action: Action
}) {
  const [product, setProduct] = useState<Product | 'new' | null>(null)
  const [slot, setSlot] = useState<Slot | 'new' | null>(null)
  const current = product === 'new' ? undefined : (product ?? undefined)
  const interval = slot === 'new' ? undefined : (slot ?? undefined)
  return (
    <>
      <section className="admin-box">
        <div className="admin-actions">
          <h2>Produtos e estoque</h2>
          <Button
            variant="default"
            className="button"
            type="button"
            onClick={() => setProduct('new')}
          >
            Novo produto
          </Button>
        </div>
        {product && (
          <ProductEditor
            key={current?.id ?? 'new'}
            product={current}
            action={action}
            close={() => setProduct(null)}
          />
        )}
        <div className="admin-list">
          {products.map((p) => (
            <article className="admin-row" key={p.id}>
              {p.image_path?.startsWith('/menu/') && (
                <img
                  className="connected-food-image"
                  src={p.image_path}
                  width="64"
                  height="64"
                  alt=""
                  loading="lazy"
                />
              )}
              <div>
                <strong>{p.name}</strong>
                <p>
                  {money(p.price_cents)} · {p.stock_remaining ?? 'Sem limite'} em estoque
                </p>
                <Badge variant={p.active ? 'success' : 'secondary'}>
                  {p.active ? 'Ativo' : 'Inativo'}
                </Badge>
              </div>
              <Button
                variant="outline"
                className="button"
                type="button"
                onClick={() => setProduct(p)}
              >
                Editar
              </Button>
            </article>
          ))}
        </div>
      </section>
      <section className="admin-box">
        <div className="admin-actions">
          <h2>Horários de retirada</h2>
          <Button variant="default" className="button" type="button" onClick={() => setSlot('new')}>
            Novo horário
          </Button>
        </div>
        {slot && (
          <SlotEditor
            key={interval?.id ?? 'new'}
            slot={interval}
            action={action}
            close={() => setSlot(null)}
          />
        )}
        <div className="admin-list">
          {slots.map((s) => (
            <article className="admin-row" key={s.id}>
              <div>
                <strong>
                  {s.service_date.split('-').reverse().join('/')} · {s.label}
                </strong>
                <p>
                  {s.starts_at.slice(0, 5)} · {s.reserved_count}/{s.capacity} reservas ·{' '}
                  {s.active ? 'Ativo' : 'Inativo'}
                </p>
              </div>
              <Button variant="outline" type="button" className="button" onClick={() => setSlot(s)}>
                Editar
              </Button>
            </article>
          ))}
        </div>
      </section>
    </>
  )
}
