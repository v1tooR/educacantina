import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { BrowserQRCodeSvgWriter } from '@zxing/browser'
import { Download, Printer, RefreshCw } from 'lucide-react'
import { SchoolMark } from '../components/SchoolMark'
import { schoolDate } from '../domain/rules'
import type { Json, Tables } from '../lib/database.types'
import type { CantinaClient } from './repository'
import './admin.css'

type Student = Tables<'students'> & { wallet: Tables<'wallets'> | null; card_active: boolean }
type Product = Tables<'products'>
type Slot = Tables<'pickup_slots'>
type Person = {
  id: string
  name: string
  email: string
  role: string
  active: boolean
  students?: Pick<Student, 'id' | 'name' | 'registration'>[]
}
type Registry = {
  source_id: string
  name: string
  email: string | null
  verified: boolean
  profile_id: string | null
  error: string | null
  students: Pick<Student, 'id' | 'name' | 'registration'>[]
}
type Settings = { sales_enabled: boolean; recharges_enabled: boolean }
type Overview = {
  students: number
  cards: number
  staff: number
  families_pending: number
  stock_low: number
  orders: number
  sales_cents: number
  settings: Settings
}
type Card = Pick<Student, 'name' | 'registration' | 'class_name'> & {
  student_id: string
  token: string
}
type Receipt = {
  id: string
  student: string
  payment_id: string
  gross_cents: number
  net_cents: number | null
  status: string
  created_at: string
  credited_at?: string
}
type Sale = {
  id: string
  code: number
  student: string
  service_date: string
  channel: string
  total_cents: number
  status: string
}
type Finance = {
  sales: { amount_cents: number; orders: number }
  topups: {
    gross_cents: number
    net_cents: number
    fee_cents: number
    pending: number
    review_required: number
  }
  review: Receipt[]
  orders: Sale[]
  receipts: Receipt[]
}
type AdminData = {
  overview: Overview
  students: Student[]
  staff: Person[]
  guardians: Person[]
  registry: Registry[]
  payers: { profile_id: string; production: boolean; sandbox: boolean }[]
  products: Product[]
  slots: Slot[]
}
type Section = 'overview' | 'students' | 'families' | 'menu' | 'finance'
type Action = (action: string, input: Json, success?: string) => Promise<boolean>

const money = (cents: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
const roleLabels: Record<string, string> = {
  guardian: 'Responsável',
  cashier: 'Balcão',
  kitchen: 'Cozinha',
  admin: 'Administrador',
}
const foodImages = [
  'pao-de-queijo',
  'bolo-de-cenoura',
  'suco-de-laranja',
  'salada-de-frutas',
  'sanduiche',
]
const dateTime = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
})
const timeOnly = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'America/Sao_Paulo',
})
const tabs: [Section, string][] = [
  ['overview', 'Visão geral'],
  ['students', 'Alunos e cartões'],
  ['families', 'Acessos'],
  ['menu', 'Cardápio'],
  ['finance', 'Financeiro'],
]

async function rpc<T>(client: CantinaClient, action: string, input: Json = {}) {
  const { data, error } = await client.rpc('admin_cantina', { p_action: action, p_input: input })
  if (error) throw new Error(error.message)
  return data as unknown as T
}

function askReason(label: string) {
  const reason = window.prompt(label)?.trim()
  return reason && reason.length >= 5 ? reason : null
}

function downloadCsv(
  filename: string,
  columns: string[],
  values: (string | number | null | undefined)[][],
) {
  const quote = (value: string | number | null | undefined) => {
    let cell = String(value ?? '')
    if (typeof value === 'string' && /^[\s]*[=+\-@\t\r]/.test(cell)) cell = `'${cell}`
    return `"${cell.replaceAll('"', '""')}"`
  }
  const blob = new Blob(
    ['\ufeff', [columns, ...values].map((row) => row.map(quote).join(';')).join('\r\n')],
    { type: 'text/csv;charset=utf-8' },
  )
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function financeRows<T extends { id: string; created_at: string }>(
  client: CantinaClient,
  kind: 'orders' | 'receipts',
  from: string,
  to: string,
) {
  const rows: T[] = []
  let cursor: T | undefined
  for (;;) {
    const { data, error } = await client.rpc('admin_finance_export', {
      p_kind: kind,
      p_from: from,
      p_to: to,
      p_cursor_at: cursor?.created_at,
      p_cursor_id: cursor?.id,
    })
    if (error) throw new Error(error.message)
    const page = data as T[]
    rows.push(...page)
    if (page.length < 500) return rows
    cursor = page.at(-1)
  }
}

function QR({ token }: { token: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const image = new BrowserQRCodeSvgWriter().write(token, 160, 160)
    node.replaceChildren(image)
    return () => node.replaceChildren()
  }, [token])
  return <div ref={ref} className="admin-qr" role="img" aria-label="QR da carteirinha" />
}

export function AdminPanel({
  client,
  afterChange,
}: {
  client: CantinaClient
  afterChange: () => Promise<void>
}) {
  const [section, setSection] = useState<Section>('overview')
  const [data, setData] = useState<AdminData>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>()
  const [cards, setCards] = useState<Card[]>([])
  const lock = useRef(false)

  const refresh = useCallback(async () => {
    const [overview, students, staff, guardians, registry, payers, products, slots] =
      await Promise.all([
        rpc<Overview>(client, 'overview'),
        rpc<Student[]>(client, 'students'),
        rpc<Person[]>(client, 'staff'),
        rpc<Person[]>(client, 'guardians'),
        rpc<Registry[]>(client, 'registry'),
        client.rpc('admin_payer_registry', {}),
        client.from('products').select('*').order('name'),
        client
          .from('pickup_slots')
          .select('*')
          .gte('service_date', schoolDate())
          .order('service_date')
          .order('starts_at')
          .limit(180),
      ])
    if (products.error || slots.error || payers.error)
      throw new Error('Não foi possível carregar o cardápio e horários.')
    setData({
      overview,
      students,
      staff,
      guardians,
      registry,
      payers: payers.data as AdminData['payers'],
      products: products.data,
      slots: slots.data,
    })
  }, [client])
  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (active)
        void refresh().catch(() => {
          if (active) setNotice({ message: 'Não foi possível carregar a gestão.', error: true })
        })
    })
    return () => {
      active = false
    }
  }, [refresh])

  async function run(work: () => Promise<void>, message: string) {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    setNotice(undefined)
    try {
      await work()
      setNotice({ message })
      try {
        await Promise.all([refresh(), afterChange()])
      } catch {
        setNotice({ message: `${message} Atualize a página para conferir os dados.`, error: true })
      }
      return true
    } catch (error) {
      setNotice({
        message: error instanceof Error ? error.message : 'Não foi possível salvar.',
        error: true,
      })
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const action: Action = (name, input, success = 'Alteração salva.') =>
    run(async () => {
      await rpc(client, name, input)
    }, success)
  const createAccess = (input: Record<string, string>) =>
    run(async () => {
      const result = await client.functions.invoke<{ ok?: boolean; error?: string }>(
        'admin-users',
        { body: input },
      )
      if (result.error || !result.data?.ok)
        throw new Error('Não foi possível liberar o acesso. Confira o e-mail e o vínculo.')
    }, 'Acesso liberado. O usuário pode solicitar o código pelo e-mail cadastrado.')
  const linkPayer = (profileId: string, customerId: string) =>
    run(async () => {
      const result = await client.functions.invoke<{ ok?: boolean; error?: string }>(
        'admin-users',
        { body: { action: 'link_payer', profile_id: profileId, customer_id: customerId } },
      )
      if (result.error || !result.data?.ok) {
        const response =
          result.error && 'context' in result.error ? result.error.context : undefined
        const details =
          response instanceof Response ? await response.json().catch(() => null) : null
        throw new Error(details?.error ?? 'Não foi possível verificar o pagador no Asaas.')
      }
    }, 'Pagador verificado e vinculado.')
  const issue = (students: string[], replace: boolean) =>
    run(async () => {
      if (
        cards.length &&
        !window.confirm('Confirme que o lote anterior foi impresso ou guarde-o antes de continuar.')
      )
        throw new Error('Emissão interrompida.')
      const issued = await rpc<Card[]>(client, 'issue_cards', { students, replace })
      if (!issued.length) throw new Error('Os selecionados já possuem cartões ativos.')
      setCards(issued)
    }, 'Carteirinhas emitidas. Imprima o novo lote e guarde-o com segurança.')

  return (
    <section className="admin-panel">
      <div className="admin-nav" aria-label="Gestão da cantina">
        {tabs.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={section === value}
            className={`button ${section === value ? 'primary' : 'secondary'}`}
            onClick={() => setSection(value)}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className="icon-button"
          aria-label="Atualizar gestão"
          onClick={() =>
            void refresh().catch(() => setNotice({ message: 'Erro ao atualizar.', error: true }))
          }
        >
          <RefreshCw size={18} />
        </button>
      </div>
      {notice && (
        <p
          role={notice.error ? 'alert' : 'status'}
          className={notice.error ? 'connected-error' : 'connected-success'}
        >
          {notice.message}
        </p>
      )}
      {!data ? (
        <p role="status">Carregando gestão…</p>
      ) : (
        <fieldset className="admin-fieldset" disabled={busy}>
          {section === 'overview' && (
            <OverviewPanel
              overview={{
                ...data.overview,
                students: data.students.filter((s) => s.active && !s.wallet?.test_topups_enabled)
                  .length,
                cards: data.students.filter(
                  (s) => s.active && s.card_active && !s.wallet?.test_topups_enabled,
                ).length,
              }}
              action={action}
            />
          )}
          {section === 'students' && (
            <StudentsPanel students={data.students} action={action} issue={issue} />
          )}
          {section === 'families' && (
            <AccessPanel
              data={data}
              action={action}
              createAccess={createAccess}
              linkPayer={linkPayer}
            />
          )}
          {section === 'menu' && (
            <MenuPanel products={data.products} slots={data.slots} action={action} />
          )}
          {section === 'finance' && <FinancePanel client={client} action={action} />}
        </fieldset>
      )}
      {cards.length > 0 && (
        <div className="admin-card-output">
          <div className="admin-actions">
            <button className="button primary" onClick={() => window.print()}>
              <Printer size={18} /> Imprimir {cards.length} carteirinha(s)
            </button>
            <button
              className="button secondary"
              onClick={() => {
                if (window.confirm('Confirme que o lote foi impresso.')) setCards([])
              }}
            >
              Concluir lote
            </button>
          </div>
          <p className="muted">
            O QR é individual e aparece somente nesta emissão. Entregue as carteirinhas aos alunos
            correspondentes. A reemissão invalida o QR anterior.
          </p>
          <div className="card-print-sheet">
            {cards.map((card) => (
              <article className="admin-student-card" key={card.student_id}>
                <SchoolMark />
                <strong>Cantina Educa</strong>
                <QR token={card.token} />
                <h3>{card.name}</h3>
                <p>
                  {card.class_name} · {card.registration}
                </p>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

function OverviewPanel({ overview, action }: { overview: Overview; action: Action }) {
  return (
    <>
      <div className="admin-metrics">
        {[
          ['Alunos ativos', overview.students],
          ['Carteirinhas ativas', overview.cards],
          ['Equipe ativa', overview.staff],
          ['Acessos pendentes', overview.families_pending],
          ['Itens com estoque baixo', overview.stock_low],
          ['Vendas hoje', money(overview.sales_cents)],
        ].map(([label, value]) => (
          <article key={label}>
            <p className="muted">{label}</p>
            <strong>{value}</strong>
          </article>
        ))}
      </div>
      <section className="admin-box">
        <h2>Controles da operação</h2>
        <p className="muted">
          Suspenda novas vendas ou recargas se precisar interromper a operação.
        </p>
        {(['sales_enabled', 'recharges_enabled'] as const).map((key) => (
          <div className="admin-row" key={key}>
            <div>
              <strong>{key === 'sales_enabled' ? 'Vendas e pedidos' : 'Recargas'}</strong>
              <p>{overview.settings[key] ? 'Liberadas' : 'Suspensas'}</p>
            </div>
            <button
              className="button secondary"
              type="button"
              onClick={() => {
                const reason = askReason('Informe o motivo da alteração')
                if (reason) void action('settings', { [key]: !overview.settings[key], reason })
              }}
            >
              {overview.settings[key] ? 'Suspender' : 'Liberar'}
            </button>
          </div>
        ))}
      </section>
    </>
  )
}

function StudentsPanel({
  students,
  action,
  issue,
}: {
  students: Student[]
  action: Action
  issue: (students: string[], replace: boolean) => Promise<boolean>
}) {
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [editing, setEditing] = useState<Student | 'new' | null>(null)
  const matching = students.filter((s) =>
    normalize(`${s.name} ${s.registration} ${s.class_name}`).includes(normalize(search)),
  )
  const eligible = matching
    .filter((s) => s.active && !s.card_active)
    .slice(0, 50)
    .map((s) => s.id)
  const edit = editing === 'new' ? undefined : (editing ?? undefined)
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void action('save_student', {
      id: edit?.id,
      name: String(form.get('name')),
      registration: String(form.get('registration')),
      class_name: String(form.get('class_name')),
      active: form.has('active'),
    }).then((ok) => {
      if (ok) setEditing(null)
    })
  }
  return (
    <section className="admin-box">
      <div className="admin-actions">
        <h2>Alunos e carteirinhas</h2>
        <button type="button" className="button primary" onClick={() => setEditing('new')}>
          Novo aluno
        </button>
      </div>
      {editing && (
        <form className="admin-form" key={edit?.id ?? 'new'} onSubmit={save}>
          <label>
            Nome
            <input name="name" required maxLength={120} defaultValue={edit?.name} />
          </label>
          <label>
            Matrícula
            <input name="registration" required defaultValue={edit?.registration} />
          </label>
          <label>
            Turma
            <input name="class_name" required defaultValue={edit?.class_name} />
          </label>
          <label className="admin-check">
            <input name="active" type="checkbox" defaultChecked={edit?.active ?? true} /> Aluno
            ativo
          </label>
          <div className="admin-actions">
            <button className="button primary">Salvar aluno</button>
            <button type="button" className="button secondary" onClick={() => setEditing(null)}>
              Fechar
            </button>
          </div>
        </form>
      )}
      <label>
        Buscar aluno ou turma
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Nome, matrícula ou turma"
        />
      </label>
      <div className="admin-actions">
        <button type="button" className="button secondary" onClick={() => setSelected(eligible)}>
          Selecionar até 50 sem QR
        </button>
        <button type="button" className="button secondary" onClick={() => setSelected([])}>
          Limpar
        </button>
        <button
          type="button"
          className="button primary"
          disabled={!selected.length}
          onClick={() =>
            void issue(selected, false).then((ok) => {
              if (ok) setSelected([])
            })
          }
        >
          Emitir ({selected.length})
        </button>
      </div>
      <p className="muted">{matching.length} aluno(s) · lote de até 50</p>
      <div className="admin-list">
        {matching.map((s) => (
          <article className="admin-row" key={s.id}>
            <label className="admin-check">
              <input
                type="checkbox"
                aria-label={`Selecionar ${s.name}`}
                disabled={!s.active || (!selected.includes(s.id) && selected.length >= 50)}
                checked={selected.includes(s.id)}
                onChange={(e) =>
                  setSelected((prev) =>
                    e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id),
                  )
                }
              />
              <div>
                <strong>{s.name}</strong>
                <p>
                  {s.class_name} · {s.registration}
                </p>
                <small>
                  {s.card_active ? 'QR ativo' : 'Sem QR'} · {s.active ? 'Ativo' : 'Inativo'} ·{' '}
                  {money(s.wallet?.balance_cents ?? 0)}
                  {s.wallet?.test_topups_enabled && ' · Homologação'}
                </small>
              </div>
            </label>
            <div className="admin-actions">
              <button type="button" className="button secondary" onClick={() => setEditing(s)}>
                Editar
              </button>
              {s.card_active && (
                <>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={!s.active}
                    onClick={() => {
                      if (window.confirm('O QR anterior será invalidado. Emitir outro?'))
                        void issue([s.id], true)
                    }}
                  >
                    Reemitir
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => {
                      if (window.confirm('Revogar o cartão atual?'))
                        void action('revoke_card', { student_id: s.id })
                    }}
                  >
                    Revogar
                  </button>
                </>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

function AccessPanel({
  data,
  action,
  createAccess,
  linkPayer,
}: {
  data: AdminData
  action: Action
  createAccess: (input: Record<string, string>) => Promise<boolean>
  linkPayer: (profileId: string, customerId: string) => Promise<boolean>
}) {
  const [search, setSearch] = useState('')
  const [show, setShow] = useState<'pending' | 'guardians' | 'staff'>('pending')
  const [source, setSource] = useState<Registry>()
  const [role, setRole] = useState('guardian')
  const [link, setLink] = useState<Person>()
  const [payer, setPayer] = useState<Person>()
  const matches = (name: string, email: string | null) =>
    normalize(`${name} ${email ?? ''}`).includes(normalize(search))
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    if (
      !window.confirm(
        'Confirma que a escola conferiu a identidade, o e-mail e o vínculo deste usuário?',
      )
    )
      return
    void createAccess({
      name: String(form.get('name')),
      email: String(form.get('email')),
      role: source ? 'guardian' : role,
      ...(source ? { source_id: source.source_id } : {}),
      ...(form.get('student_id') ? { student_id: String(form.get('student_id')) } : {}),
    })
  }
  return (
    <section className="admin-box">
      <h2>Equipe e responsáveis</h2>
      <div className="admin-actions">
        {(['pending', 'guardians', 'staff'] as const).map((value) => (
          <button
            key={value}
            type="button"
            className={`button ${show === value ? 'primary' : 'secondary'}`}
            onClick={() => setShow(value)}
          >
            {value === 'pending' ? 'Pendentes' : value === 'guardians' ? 'Responsáveis' : 'Equipe'}
          </button>
        ))}
      </div>
      <form className="admin-form" key={source?.source_id ?? 'new'} onSubmit={submit}>
        <h3>{source ? 'Conferir cadastro da escola' : 'Liberar novo acesso'}</h3>
        <label>
          Nome
          <input name="name" required maxLength={120} defaultValue={source?.name} />
        </label>
        <label>
          E-mail
          <input name="email" type="email" required defaultValue={source?.email ?? ''} />
        </label>
        {!source && (
          <label>
            Perfil
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              {Object.entries(roleLabels).map(([id, label]) => (
                <option value={id} key={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {source ? (
          <p className="muted">Alunos: {source.students.map((s) => s.name).join(', ')}</p>
        ) : (
          role === 'guardian' && (
            <label>
              Aluno
              <select name="student_id" required>
                <option value="">Selecione</option>
                {data.students
                  .filter((s) => s.active)
                  .map((s) => (
                    <option value={s.id} key={s.id}>
                      {s.name} · {s.registration}
                    </option>
                  ))}
              </select>
            </label>
          )
        )}
        <div className="admin-actions">
          <button className="button primary">Liberar acesso</button>
          {source && (
            <button type="button" className="button secondary" onClick={() => setSource(undefined)}>
              Limpar
            </button>
          )}
        </div>
      </form>
      <label>
        Buscar
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Nome ou e-mail"
        />
      </label>
      {show === 'pending' ? (
        <div className="admin-list">
          {data.registry
            .filter((r) => !r.profile_id && matches(r.name, r.email))
            .map((r) => (
              <article className="admin-row" key={r.source_id}>
                <div>
                  <strong>{r.name}</strong>
                  <p>{r.email || 'E-mail a confirmar'}</p>
                  <small>{r.students.map((s) => s.name).join(' · ')}</small>
                </div>
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => {
                    setSource(r)
                    setTimeout(
                      () =>
                        document.querySelector('.admin-form')?.scrollIntoView({ block: 'start' }),
                      0,
                    )
                  }}
                >
                  Conferir
                </button>
              </article>
            ))}
        </div>
      ) : (
        <div className="admin-list">
          {(show === 'staff' ? data.staff : data.guardians)
            .filter((p) => matches(p.name, p.email))
            .map((p) => (
              <article className="admin-row" key={p.id}>
                <div>
                  <strong>{p.name}</strong>
                  <p>{p.email}</p>
                  <small>
                    {roleLabels[p.role]} · {p.active ? 'Ativo' : 'Inativo'}
                  </small>
                  {p.role === 'guardian' && (
                    <p>
                      Asaas produção:{' '}
                      {data.payers.find((pay) => pay.profile_id === p.id)?.production
                        ? 'Vinculado'
                        : 'Pendente'}
                    </p>
                  )}
                  {p.students?.map((s) => (
                    <div className="admin-link" key={s.id}>
                      {s.name}
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => {
                          const reason = askReason('Motivo da remoção do vínculo')
                          if (reason)
                            void action('unlink_guardian', {
                              profile_id: p.id,
                              student_id: s.id,
                              reason,
                            })
                        }}
                      >
                        Remover vínculo
                      </button>
                    </div>
                  ))}
                </div>
                <div className="admin-actions">
                  <button
                    className="button secondary"
                    type="button"
                    onClick={() => {
                      const reason = askReason('Motivo da alteração de acesso')
                      if (reason)
                        void action(p.role === 'guardian' ? 'guardian_active' : 'staff_active', {
                          id: p.id,
                          active: !p.active,
                          reason,
                        })
                    }}
                  >
                    {p.active ? 'Desativar' : 'Ativar'}
                  </button>
                  {p.role === 'guardian' && p.active && (
                    <>
                      <button type="button" className="button secondary" onClick={() => setLink(p)}>
                        Vincular aluno
                      </button>
                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => setPayer(p)}
                      >
                        Verificar pagador
                      </button>
                    </>
                  )}
                </div>
              </article>
            ))}
        </div>
      )}
      {payer && (
        <form
          className="admin-form"
          onSubmit={(event) => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            void linkPayer(payer.id, String(form.get('customer'))).then((ok) => {
              if (ok) setPayer(undefined)
            })
          }}
        >
          <h3>Pagador Asaas de {payer.name}</h3>
          <p className="muted">
            Informe o ID do cadastro Asaas da mesma conta da escola. O e-mail precisa coincidir com
            o e-mail confirmado do responsável.
          </p>
          <label>
            ID do cliente Asaas
            <input
              name="customer"
              required
              pattern="cus_[a-zA-Z0-9_\-]{1,120}"
              placeholder="cus_..."
            />
          </label>
          <div className="admin-actions">
            <button className="button primary">Verificar e vincular</button>
            <button className="button secondary" type="button" onClick={() => setPayer(undefined)}>
              Fechar
            </button>
          </div>
        </form>
      )}
      {link && (
        <form
          className="admin-form"
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            if (window.confirm('Confere o vínculo deste responsável com o aluno?'))
              void action('link_guardian', {
                profile_id: link.id,
                student_id: String(f.get('student')),
              }).then((ok) => {
                if (ok) setLink(undefined)
              })
          }}
        >
          <h3>Vincular aluno a {link.name}</h3>
          <label>
            Aluno
            <select name="student" required>
              {data.students
                .filter((s) => s.active && !link.students?.some((p) => p.id === s.id))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {s.registration}
                  </option>
                ))}
            </select>
          </label>
          <div className="admin-actions">
            <button className="button primary">Confirmar vínculo</button>
            <button type="button" className="button secondary" onClick={() => setLink(undefined)}>
              Fechar
            </button>
          </div>
        </form>
      )}
    </section>
  )
}

function MenuPanel({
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
  function saveProduct(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    void action('save_product', {
      id: current?.id,
      name: String(f.get('name')),
      description: String(f.get('description')),
      category: String(f.get('category')),
      price_cents: Math.round(Number(f.get('price')) * 100),
      stock_delta: Number(f.get('stock')),
      reason: String(f.get('reason')),
      image_path: String(f.get('image')),
      dietary_information: String(f.get('dietary')),
      active: f.has('active'),
    }).then((ok) => {
      if (ok) setProduct(null)
    })
  }
  function saveInterval(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    void action('save_slot', {
      id: interval?.id,
      service_date: String(f.get('date')),
      label: String(f.get('label')),
      starts_at: String(f.get('starts')),
      cutoff_time: String(f.get('cutoff')),
      capacity: Number(f.get('capacity')),
      active: f.has('active'),
    }).then((ok) => {
      if (ok) setSlot(null)
    })
  }
  return (
    <>
      <section className="admin-box">
        <div className="admin-actions">
          <h2>Produtos e estoque</h2>
          <button className="button primary" type="button" onClick={() => setProduct('new')}>
            Novo produto
          </button>
        </div>
        {product && (
          <form key={current?.id ?? 'new'} className="admin-form" onSubmit={saveProduct}>
            <label>
              Nome
              <input name="name" required defaultValue={current?.name} />
            </label>
            <label>
              Categoria
              <input name="category" required defaultValue={current?.category} />
            </label>
            <label>
              Descrição
              <input name="description" defaultValue={current?.description} />
            </label>
            <label>
              Preço em reais
              <input
                name="price"
                type="number"
                min="0.01"
                step="0.01"
                required
                defaultValue={current ? current.price_cents / 100 : 5}
              />
            </label>
            <label>
              {current ? 'Ajuste de estoque (+ ou −)' : 'Estoque inicial'}
              <input
                name="stock"
                type="number"
                min={current ? -(current.stock_remaining ?? 0) : 0}
                step="1"
                required
                defaultValue={0}
              />
            </label>
            <label>
              Motivo de ajuste
              <input name="reason" />
            </label>
            <label>
              Ingredientes e alérgenos
              <input
                name="dietary"
                defaultValue={
                  current?.dietary_information ??
                  'Ingredientes e alérgenos a confirmar com a cantina.'
                }
              />
            </label>
            <label>
              Foto
              <select name="image" defaultValue={current?.image_path ?? ''}>
                <option value="">Sem foto</option>
                {foodImages.map((name) => (
                  <option key={name} value={`/menu/${name}.jpg`}>
                    {name.replaceAll('-', ' ')}
                  </option>
                ))}
              </select>
            </label>
            <label className="admin-check">
              <input type="checkbox" name="active" defaultChecked={current?.active ?? true} />{' '}
              Produto ativo
            </label>
            <div className="admin-actions">
              <button className="button primary">Salvar produto</button>
              <button type="button" className="button secondary" onClick={() => setProduct(null)}>
                Fechar
              </button>
            </div>
          </form>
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
                <small>{p.active ? 'Ativo' : 'Inativo'}</small>
              </div>
              <button className="button secondary" type="button" onClick={() => setProduct(p)}>
                Editar
              </button>
            </article>
          ))}
        </div>
      </section>
      <section className="admin-box">
        <div className="admin-actions">
          <h2>Horários de retirada</h2>
          <button className="button primary" type="button" onClick={() => setSlot('new')}>
            Novo horário
          </button>
        </div>
        {slot && (
          <form key={interval?.id ?? 'new'} className="admin-form" onSubmit={saveInterval}>
            <label>
              Data
              <input
                name="date"
                type="date"
                required
                defaultValue={interval?.service_date ?? schoolDate()}
              />
            </label>
            <label>
              Nome do intervalo
              <input name="label" required defaultValue={interval?.label ?? 'Manhã'} />
            </label>
            <label>
              Hora de retirada
              <input
                name="starts"
                type="time"
                required
                defaultValue={interval?.starts_at.slice(0, 5) ?? '09:30'}
              />
            </label>
            <label>
              Encerramento dos pedidos
              <input
                name="cutoff"
                type="time"
                required
                defaultValue={interval ? timeOnly.format(new Date(interval.cutoff_at)) : '09:00'}
              />
            </label>
            <label>
              Capacidade
              <input
                name="capacity"
                type="number"
                required
                min={Math.max(1, interval?.reserved_count ?? 0)}
                defaultValue={interval?.capacity ?? 100}
              />
            </label>
            <label className="admin-check">
              <input type="checkbox" name="active" defaultChecked={interval?.active ?? true} />{' '}
              Disponível
            </label>
            <div className="admin-actions">
              <button className="button primary">Salvar horário</button>
              <button type="button" className="button secondary" onClick={() => setSlot(null)}>
                Fechar
              </button>
            </div>
          </form>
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
              <button type="button" className="button secondary" onClick={() => setSlot(s)}>
                Editar
              </button>
            </article>
          ))}
        </div>
      </section>
    </>
  )
}

function FinancePanel({ client, action }: { client: CantinaClient; action: Action }) {
  const today = schoolDate()
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`)
  const [to, setTo] = useState(today)
  const [report, setReport] = useState<Finance>()
  const [reportDates, setReportDates] = useState({ from, to })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  async function query(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault()
    setLoading(true)
    setError('')
    setReport(undefined)
    try {
      setReport(await rpc<Finance>(client, 'finance', { from, to }))
      setReportDates({ from, to })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível carregar o fechamento.')
    } finally {
      setLoading(false)
    }
  }
  async function exportReport(kind: 'orders' | 'receipts') {
    setExporting(true)
    setError('')
    const { from, to } = reportDates
    const period = `${from}_${to}`
    try {
      if (kind === 'orders') {
        const orders = await financeRows<Sale & { created_at: string }>(client, kind, from, to)
        downloadCsv(
          `vendas-cantina-${period}.csv`,
          ['Código', 'Aluno', 'Data', 'Canal', 'Valor (centavos)', 'Status'],
          orders.map((o) => [
            o.code,
            o.student,
            o.service_date,
            o.channel,
            o.total_cents,
            o.status,
          ]),
        )
      } else {
        const receipts = await financeRows<Receipt>(client, kind, from, to)
        downloadCsv(
          `recargas-cantina-${period}.csv`,
          [
            'Aluno',
            'Pagamento',
            'Bruto (centavos)',
            'Líquido (centavos)',
            'Status',
            'Criado em',
            'Creditado em',
          ],
          receipts.map((r) => [
            r.student,
            r.payment_id,
            r.gross_cents,
            r.net_cents,
            r.status,
            r.created_at,
            r.credited_at,
          ]),
        )
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível exportar o período.')
    } finally {
      setExporting(false)
    }
  }
  return (
    <section className="admin-box">
      <h2>Fechamento financeiro</h2>
      <form className="admin-form" onSubmit={query}>
        <label>
          De
          <input type="date" required value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          Até
          <input
            type="date"
            required
            min={from}
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <button className="button primary" disabled={loading || exporting}>
          {loading ? 'Consultando…' : 'Consultar período'}
        </button>
      </form>
      {error && (
        <p role="alert" className="connected-error">
          {error}
        </p>
      )}
      {report && (
        <>
          <div className="admin-metrics">
            {[
              ['Vendas realizadas', money(report.sales.amount_cents)],
              ['Pedidos', report.sales.orders],
              ['Pix confirmado (bruto)', money(report.topups.gross_cents)],
              ['Pix líquido Asaas', money(report.topups.net_cents)],
              ['Taxa contratual (1,5%)', money(report.topups.fee_cents)],
              ['Recargas pendentes', report.topups.pending],
            ].map(([label, value]) => (
              <article key={label}>
                <p className="muted">{label}</p>
                <strong>{value}</strong>
              </article>
            ))}
          </div>
          <div className="admin-actions">
            <button
              type="button"
              className="button secondary"
              disabled={exporting}
              onClick={() => void exportReport('orders')}
            >
              <Download size={16} /> Vendas CSV
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={exporting}
              onClick={() => void exportReport('receipts')}
            >
              <Download size={16} /> Recargas CSV
            </button>
          </div>
          {exporting && <p role="status">Exportando todos os movimentos do período…</p>}
          <p className="muted">
            Período consultado: {reportDates.from.split('-').reverse().join('/')} a{' '}
            {reportDates.to.split('-').reverse().join('/')}.
          </p>
          <h3>Recargas em conferência ({report.review.length})</h3>
          {!report.review.length && <p className="muted">Nenhuma pendência de conciliação.</p>}
          {report.review.map((r) => (
            <article className="admin-row" key={r.id}>
              <div>
                <strong>
                  {r.student} · {money(r.gross_cents)}
                </strong>
                <p>
                  {dateTime.format(new Date(r.created_at))} · {r.payment_id}
                </p>
              </div>
              <button
                className="button secondary"
                type="button"
                onClick={() => {
                  const reason = askReason('Registre o resultado da conferência com o Asaas')
                  if (reason)
                    void action(
                      'review_note',
                      { topup_id: r.id, reason },
                      'Conferência registrada. Recarga permanece em análise.',
                    )
                }}
              >
                Registrar
              </button>
              <button
                className="button secondary"
                type="button"
                onClick={() => {
                  const reason = askReason(
                    'Confirme a devolução integral no Asaas e informe o motivo da conciliação.',
                  )
                  if (reason)
                    void client
                      .rpc('settle_pix_refund', { p_topup_id: r.id, p_reason: reason })
                      .then((result) => {
                        if (result.error) setError(result.error.message)
                        else void query()
                      })
                }}
              >
                Conciliar estorno integral
              </button>
            </article>
          ))}
          <h3>Vendas do período</h3>
          {report.orders.slice(0, 30).map((o) => (
            <article className="admin-row" key={o.id}>
              <div>
                <strong>
                  #{o.code} · {o.student}
                </strong>
                <p>
                  {o.service_date} · {money(o.total_cents)} · {o.status}
                </p>
              </div>
              {['confirmed', 'preparing', 'ready'].includes(o.status) && (
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => {
                    const reason = askReason('Motivo do cancelamento e devolução de saldo')
                    if (reason)
                      void client
                        .rpc('set_order_status', {
                          p_order_id: o.id,
                          p_status: 'cancelled',
                          p_reason: reason,
                        })
                        .then((result) => {
                          if (result.error) setError(result.error.message)
                          else void query()
                        })
                  }}
                >
                  Cancelar
                </button>
              )}
            </article>
          ))}
        </>
      )}
    </section>
  )
}
