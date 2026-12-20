import { Button } from '@/components/ui/button'
import type { Action, Overview } from './types'
import { money } from './shared'
import { useConfirmation } from '@/components/ConfirmationProvider'
import { MetricCard } from '@/components/ui/metric-card'
import { Badge } from '@/components/ui/badge'
import { Users, IdCard, ShieldCheck, Clock3, Package, Wallet } from 'lucide-react'

export function OverviewPanel({ overview, action }: { overview: Overview; action: Action }) {
  const { askReason } = useConfirmation()
  return (
    <>
      <ul className="admin-metrics">
        <MetricCard label="Alunos ativos" value={overview.students} icon={Users} tone="primary" />
        <MetricCard label="Carteirinhas ativas" value={overview.cards} icon={IdCard} />
        <MetricCard label="Equipe ativa" value={overview.staff} icon={ShieldCheck} />
        <MetricCard
          label="Acessos pendentes"
          value={overview.families_pending}
          icon={Clock3}
          tone={overview.families_pending ? 'warning' : 'neutral'}
        />
        <MetricCard
          label="Itens com estoque baixo"
          value={overview.stock_low}
          icon={Package}
          tone={overview.stock_low ? 'warning' : 'neutral'}
        />
        <MetricCard
          label="Vendas hoje"
          value={money(overview.sales_cents)}
          icon={Wallet}
          tone="success"
        />
      </ul>
      <section className="admin-box">
        <h2>Controles da operação</h2>
        <p className="muted">
          Suspenda novas vendas ou recargas se precisar interromper a operação.
        </p>
        {(['sales_enabled', 'recharges_enabled'] as const).map((key) => (
          <div className="admin-row" key={key}>
            <div>
              <strong>{key === 'sales_enabled' ? 'Vendas e pedidos' : 'Recargas'}</strong>
              <p>
                <Badge variant={overview.settings[key] ? 'success' : 'warning'}>
                  {overview.settings[key] ? 'Liberadas' : 'Suspensas'}
                </Badge>
              </p>
            </div>
            <Button
              variant="outline"
              className="button"
              type="button"
              onClick={async () => {
                const reason = await askReason('Informe o motivo da alteração')
                if (reason) void action('settings', { [key]: !overview.settings[key], reason })
              }}
            >
              {overview.settings[key] ? 'Suspender' : 'Liberar'}
            </Button>
          </div>
        ))}
      </section>
    </>
  )
}
