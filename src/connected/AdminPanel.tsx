import { useCallback, useEffect, useRef, useState } from 'react'
import { BrowserQRCodeSvgWriter } from '@zxing/browser'
import { Printer, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirmation } from '@/components/ConfirmationProvider'
import { toast } from 'sonner'
import { SchoolMark } from '@/components/SchoolMark'
import { schoolDate } from '@/domain/rules'
import type { CantinaClient } from './repository'
import type {
  Action,
  AdminData,
  Card,
  Overview,
  Person,
  Registry,
  Section,
  Student,
} from './admin/types'
import { rpc, tabs } from './admin/shared'
import { OverviewPanel } from './admin/OverviewPanel'
import { StudentsPanel } from './admin/StudentsPanel'
import { AccessPanel } from './admin/AccessPanel'
import { MenuPanel } from './admin/MenuPanel'
import { FinancePanel } from './admin/FinancePanel'
import './admin.css'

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
  section,
}: {
  client: CantinaClient
  afterChange: () => Promise<void>
  section: Section
}) {
  const { confirm } = useConfirmation()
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
      toast.success(message)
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
        !(await confirm(
          'Confirme que o lote anterior foi impresso ou guarde-o antes de continuar.',
        ))
      )
        throw new Error('Emissão interrompida.')
      const issued = await rpc<Card[]>(client, 'issue_cards', { students, replace })
      if (!issued.length) throw new Error('Os selecionados já possuem cartões ativos.')
      setCards(issued)
    }, 'Carteirinhas emitidas. Imprima o novo lote e guarde-o com segurança.')

  return (
    <section className="admin-panel">
      <div className="admin-nav justify-between" aria-label="Gestão da cantina">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          {tabs.find(([value]) => value === section)?.[1]}
        </h1>
        <Button
          variant="outline"
          size="icon"
          type="button"
          className="icon-button"
          aria-label="Atualizar gestão"
          onClick={() =>
            void refresh().catch(() => setNotice({ message: 'Erro ao atualizar.', error: true }))
          }
        >
          <RefreshCw size={18} />
        </Button>
      </div>
      {notice && (
        <Alert variant={notice.error ? 'destructive' : 'success'}>
          <AlertDescription>{notice.message}</AlertDescription>
        </Alert>
      )}
      {!data ? (
        <div
          role="status"
          aria-label="Carregando gestão"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3"
        >
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton className="h-28" key={index} />
          ))}
        </div>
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
            <Button variant="default" className="button" onClick={() => window.print()}>
              <Printer size={18} /> Imprimir {cards.length} carteirinha(s)
            </Button>
            <Button
              variant="outline"
              className="button"
              onClick={async () => {
                if (await confirm('Confirme que o lote foi impresso.')) setCards([])
              }}
            >
              Concluir lote
            </Button>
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
