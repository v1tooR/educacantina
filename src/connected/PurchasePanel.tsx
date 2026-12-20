import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { useId, useRef, useState, type FormEvent } from 'react'
import { Clock3, Minus, Plus, ScanLine, Search, Wallet } from 'lucide-react'
import { Dialog } from '../components/Dialog'
import { FeedbackNotice } from '../components/FeedbackNotice'
import { credit, dateLabel, normalizeSearch } from '../domain/rules'
import type { Tables } from '../lib/database.types'
import {
  businessFailure,
  placeOrder,
  type CantinaClient,
  type Learner,
  type OperationData,
  type Purchase,
} from './repository'
import { readRetryKey } from './retry'

type Props = {
  client: CantinaClient
  data: Pick<OperationData, 'products' | 'slots' | 'restrictions'>
  userId: string
  student: Learner
  wallet?: Tables<'wallets'>
  card?: { token: string; finish: (result: 'sold' | 'invalid' | 'next') => void }
  reload: () => Promise<void>
}

export function PurchasePanel({ client, data, userId, student, wallet, card, reload }: Props) {
  const purchaseFormId = useId()
  const [slotId, setSlotId] = useState('')
  const [cart, setCart] = useState<Record<string, number>>({})
  const [query, setQuery] = useState('')
  const [reviewOpen, setReviewOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()
  const lock = useRef(false)
  const isPreorder = !card
  const channel = isPreorder ? 'preorder' : 'pos'
  const walletBlocked = wallet?.blocked || wallet?.guardian_blocked
  const restricted = new Set(
    data.restrictions.filter((r) => r.student_id === student.id).map((r) => r.product_id),
  )
  const availableSlots = data.slots.filter((s) => s.reserved_count < s.capacity)
  const selectedSlot =
    availableSlots.find((slot) => slot.id === slotId) ?? (!slotId ? availableSlots[0] : undefined)
  const search = normalizeSearch(query)
  const products = data.products.filter((product) =>
    normalizeSearch(`${product.name} ${product.category}`).includes(search),
  )
  const lines = data.products.filter((p) => cart[p.id] > 0)
  const total = lines.reduce((sum, p) => sum + p.price_cents * cart[p.id], 0)
  const units = lines.reduce((sum, p) => sum + cart[p.id], 0)
  const outdated = Object.keys(cart).some(
    (id) => cart[id] > 0 && !data.products.some((p) => p.id === id),
  )
  const unavailable = lines.some(
    (p) => restricted.has(p.id) || (p.stock_remaining !== null && cart[p.id] > p.stock_remaining),
  )
  const canReview = Boolean(
    wallet &&
    !walletBlocked &&
    units &&
    (!isPreorder || availableSlots.length) &&
    !outdated &&
    !unavailable,
  )
  const canOrder = canReview && (!isPreorder || !!selectedSlot)

  function changeQuantity(id: string, delta: number) {
    setNotice(undefined)
    setCart((prev) => ({ ...prev, [id]: Math.max(0, Math.min(20, (prev[id] ?? 0) + delta)) }))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (lock.current || !reviewOpen || !canOrder) return

    lock.current = true
    setBusy(true)
    setNotice(undefined)
    const storageKey = `cantina:purchase:${userId}:${channel}`
    const purchase: Purchase = {
      studentId: student.id,
      intervalId: isPreorder ? selectedSlot!.id : null,
      channel,
      items: lines
        .map((p) => ({ product_id: p.id, quantity: cart[p.id] }))
        .sort((a, b) => a.product_id.localeCompare(b.product_id)),
    }

    try {
      const { data: orderId, error } = await placeOrder(
        client,
        purchase,
        readRetryKey(storageKey, purchase),
        card?.token,
      )
      if (error || !orderId) {
        const expected = error && businessFailure(error.message)
        if (expected) sessionStorage.removeItem(storageKey)
        if (expected === 'Cartão inválido.' && card) {
          card.finish('invalid')
          return
        }
        setNotice({
          text:
            expected ||
            'Não conseguimos confirmar a resposta. Tente confirmar o mesmo pedido novamente.',
          error: true,
        })
        return
      }
      sessionStorage.removeItem(storageKey)
      if (card) {
        card.finish('sold')
        return
      }
      setCart({})
      setReviewOpen(false)
      setNotice({ text: 'Pedido confirmado. A cozinha já pode começar o preparo.' })
    } catch {
      setNotice({
        text: 'Não conseguimos confirmar a resposta. Tente confirmar o mesmo pedido novamente.',
        error: true,
      })
    } finally {
      await reload()
      lock.current = false
      setBusy(false)
    }
  }

  const feedback = notice && <FeedbackNotice {...notice} />

  return (
    <form id={purchaseFormId} className="connected-purchase" onSubmit={submit}>
      <div className="connected-purchase-heading">
        <div>
          <h2>{isPreorder ? 'Escolha o lanche' : student.name}</h2>
          <p>
            {isPreorder
              ? 'Reserve para um intervalo disponível.'
              : `${student.class_name} · ${student.registration}`}
          </p>
        </div>
        {card && (
          <Button
            variant="outline"
            type="button"
            className="button"
            disabled={busy}
            onClick={() => card.finish('next')}
          >
            <ScanLine size={18} aria-hidden="true" /> Ler outra carteirinha
          </Button>
        )}
      </div>
      <div className="connected-wallet" aria-label="Carteira do aluno">
        <Wallet size={23} />
        <div>
          <span>Saldo disponível</span>
          <strong>{wallet ? `${credit(wallet.balance_cents)} cr` : 'Carteira indisponível'}</strong>
        </div>
        {wallet && wallet.daily_limit_cents !== null && (
          <span>Limite diário de {credit(wallet.daily_limit_cents)} cr</span>
        )}
        {walletBlocked && <span>Carteira bloqueada para compras</span>}
      </div>
      {!reviewOpen && feedback}
      {isPreorder && !availableSlots.length && (
        <p className="notice">Sem intervalos disponíveis para novos pedidos.</p>
      )}
      {data.products.length > 0 && (
        <label className="connected-product-search">
          <span>Buscar no cardápio</span>
          <Search size={18} aria-hidden="true" />
          <Input
            type="search"
            placeholder="Produto ou categoria"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      )}
      <div className="connected-products">
        {products.map((p) => {
          const quantity = cart[p.id] ?? 0
          const blocked = restricted.has(p.id)
          return (
            <article className="connected-product" key={p.id}>
              {p.image_path?.startsWith('/menu/') && (
                <img
                  className="connected-food-image"
                  src={p.image_path}
                  alt=""
                  loading="lazy"
                  width="88"
                  height="88"
                />
              )}
              <div>
                <span className="muted">{p.category}</span>
                <h3>{p.name}</h3>
                <p>{p.description}</p>
                {p.dietary_information && <p className="muted">{p.dietary_information}</p>}
                {blocked ? (
                  <p className="muted">Restrito para este aluno</p>
                ) : (
                  p.stock_remaining === 0 && <p className="muted">Esgotado</p>
                )}
              </div>
              <div className="connected-product-price">
                <strong>{credit(p.price_cents)} cr</strong>
                <div className="quantity">
                  <button
                    type="button"
                    disabled={busy || !quantity}
                    aria-label={`Remover ${p.name}`}
                    onClick={() => changeQuantity(p.id, -1)}
                  >
                    <Minus size={16} />
                  </button>
                  <span aria-label="Quantidade">{quantity}</span>
                  <button
                    type="button"
                    disabled={
                      busy ||
                      walletBlocked ||
                      blocked ||
                      quantity >= Math.min(20, p.stock_remaining ?? 20)
                    }
                    aria-label={`Adicionar ${p.name}`}
                    onClick={() => changeQuantity(p.id, 1)}
                  >
                    <Plus size={16} />
                  </button>
                </div>
              </div>
            </article>
          )
        })}
        {!products.length && (
          <p className="connected-empty">
            {search ? 'Nenhum produto encontrado.' : 'O cardápio está vazio.'}
          </p>
        )}
      </div>
      {products.some((p) => p.image_path) && (
        <p className="muted">
          <a
            className="text-primary underline underline-offset-4"
            href="/menu/creditos.txt"
            target="_blank"
            rel="noreferrer"
          >
            Créditos das fotos ilustrativas
          </a>
        </p>
      )}
      {(outdated || unavailable) && (
        <div className="notice" role="status">
          O cardápio mudou. Ajuste as quantidades antes de confirmar.
          <Button variant="outline" type="button" className="button" onClick={() => setCart({})}>
            Esvaziar pedido
          </Button>
        </div>
      )}
      {units > 0 && (
        <div className="connected-checkout">
          <div className="connected-checkout-total">
            <span>
              {units} {units === 1 ? 'item' : 'itens'}
            </span>
            <strong>{credit(total)} cr</strong>
          </div>
          <Button
            variant="default"
            type="button"
            className="button"
            disabled={!canReview || busy}
            onClick={() => {
              setNotice(undefined)
              setReviewOpen(true)
            }}
          >
            {isPreorder ? 'Revisar pedido' : 'Revisar venda'}
          </Button>
        </div>
      )}
      {reviewOpen && (
        <Dialog
          title={isPreorder ? 'Conferir pedido' : 'Conferir venda'}
          onClose={() => {
            if (!busy) setReviewOpen(false)
          }}
        >
          <p>
            {student.name} · {student.class_name}
          </p>
          <div className="checkout-lines">
            {lines.map((line) => (
              <div key={line.id}>
                <span>
                  {cart[line.id]}× {line.name}
                </span>
                <strong>{credit(line.price_cents * cart[line.id])} cr</strong>
              </div>
            ))}
          </div>
          {isPreorder && (
            <label>
              <span className="connected-label">
                <Clock3 size={16} /> Intervalo de retirada
              </span>
              <Select
                value={selectedSlot?.id ?? ''}
                disabled={busy || !availableSlots.length}
                onChange={(event) => {
                  setSlotId(event.target.value)
                  setNotice(undefined)
                }}
              >
                {!selectedSlot && (
                  <option value="">
                    {availableSlots.length ? 'Escolha outro intervalo' : 'Sem horários disponíveis'}
                  </option>
                )}
                {availableSlots.map((slot) => (
                  <option value={slot.id} key={slot.id}>
                    {dateLabel(slot.service_date)} · {slot.label}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <div className="checkout-total">
            <span>Total a descontar</span>
            <strong>{credit(total)} cr</strong>
          </div>
          {walletBlocked && <p role="status">Carteira bloqueada para compras.</p>}
          {(outdated || unavailable) && (
            <p role="status">O cardápio mudou. Volte para ajustar os itens.</p>
          )}
          {feedback}
          <Button
            variant="default"
            type="submit"
            form={purchaseFormId}
            className="button full"
            disabled={!canOrder || busy}
          >
            {busy ? 'Confirmando…' : isPreorder ? 'Confirmar pedido' : 'Confirmar e descontar'}
          </Button>
        </Dialog>
      )}
    </form>
  )
}
