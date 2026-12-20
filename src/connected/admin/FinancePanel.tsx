import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { FieldError } from '@/components/ui/field-error'
import { FeedbackNotice } from '@/components/FeedbackNotice'
import { Download, Wallet, ShoppingBag, QrCode, ReceiptText, Percent, Clock3 } from 'lucide-react'
import { MetricCard } from '@/components/ui/metric-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { schoolDate } from '@/domain/rules'
import type { CantinaClient } from '../repository'
import type { Action, Finance, Sale, Receipt } from './types'
import { rpc, financeRows, money, downloadCsv, dateTime } from './shared'
import { useConfirmation } from '@/components/ConfirmationProvider'

const dateSchema = z
  .object({ from: z.iso.date('Informe a data inicial.'), to: z.iso.date('Informe a data final.') })
  .refine(({ from, to }) => to >= from && Date.parse(to) - Date.parse(from) <= 366 * 86400000, {
    path: ['to'],
    error: 'Escolha um período válido de até 366 dias.',
  })
type Period = z.infer<typeof dateSchema>

export function FinancePanel({ client, action }: { client: CantinaClient; action: Action }) {
  const { askReason } = useConfirmation()
  const today = schoolDate()
  const initialDates = { from: `${today.slice(0, 7)}-01`, to: today }
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<Period>({ resolver: zodResolver(dateSchema), defaultValues: initialDates })
  const from = useWatch({ control, name: 'from' })
  const [report, setReport] = useState<Finance>()
  const [reportDates, setReportDates] = useState(initialDates)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  async function query(period: Period = reportDates) {
    const { from, to } = period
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
      <form className="admin-form" noValidate onSubmit={handleSubmit(query)}>
        <label>
          De
          <Input
            type="date"
            {...register('from')}
            aria-invalid={!!errors.from}
            aria-describedby={errors.from ? 'finance-from-error' : undefined}
          />
          <FieldError id="finance-from-error" message={errors.from?.message} />
        </label>
        <label>
          Até
          <Input
            type="date"
            min={from}
            {...register('to')}
            aria-invalid={!!errors.to}
            aria-describedby={errors.to ? 'finance-to-error' : undefined}
          />
          <FieldError id="finance-to-error" message={errors.to?.message} />
        </label>
        <Button variant="default" className="button" disabled={loading || exporting}>
          {loading ? 'Consultando…' : 'Consultar período'}
        </Button>
      </form>
      {error && <FeedbackNotice text={error} error />}
      {report && (
        <>
          <ul className="admin-metrics">
            <MetricCard
              label="Vendas realizadas"
              value={money(report.sales.amount_cents)}
              icon={Wallet}
              tone="success"
            />
            <MetricCard label="Pedidos" value={report.sales.orders} icon={ShoppingBag} />
            <MetricCard
              label="Pix confirmado (bruto)"
              value={money(report.topups.gross_cents)}
              icon={QrCode}
            />
            <MetricCard
              label="Pix líquido Asaas"
              value={money(report.topups.net_cents)}
              icon={ReceiptText}
              tone="primary"
            />
            <MetricCard
              label="Taxa contratual (1,5%)"
              value={money(report.topups.fee_cents)}
              icon={Percent}
            />
            <MetricCard
              label="Recargas pendentes"
              value={report.topups.pending}
              icon={Clock3}
              tone={report.topups.pending ? 'warning' : 'neutral'}
            />
          </ul>
          <div className="admin-actions">
            <Button
              variant="outline"
              type="button"
              className="button"
              disabled={exporting}
              onClick={() => void exportReport('orders')}
            >
              <Download size={16} /> Vendas CSV
            </Button>
            <Button
              variant="outline"
              type="button"
              className="button"
              disabled={exporting}
              onClick={() => void exportReport('receipts')}
            >
              <Download size={16} /> Recargas CSV
            </Button>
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
              <Button
                variant="outline"
                className="button"
                type="button"
                onClick={async () => {
                  const reason = await askReason('Registre o resultado da conferência com o Asaas')
                  if (reason)
                    void action(
                      'review_note',
                      { topup_id: r.id, reason },
                      'Conferência registrada. Recarga permanece em análise.',
                    )
                }}
              >
                Registrar
              </Button>
              <Button
                variant="outline"
                className="button"
                type="button"
                onClick={async () => {
                  const reason = await askReason(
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
              </Button>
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
                <Button
                  variant="outline"
                  className="button"
                  type="button"
                  onClick={async () => {
                    const reason = await askReason('Motivo do cancelamento e devolução de saldo')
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
                </Button>
              )}
            </article>
          ))}
        </>
      )}
    </section>
  )
}
