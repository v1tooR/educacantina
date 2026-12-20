import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { OrderStatusBadge } from '@/components/OrderStatusBadge'
import { MetricCard } from '@/components/ui/metric-card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useCallback, useRef, useState, type FormEvent } from 'react'
import { toast as notification } from 'sonner'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Clock3,
  Coffee,
  Flame,
  History,
  LayoutDashboard,
  Leaf,
  ListChecks,
  Minus,
  Plus,
  Search,
  ScanLine,
  Settings2,
  ShieldCheck,
  ShoppingBag,
  ShoppingBasket,
  Store,
  Users,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react'
import { createDemo } from './seed'
import {
  checkout,
  credit,
  dateLabel,
  normalizeSearch,
  reais,
  schoolDate,
  spentOn,
  transition,
} from '../domain/rules'
import {
  statusLabel,
  type CantinaState,
  type Order,
  type OrderStatus,
  type Role,
} from '../domain/model'
import { Dialog } from '../components/Dialog'
import { FoodArt } from '../components/FoodArt'
import { CardScanner } from '../components/CardScanner'
import { ProductionBoard } from '../components/ProductionBoard'
import { SchoolMark } from '../components/SchoolMark'
import testCard from './carteirinha-demo.png'
import { TestProfilePicker, testProfiles } from './TestProfilePicker'

const menuPhotos: Record<string, string> = {
  bread: '/menu/pao-de-queijo.jpg',
  juice: '/menu/suco-de-laranja.jpg',
  sandwich: '/menu/sanduiche.jpg',
  cake: '/menu/bolo-de-cenoura.jpg',
  fruit: '/menu/salada-de-frutas.jpg',
}

type View = 'home' | 'menu' | 'orders' | 'history' | 'controls' | 'pos' | 'kitchen' | 'admin'
const views = {
  guardian: [
    { id: 'home', label: 'Carteira', icon: LayoutDashboard },
    { id: 'menu', label: 'Pedido antecipado', icon: UtensilsCrossed },
    { id: 'orders', label: 'Compras', icon: ShoppingBag },
    { id: 'history', label: 'Movimentações', icon: History },
    { id: 'controls', label: 'Controle de consumo', icon: ShieldCheck },
  ],
  cashier: [
    { id: 'pos', label: 'Ponto de venda', icon: Store },
    { id: 'orders', label: 'Retiradas', icon: ListChecks },
  ],
  kitchen: [{ id: 'kitchen', label: 'Central de produção', icon: Flame }],
  admin: [
    { id: 'admin', label: 'Visão da cantina', icon: LayoutDashboard },
    { id: 'orders', label: 'Pedidos', icon: ShoppingBag },
    { id: 'kitchen', label: 'Central de produção', icon: Flame },
    { id: 'pos', label: 'Ponto de venda', icon: Store },
  ],
} as const
export function DemoApp({ schoolAccessUrl }: { schoolAccessUrl?: string }) {
  const [state, setState] = useState<CantinaState>(() => createDemo())
  const current = useRef(state)
  const [showProfiles, setShowProfiles] = useState(true)
  const [role, setRole] = useState<Role>('guardian')
  const [view, setView] = useState<View>('home')
  const [familyStudentId, setFamilyStudentId] = useState('theo')
  const [scannedStudentId, setScannedStudentId] = useState<string | null>(null)
  const [category, setCategory] = useState('Todos')
  const [query, setQuery] = useState('')
  const [cart, setCart] = useState<Record<string, number>>({})
  const [modal, setModal] = useState<'topup' | 'checkout' | 'help' | 'alerts' | null>(null)
  const [topupAmount, setTopupAmount] = useState(5000)
  const [slotId, setSlotId] = useState('morning')
  const [error, setError] = useState('')
  const requestKey = useRef(crypto.randomUUID())
  const studentId = (view === 'pos' ? scannedStudentId : familyStudentId) ?? familyStudentId
  const student = state.students.find((s) => s.id === studentId)!
  const cartItems = state.products
    .filter((p) => cart[p.id])
    .map((p) => ({ ...p, quantity: cart[p.id] }))
  const cartCount = cartItems.reduce((sum, p) => sum + p.quantity, 0)
  const cartTotal = cartItems.reduce((sum, p) => sum + p.priceCents * p.quantity, 0)
  const studentOrders = state.orders.filter((o) => o.studentId === studentId)
  const visibleOrders = role === 'guardian' ? studentOrders : state.orders
  const today = schoolDate()
  const nextOrders = studentOrders.filter((o) => !['cancelled', 'delivered'].includes(o.status))
  function notify(message: string) {
    notification.success(message)
  }
  function mutate(fn: (s: CantinaState) => CantinaState): boolean {
    try {
      const next = fn(current.current)
      current.current = next
      setState(next)
      setError('')
      return true
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Não foi possível concluir.'
      setError(message)
      notification.error(message)
      return false
    }
  }
  function navigate(next: View) {
    if (view === 'pos' && next !== view) resetCard()
    if (next !== view) window.scrollTo(0, 0)
    setView(next)
    setQuery('')
    setError('')
  }
  function chooseRole(next: Role) {
    setRole(next)
    navigate(views[next][0].id)
    resetCard()
    requestKey.current = crypto.randomUUID()
    setShowProfiles(false)
    window.scrollTo(0, 0)
  }
  function chooseStudent(next: string) {
    setFamilyStudentId(next)
    setCart({})
    setError('')
    requestKey.current = crypto.randomUUID()
  }
  function resetCard() {
    setScannedStudentId(null)
    setCart({})
    setError('')
  }
  const readCard = useCallback((code: string) => {
    const match = current.current.students.find(
      (item) => `CANTINA-EDUCA-DEMO:${item.registration}` === code.trim(),
    )
    if (!match) {
      setError('Carteirinha inválida. Use o QR da demonstração.')
      return
    }
    setCart({})
    setError('')
    requestKey.current = crypto.randomUUID()
    setScannedStudentId(match.id)
  }, [])
  function toggleSpending() {
    const spendingBlocked = !student.spendingBlocked
    mutate((s) => ({
      ...s,
      students: s.students.map((item) =>
        item.id === studentId ? { ...item, spendingBlocked } : item,
      ),
    }))
    setCart({})
    notify(spendingBlocked ? 'Novas compras bloqueadas.' : 'Compras liberadas.')
  }
  function changeCart(id: string, delta: number) {
    setCart((c) => ({ ...c, [id]: Math.max(0, Math.min(20, (c[id] ?? 0) + delta)) }))
    requestKey.current = crypto.randomUUID()
    setError('')
  }
  function confirmOrder() {
    if (view === 'pos' && !scannedStudentId) return
    if (
      mutate((s) =>
        checkout(s, {
          studentId,
          items: cartItems.map((p) => ({ productId: p.id, quantity: p.quantity })),
          channel: view === 'pos' ? 'pos' : 'preorder',
          slotId: view === 'pos' ? null : slotId,
          idempotencyKey: requestKey.current,
        }),
      )
    ) {
      setCart({})
      setModal(null)
      notify(
        view === 'pos'
          ? 'Venda registrada e lanche entregue. Saldo atualizado.'
          : 'Lanche combinado! Seu pedido já está na cozinha.',
      )
      if (view === 'pos') resetCard()
      else navigate('orders')
    }
  }
  function changeStatus(order: Order, next: OrderStatus) {
    if (mutate((s) => transition(s, order.id, next, role)))
      notify(`Pedido #${order.code}: ${statusLabel[next].toLowerCase()}.`)
  }
  function simulateTopup() {
    mutate((s) => ({
      ...s,
      students: s.students.map((p) =>
        p.id === studentId ? { ...p, balanceCents: p.balanceCents + topupAmount } : p,
      ),
      movements: [
        {
          id: crypto.randomUUID(),
          studentId,
          kind: 'topup',
          amountCents: topupAmount,
          label: 'Recarga fictícia',
          createdAt: new Date().toISOString(),
          referenceId: crypto.randomUUID(),
        },
        ...s.movements,
      ],
    }))
    setModal(null)
    notify(`${credit(topupAmount)} créditos fictícios adicionados. Nenhum Pix foi gerado.`)
  }
  function saveControls(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const text = String(data.get('limit') ?? '')
      .trim()
      .replace(',', '.')
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(text)) {
      notification.error('Informe um limite válido, com até duas casas decimais.')
      return
    }
    const value = Math.round(Number(text) * 100)
    mutate((s) => ({
      ...s,
      students: s.students.map((p) =>
        p.id === studentId
          ? { ...p, dailyLimitCents: value, blockedProductIds: data.getAll('blocked').map(String) }
          : p,
      ),
    }))
    notify('Limite e produtos permitidos atualizados na demonstração.')
  }
  function productGrid() {
    const search = normalizeSearch(query)
    const products = state.products.filter(
      (p) =>
        p.active &&
        (category === 'Todos' || p.category === category) &&
        normalizeSearch(`${p.name} ${p.category}`).includes(search),
    )
    return (
      <>
        <div className="menu-toolbar">
          <div className="tabs" aria-label="Categorias">
            {['Todos', 'Salgados', 'Bebidas', 'Doces', 'Frutas'].map((c) => (
              <button
                key={c}
                className={c === category ? 'active' : ''}
                onClick={() => setCategory(c)}
                aria-pressed={c === category}
              >
                {c}
              </button>
            ))}
          </div>
          <label className="search">
            <Search size={17} />
            <Input
              aria-label="Buscar produto"
              placeholder="Buscar no cardápio"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
        <div className="product-grid">
          {products.map((p) => {
            const blocked = student.spendingBlocked || student.blockedProductIds.includes(p.id)
            return (
              <article className={`product ${blocked ? 'is-blocked' : ''}`} key={p.id}>
                <div className={`product-image bg-${p.illustration}`}>
                  {menuPhotos[p.id] ? (
                    <img className="product-photo" src={menuPhotos[p.id]} alt="" loading="lazy" />
                  ) : (
                    <FoodArt kind={p.illustration} />
                  )}
                </div>
                <div className="product-info">
                  <span className="category-label">{p.category}</span>
                  <h3>{p.name}</h3>
                  <p>{p.description}</p>
                  {blocked && (
                    <span className="product-restriction">Bloqueado para este aluno</span>
                  )}
                  <details className="allergens">
                    <summary>Ingredientes e alérgenos</summary>
                    <p>{p.allergens} Informações ilustrativas; confirme com a cantina.</p>
                  </details>
                  <div className="product-bottom">
                    <strong>
                      {credit(p.priceCents)} <span>créditos</span>
                    </strong>
                    {cart[p.id] ? (
                      <div className="quantity">
                        <button
                          onClick={() => changeCart(p.id, -1)}
                          aria-label={`Remover ${p.name}`}
                        >
                          <Minus size={15} />
                        </button>
                        <span aria-live="polite">{cart[p.id]}</span>
                        <button
                          disabled={blocked || cart[p.id] >= 20 || cart[p.id] >= p.stock}
                          onClick={() => changeCart(p.id, 1)}
                          aria-label={`Adicionar ${p.name}`}
                        >
                          <Plus size={15} />
                        </button>
                      </div>
                    ) : (
                      <button
                        className="add-button"
                        disabled={blocked || p.stock < 1}
                        aria-label={`Adicionar ${p.name}`}
                        onClick={() => changeCart(p.id, 1)}
                      >
                        <Plus size={19} />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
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
        {!products.length && (
          <div className="empty">
            <Search />
            <h3>Nenhum produto encontrado</h3>
            <p>Tente outro nome ou escolha outra categoria.</p>
            <Button
              variant="link"
              size="sm"
              className="text-button"
              onClick={() => {
                setQuery('')
                setCategory('Todos')
              }}
            >
              Ver todo o cardápio
            </Button>
          </div>
        )}
      </>
    )
  }
  function orderCard(order: Order) {
    const owner = state.students.find((s) => s.id === order.studentId)!
    return (
      <article key={order.id} className="order-card">
        <div className="order-top">
          <strong>#{order.code}</strong>
          <OrderStatusBadge status={order.status} />
        </div>
        <h3>{owner.name}</h3>
        <p className="muted">
          {owner.className} · {dateLabel(order.date)} ·{' '}
          {order.channel === 'pos'
            ? 'Compra no balcão'
            : state.slots.find((s) => s.id === order.slotId)?.label}
        </p>
        <ul className="order-lines">
          {order.items.map((i) => (
            <li key={i.productId}>
              <span>
                {i.quantity}× {i.name}
              </span>
              <span>{credit(i.priceCents * i.quantity)} cr</span>
            </li>
          ))}
        </ul>
        <div className="order-total">
          <span>Total</span>
          <strong>{credit(order.totalCents)} créditos</strong>
        </div>
        {(role === 'kitchen' || role === 'admin') &&
          ['confirmed', 'preparing'].includes(order.status) && (
            <Button
              variant="default"
              className="button full"
              onClick={() =>
                changeStatus(order, order.status === 'confirmed' ? 'preparing' : 'ready')
              }
            >
              {order.status === 'confirmed' ? <Flame size={16} /> : <Check size={16} />}
              {order.status === 'confirmed' ? 'Começar preparo' : 'Marcar como pronto'}
            </Button>
          )}
        {(role === 'cashier' || role === 'admin') && order.status === 'ready' && (
          <Button
            variant="default"
            className="button full"
            onClick={() => changeStatus(order, 'delivered')}
          >
            <CheckCircle2 size={17} />
            Confirmar entrega
          </Button>
        )}
        {role === 'admin' && order.status === 'confirmed' && (
          <Button
            variant="link"
            size="sm"
            className="text-button danger"
            onClick={() => changeStatus(order, 'cancelled')}
          >
            Cancelar e devolver créditos
          </Button>
        )}
      </article>
    )
  }

  if (showProfiles)
    return <TestProfilePicker onSelect={chooseRole} schoolAccessUrl={schoolAccessUrl} />

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          href="#inicio"
          className="brand"
          onClick={(e) => {
            e.preventDefault()
            navigate(views[role][0].id)
          }}
        >
          <span className="brand-mark">
            <Coffee size={24} />
          </span>
          <span>
            Cantina
            <span className="brand-educa">
              Educa<span className="brand-dot">.</span>
            </span>
          </span>
        </a>
        <div className="school-brand">
          <SchoolMark />
        </div>
        <nav aria-label="Navegação principal">
          {views[role].map((item) => (
            <button
              key={item.id}
              className={view === item.id ? 'nav-item active' : 'nav-item'}
              onClick={() => navigate(item.id)}
              aria-current={view === item.id ? 'page' : undefined}
            >
              <item.icon size={19} />
              <span>{item.label}</span>
              {view === item.id && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="support">
            <span className="support-icon">
              <Coffee size={22} />
            </span>
            <h3>Um intervalo mais leve.</h3>
            <p>
              A gente cuida do lanche.
              <br />
              Você acompanha de perto.
            </p>
            <button onClick={() => setModal('help')}>
              Como funciona <ChevronRight size={15} />
            </button>
          </div>
          <button className="nav-item help-link" onClick={() => setModal('help')}>
            <CircleHelp size={18} />
            Ajuda com a cantina
          </button>
          <div className="user">
            <span className="avatar small">
              {role === 'guardian'
                ? 'JO'
                : role === 'kitchen'
                  ? 'CZ'
                  : role === 'cashier'
                    ? 'BL'
                    : 'AD'}
            </span>
            <div>
              <strong>{role === 'guardian' ? 'Juliana Oliveira' : testProfiles[role].label}</strong>
              <span>{testProfiles[role].email}</span>
            </div>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <div className="demo-banner">
          <span>
            <span className="demo-dot" />
            {testProfiles[role].label} · Modo de teste
          </span>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 shrink-0 px-3"
            onClick={() => {
              setModal(null)
              setShowProfiles(true)
              window.scrollTo(0, 0)
            }}
          >
            <Users aria-hidden /> Trocar perfil
          </Button>
        </div>
        <header className="topbar">
          <div className="demo-header-mark">
            <SchoolMark /> <strong>Cantina Educa</strong>
          </div>
          <div className="breadcrumb">
            <Coffee size={17} />
            <span>Cantina Educa</span>
            <ChevronRight size={14} />
            <strong>{views[role].find((i) => i.id === view)?.label ?? 'Pedidos'}</strong>
          </div>
          <div className="header-actions">
            <span className="header-date">
              {new Intl.DateTimeFormat('pt-BR', {
                day: 'numeric',
                month: 'long',
                timeZone: 'America/Sao_Paulo',
              }).format(new Date())}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="icon-button notification"
              aria-label="Ver avisos"
              onClick={() => setModal('alerts')}
            >
              <Bell size={19} />
              {state.students.some((s) => s.balanceCents < 1500) && <span />}
            </Button>
            <span className="avatar tiny">{role === 'guardian' ? 'J' : 'E'}</span>
          </div>
        </header>
        <main className="main" id="inicio">
          <div className="page-heading">
            <div>
              <h1>
                {view === 'home'
                  ? 'Olá, Juliana'
                  : view === 'menu'
                    ? 'O que vai no lanche?'
                    : view === 'orders'
                      ? role === 'guardian'
                        ? 'Meus pedidos'
                        : 'Pedidos e retiradas'
                      : view === 'history'
                        ? 'Cada crédito, de perto.'
                        : view === 'controls'
                          ? 'Você acompanha. Você escolhe.'
                          : view === 'kitchen'
                            ? 'Hora de preparar.'
                            : view === 'pos'
                              ? 'Balcão da cantina'
                              : 'A cantina em movimento.'}
                <span className="heading-dot">{view === 'home' ? '.' : ''}</span>
              </h1>
              <p className="page-description">
                {view === 'home'
                  ? 'Saldo, compras e controle de consumo.'
                  : view === 'kitchen'
                    ? 'Pedidos confirmados, do preparo à retirada.'
                    : view === 'pos'
                      ? 'Leia a carteirinha do aluno antes de registrar a venda.'
                      : view === 'admin'
                        ? 'Acompanhe os pedidos e o consumo desta demonstração.'
                        : null}
              </p>
            </div>
            {role === 'guardian' && (
              <Button
                variant="outline"
                className="button desktop-action"
                onClick={() => navigate('orders')}
              >
                <ShoppingBag size={16} />
                Ver compras
              </Button>
            )}
          </div>

          {role === 'guardian' && (
            <div className="student-picker" role="group" aria-label="Selecionar aluno">
              {state.students.map((s) => (
                <button
                  aria-label={`Selecionar ${s.name}, ${s.className}`}
                  aria-pressed={studentId === s.id}
                  className={studentId === s.id ? 'student-chip active' : 'student-chip'}
                  key={s.id}
                  onClick={() => chooseStudent(s.id)}
                >
                  <span className={`avatar ${s.id === 'alice' ? 'pink' : 'blue'}`}>
                    {s.name[0]}
                  </span>
                  <span>
                    <strong>{s.name.split(' ')[0]}</strong>
                    <small>{s.className}</small>
                  </span>
                  {studentId === s.id && <CheckCircle2 size={16} />}
                </button>
              ))}
              <span className="family-note">
                <Users size={15} />
                Alunos da demonstração
              </span>
            </div>
          )}

          {view === 'home' && (
            <>
              <div className="overview-grid">
                <section className="wallet-card">
                  <div className="wallet-top">
                    <span className="wallet-icon">
                      <Wallet size={21} />
                    </span>
                    <span>Carteira do {student.name.split(' ')[0]}</span>
                    <span className="wallet-active">
                      <span />
                      {student.spendingBlocked ? 'Bloqueada' : 'Ativa'}
                    </span>
                  </div>
                  <div className="balance">
                    {credit(student.balanceCents)}
                    <span>créditos disponíveis</span>
                  </div>
                  <div className="wallet-rule" />
                  <div className="wallet-footer">
                    <span>1 crédito = R$ 1,00</span>
                    <button onClick={() => setModal('topup')}>
                      <Plus size={17} />
                      Recarregar
                    </button>
                  </div>
                  <div className="wallet-decoration" aria-hidden="true">
                    <Coffee />
                  </div>
                </section>
                <section className="consumption-card">
                  <div className="section-top">
                    <span className="mini-icon">
                      <ShieldCheck size={19} />
                    </span>
                    <h2>Consumo de hoje</h2>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="icon-button"
                      aria-label="Ajustar limite"
                      onClick={() => navigate('controls')}
                    >
                      <Settings2 size={17} />
                    </Button>
                  </div>
                  <p className="consumption-amount">
                    <strong>{credit(spentOn(state, studentId, today))}</strong>
                    <span>
                      {' '}
                      de{' '}
                      {student.dailyLimitCents === null
                        ? 'sem limite'
                        : `${credit(student.dailyLimitCents)} créditos`}
                    </span>
                  </p>
                  <div className="progress">
                    <span
                      style={{
                        width: `${Math.min(100, (spentOn(state, studentId, today) / (student.dailyLimitCents || 1)) * 100)}%`,
                      }}
                    />
                  </div>
                  <p>O limite também vale para os pedidos antecipados, na data da retirada.</p>
                  <Button
                    variant="link"
                    size="sm"
                    className="text-button"
                    onClick={() => navigate('controls')}
                  >
                    Ajustar limite e permissões <ChevronRight size={14} />
                  </Button>
                  <Button
                    variant="outline"
                    className="button spending-toggle"
                    onClick={toggleSpending}
                  >
                    <ShieldCheck size={16} aria-hidden="true" />
                    {student.spendingBlocked ? 'Desbloquear compras' : 'Bloquear compras'}
                  </Button>
                </section>
                <section className="next-order-card">
                  <div className="section-top">
                    <span className="mini-icon pink-icon">
                      <ShoppingBag size={19} />
                    </span>
                    <h2>Próximo lanche</h2>
                  </div>
                  {nextOrders[0] ? (
                    <>
                      <p className="next-title">Pedido #{nextOrders[0].code}</p>
                      <p>
                        {dateLabel(nextOrders[0].date)} ·{' '}
                        {state.slots.find((s) => s.id === nextOrders[0].slotId)?.label}
                      </p>
                      <OrderStatusBadge status={nextOrders[0].status} />
                      <Button
                        variant="link"
                        size="sm"
                        className="text-button"
                        onClick={() => navigate('orders')}
                      >
                        Acompanhar pedido <ChevronRight size={14} />
                      </Button>
                    </>
                  ) : (
                    <>
                      <p className="next-title">Que tal deixar combinado?</p>
                      <p>
                        Escolha o lanche e o intervalo.
                        <br />A cantina prepara antes do sinal.
                      </p>
                      <Button
                        variant="link"
                        size="sm"
                        className="text-button"
                        onClick={() => navigate('menu')}
                      >
                        Fazer primeiro pedido <ChevronRight size={14} />
                      </Button>
                    </>
                  )}
                </section>
              </div>
              {student.balanceCents < 1500 && (
                <div className="notice">
                  <Bell size={18} />
                  <span>
                    O saldo de {student.name.split(' ')[0]} está baixo. Recarregue para os próximos
                    lanches.
                  </span>
                  <Button
                    variant="link"
                    size="sm"
                    className="text-button"
                    onClick={() => setModal('topup')}
                  >
                    Recarregar
                  </Button>
                </div>
              )}
              <div className="section-heading">
                <div>
                  <h2>Compras recentes</h2>
                </div>
                <Button
                  variant="link"
                  size="sm"
                  className="text-button"
                  onClick={() => navigate('orders')}
                >
                  Ver todas <ChevronRight size={16} />
                </Button>
              </div>
              {studentOrders.length ? (
                <div className="orders-grid">{studentOrders.slice(0, 3).map(orderCard)}</div>
              ) : (
                <p className="notice">As compras deste aluno aparecerão aqui.</p>
              )}
            </>
          )}
          {view === 'menu' && (
            <>
              {student.spendingBlocked && (
                <p className="notice">As compras deste aluno estão bloqueadas.</p>
              )}
              {productGrid()}
              <p className="food-notice">
                <Leaf size={16} />
                Informações alimentares ilustrativas. A equipe deve conferir os alimentos e as
                restrições no atendimento.
              </p>
            </>
          )}
          {view === 'pos' && !scannedStudentId && (
            <>
              <CardScanner locked={false} onRead={readCard} sampleCard={testCard} />
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
            </>
          )}
          {view === 'pos' && scannedStudentId && (
            <>
              <div className="pos-info">
                <div>
                  <strong>{student.name}</strong>
                  <span>
                    {student.className} · {student.registration}
                  </span>
                </div>
                <div>
                  <small>Saldo disponível</small>
                  <strong>{credit(student.balanceCents)} cr</strong>
                </div>
                <div>
                  <small>Consumo de hoje</small>
                  <strong>
                    {credit(spentOn(state, studentId, today))} /{' '}
                    {credit(student.dailyLimitCents ?? 0)} cr
                  </strong>
                </div>
              </div>
              <Button variant="outline" className="button" onClick={resetCard}>
                <ScanLine size={18} aria-hidden="true" /> Ler outra carteirinha
              </Button>
              {student.spendingBlocked && (
                <p className="notice">As compras deste aluno estão bloqueadas.</p>
              )}
              {productGrid()}
            </>
          )}
          {view === 'orders' && (
            <>
              {visibleOrders.length ? (
                <div className="orders-grid">{visibleOrders.map(orderCard)}</div>
              ) : (
                <div className="empty">
                  <ShoppingBag />
                  <h2>O primeiro pedido começa aqui.</h2>
                  <p>
                    {role === 'guardian'
                      ? 'Escolha um lanche e combine a retirada na cantina.'
                      : 'Faça um pedido como responsável para acompanhar a operação.'}
                  </p>
                  <Button
                    variant="default"
                    className="button"
                    onClick={() =>
                      role === 'guardian' ? navigate('menu') : chooseRole('guardian')
                    }
                  >
                    Escolher um lanche
                  </Button>
                </div>
              )}
            </>
          )}
          {view === 'kitchen' && (
            <>
              <section className="production-summary">
                <div>
                  <Flame size={22} />
                  <h2>O que preparar</h2>
                </div>
                {state.products
                  .map((p) => ({
                    ...p,
                    quantity: state.orders
                      .filter((o) => ['confirmed', 'preparing'].includes(o.status))
                      .flatMap((o) => o.items)
                      .filter((i) => i.productId === p.id)
                      .reduce((sum, i) => sum + i.quantity, 0),
                  }))
                  .filter((p) => p.quantity)
                  .map((p) => (
                    <span key={p.id}>
                      <strong>{p.quantity}</strong>
                      {p.name}
                    </span>
                  ))}
                {!state.orders.some((o) => ['confirmed', 'preparing'].includes(o.status)) && (
                  <p>Sem itens pendentes de preparo.</p>
                )}
              </section>
              <ProductionBoard orders={state.orders} renderOrder={orderCard} />
              <p className="muted">
                A entrega é confirmada no balcão após a conferência do aluno. Nesta versão, as
                atualizações são compartilhadas apenas nesta aba.
              </p>
            </>
          )}
          {view === 'history' && (
            <section className="history-panel">
              <div className="section-heading">
                <div>
                  <h2>Movimentações de {student.name.split(' ')[0]}</h2>
                  <p>Recargas, compras e devoluções de créditos.</p>
                </div>
                <span className="muted">Saldo: {credit(student.balanceCents)} cr</span>
              </div>
              {state.movements
                .filter((m) => m.studentId === studentId)
                .map((m) => (
                  <div className="movement" key={m.id}>
                    <span className={`movement-icon ${m.amountCents > 0 ? 'positive' : ''}`}>
                      {m.amountCents > 0 ? <ArrowDownLeft size={19} /> : <ArrowUpRight size={19} />}
                    </span>
                    <div>
                      <strong>{m.label}</strong>
                      <small>
                        {new Intl.DateTimeFormat('pt-BR', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                          timeZone: 'America/Sao_Paulo',
                        }).format(new Date(m.createdAt))}
                      </small>
                    </div>
                    <strong className={m.amountCents > 0 ? 'positive-text' : ''}>
                      {m.amountCents > 0 ? '+' : '−'}
                      {credit(Math.abs(m.amountCents))} cr
                    </strong>
                  </div>
                ))}
              {!state.movements.some((m) => m.studentId === studentId) && (
                <div className="empty">
                  <History />
                  <h3>Ainda sem movimentações.</h3>
                  <p>As compras e recargas deste aluno aparecerão aqui.</p>
                </div>
              )}
            </section>
          )}
          {view === 'controls' && (
            <form className="controls-panel" key={studentId} onSubmit={saveControls}>
              <h2>Combinados para {student.name.split(' ')[0]}</h2>
              <p>
                O limite considera a data em que o lanche será consumido, inclusive em pedidos
                antecipados.
              </p>
              <label className="limit-label">
                Limite diário em créditos
                <Input
                  name="limit"
                  type="text"
                  inputMode="decimal"
                  defaultValue={(student.dailyLimitCents ?? 0) / 100}
                  required
                />
                <small>Use 0 para impedir novas compras. 1 crédito = R$ 1,00.</small>
              </label>
              <h3>Produtos bloqueados</h3>
              <p>Marque o que este aluno não pode comprar.</p>
              {state.products.map((p) => (
                <label className="restriction" key={p.id}>
                  <input
                    type="checkbox"
                    name="blocked"
                    value={p.id}
                    defaultChecked={student.blockedProductIds.includes(p.id)}
                  />
                  <span>{p.name}</span>
                  <span className="muted">{p.category}</span>
                </label>
              ))}
              <div className="notice">
                Esses controles auxiliam a equipe. Restrições alimentares também devem ser
                comunicadas diretamente à cantina.
              </div>
              <Button variant="default" className="button">
                <Check size={17} />
                Salvar combinados
              </Button>
            </form>
          )}
          {view === 'admin' && (
            <>
              <ul className="admin-stats">
                {[
                  {
                    label: 'Vendas confirmadas',
                    value: `${credit(state.orders.filter((o) => o.status !== 'cancelled').reduce((sum, o) => sum + o.totalCents, 0))} cr`,
                    icon: ShoppingBasket,
                  },
                  {
                    label: 'Pedidos antecipados',
                    value: state.orders.filter(
                      (o) => o.channel === 'preorder' && o.status !== 'cancelled',
                    ).length,
                    icon: Clock3,
                  },
                  {
                    label: 'Vendas no balcão',
                    value: state.orders.filter((o) => o.channel === 'pos').length,
                    icon: Store,
                  },
                  {
                    label: 'Créditos disponíveis',
                    value: `${credit(state.students.reduce((sum, s) => sum + s.balanceCents, 0))} cr`,
                    icon: Wallet,
                  },
                ].map((m) => (
                  <MetricCard key={m.label} label={m.label} value={m.value} icon={m.icon} />
                ))}
              </ul>
              <div className="admin-columns">
                <section className="table-panel">
                  <h2>Disponibilidade do cardápio</h2>
                  <Table className="whitespace-nowrap">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Produto</TableHead>
                        <TableHead>Preço</TableHead>
                        <TableHead>Em estoque</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {state.products.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell>{p.name}</TableCell>
                          <TableCell>{credit(p.priceCents)} cr</TableCell>
                          <TableCell>{p.stock} un.</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </section>
                <section className="table-panel">
                  <h2>Próximos intervalos</h2>
                  {state.slots.map((slot) => (
                    <div className="slot-row" key={slot.id}>
                      <Clock3 size={18} />
                      <div>
                        <strong>{slot.label}</strong>
                        <p>
                          {dateLabel(slot.date)} · {slot.reserved} de {slot.capacity} pedidos
                        </p>
                        <div className="progress">
                          <span style={{ width: `${(slot.reserved / slot.capacity) * 100}%` }} />
                        </div>
                      </div>
                    </div>
                  ))}
                  <div className="notice">
                    Pix e split ainda não habilitados. Nenhuma movimentação desta tela representa
                    dinheiro real.
                  </div>
                </section>
              </div>
              <div className="section-heading">
                <div>
                  <h2>Pedidos da operação</h2>
                  <p>Preparo, entrega e cancelamento com devolução de créditos.</p>
                </div>
              </div>
              <div className="orders-grid">{state.orders.map(orderCard)}</div>
              {!state.orders.length && (
                <div className="empty compact">
                  <ShoppingBag />
                  <p>Os pedidos vão aparecer conforme você explorar a demonstração.</p>
                </div>
              )}
            </>
          )}
          <footer className="page-footer">
            <span>
              <Coffee size={15} />
              Cantina Educa
            </span>
            <button onClick={() => setModal('help')}>Precisa de ajuda?</button>
          </footer>
        </main>
      </div>
      <nav className="mobile-nav" aria-label="Navegação no celular">
        {views[role].map((item) => (
          <button
            key={item.id}
            aria-current={view === item.id ? 'page' : undefined}
            className={view === item.id ? 'active' : ''}
            onClick={() => navigate(item.id)}
          >
            <item.icon size={19} />
            <span>
              {item.id === 'history'
                ? 'Histórico'
                : item.id === 'controls'
                  ? 'Controles'
                  : item.id === 'home'
                    ? 'Início'
                    : item.id === 'orders' && role === 'guardian'
                      ? 'Compras'
                      : item.id === 'menu'
                        ? 'Antecipar'
                        : item.label}
            </span>
          </button>
        ))}
      </nav>
      {cartCount > 0 && (view === 'menu' || (view === 'pos' && scannedStudentId)) && (
        <div className="cart-bar">
          <div>
            <span className="cart-count">
              <ShoppingBasket size={19} />
              <b>{cartCount}</b>
            </span>
            <div>
              <strong>
                {cartCount} {cartCount === 1 ? 'item para o lanche' : 'itens para o lanche'}
              </strong>
              <span>
                {student.name.split(' ')[0]} · {credit(cartTotal)} créditos
              </span>
            </div>
          </div>
          <button
            onClick={() => {
              setError('')
              setModal('checkout')
            }}
          >
            {view === 'pos' ? 'Conferir venda' : 'Escolher horário'}
            <ChevronRight size={18} />
          </button>
        </div>
      )}
      {modal === 'checkout' && (
        <Dialog
          title={view === 'pos' ? 'Conferir venda' : 'Quase na hora do lanche.'}
          onClose={() => setModal(null)}
        >
          <p className="muted">
            Para {student.name} · {student.className}
          </p>
          <div className="checkout-lines">
            {cartItems.map((p) => (
              <div key={p.id}>
                <span>
                  {p.quantity}× {p.name}
                </span>
                <strong>{credit(p.priceCents * p.quantity)} cr</strong>
              </div>
            ))}
          </div>
          {view !== 'pos' && (
            <label>
              Quando retirar?
              <Select
                value={slotId}
                onChange={(e) => {
                  setSlotId(e.target.value)
                  requestKey.current = crypto.randomUUID()
                  setError('')
                }}
              >
                {state.slots.map((s) => (
                  <option key={s.id} value={s.id}>
                    {dateLabel(s.date)} · {s.label} ({s.capacity - s.reserved} vagas)
                  </option>
                ))}
              </Select>
            </label>
          )}
          <div className="checkout-total">
            <span>Total do lanche</span>
            <strong>{credit(cartTotal)} créditos</strong>
          </div>
          <p className="muted">
            Saldo atual: {credit(student.balanceCents)} cr. Os créditos são debitados na
            confirmação.
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <Button variant="default" className="button full" onClick={confirmOrder}>
            <CheckCircle2 size={18} />
            {view === 'pos' ? 'Confirmar e descontar' : 'Confirmar pedido'}
          </Button>
          <p className="dialog-note">Demonstração: somente créditos fictícios.</p>
        </Dialog>
      )}
      {modal === 'topup' && (
        <Dialog
          title={`Mais lanches para ${student.name.split(' ')[0]}.`}
          onClose={() => setModal(null)}
        >
          <p>Escolha um valor para experimentar a carteira.</p>
          <div className="topup-options">
            {[3000, 5000, 10000].map((value) => (
              <button
                key={value}
                className={value === topupAmount ? 'active' : ''}
                onClick={() => setTopupAmount(value)}
              >
                {reais(value)}
              </button>
            ))}
          </div>
          <div className="topup-summary">
            <Wallet size={26} />
            <strong>{credit(topupAmount)} créditos</strong>
            <span>O valor integral vai para o aluno.</span>
          </div>
          <div className="notice">
            Esta é uma simulação. Nenhum QR Code Pix é emitido, nenhum pagamento é solicitado e
            nenhum valor real é movimentado.
          </div>
          <Button variant="default" className="button full" onClick={simulateTopup}>
            Adicionar créditos fictícios
          </Button>
        </Dialog>
      )}
      {modal === 'alerts' && (
        <Dialog title="Avisos da cantina" onClose={() => setModal(null)}>
          {state.students
            .filter((s) => s.balanceCents < 1500)
            .map((s) => (
              <div className="notice" key={s.id}>
                <Bell size={20} />
                <p>
                  <strong>Saldo baixo de {s.name.split(' ')[0]}</strong>
                  <br />
                  Restam {credit(s.balanceCents)} créditos.
                </p>
              </div>
            ))}
          <p>
            Na demonstração, os avisos refletem os saldos desta aba. Notificações em tempo real
            serão conectadas na homologação.
          </p>
        </Dialog>
      )}
      {modal === 'help' && (
        <Dialog title="Um intervalo mais simples." onClose={() => setModal(null)}>
          <ol className="help-steps">
            <li>Selecione um filho e adicione os produtos ao lanche.</li>
            <li>Escolha o intervalo e confirme com os créditos disponíveis.</li>
            <li>Toque em “Trocar perfil”, escolha Cozinha e acompanhe o preparo.</li>
            <li>No Balcão, confira o aluno e confirme a entrega.</li>
          </ol>
          <p>
            O mesmo saldo também serve para compras feitas diretamente no balcão. Limites e produtos
            bloqueados valem nos dois caminhos.
          </p>
          <div className="notice">
            Dados fictícios, mantidos apenas nesta aba. Recarregar a página reinicia a demonstração.
            A troca de perfil serve só para explorar o protótipo.
          </div>
        </Dialog>
      )}
    </div>
  )
}
