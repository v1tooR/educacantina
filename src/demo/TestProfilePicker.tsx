import { ChevronRight, LayoutDashboard, Store, UtensilsCrossed, Users } from 'lucide-react'
import { SchoolMark } from '@/components/SchoolMark'
import type { Role } from '@/domain/model'

export const testProfiles = {
  guardian: {
    label: 'Responsável',
    email: 'teste@email.com',
    description: 'Saldo, compras e pedidos dos filhos.',
    icon: Users,
  },
  cashier: {
    label: 'Balcão',
    email: 'teste.balcao@email.com',
    description: 'Leia o QR Code e registre uma venda.',
    icon: Store,
  },
  kitchen: {
    label: 'Cozinha',
    email: 'teste.cozinha@email.com',
    description: 'Prepare os pedidos para retirada.',
    icon: UtensilsCrossed,
  },
  admin: {
    label: 'Administração',
    email: 'teste.admin@email.com',
    description: 'Acompanhe as vendas e a operação.',
    icon: LayoutDashboard,
  },
} satisfies Record<Role, { label: string; email: string; description: string; icon: typeof Users }>

export function TestProfilePicker({
  onSelect,
  schoolAccessUrl,
}: {
  onSelect: (role: Role) => void
  schoolAccessUrl?: string
}) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-8 sm:px-6 sm:py-12">
      <div className="w-full max-w-3xl space-y-6">
        <header className="space-y-3 text-center">
          <SchoolMark className="w-full justify-center [&>img]:size-14" />
          <p className="text-sm font-semibold text-primary">Cantina Educa</p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Escolha um perfil</h1>
          <p className="text-sm text-muted-foreground sm:text-base">
            Toque em uma das opções para começar o teste.
          </p>
        </header>
        <div className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(testProfiles) as Role[]).map((role) => {
            const { label, email, description, icon: Icon } = testProfiles[role]
            return (
              <button
                key={role}
                type="button"
                aria-label={label}
                onClick={() => onSelect(role)}
                className="group flex min-h-28 w-full items-center gap-3 rounded-xl border border-border bg-card p-4 text-left shadow-soft transition-colors hover:border-primary/50 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:p-5"
              >
                <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                  <Icon className="size-6" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold text-foreground sm:text-lg">
                    {label}
                  </span>
                  <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">
                    {description}
                  </span>
                  <span className="mt-1 block break-all text-xs text-muted-foreground">
                    {email}
                  </span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-primary" aria-hidden />
              </button>
            )
          })}
        </div>
        <p className="text-center text-sm text-muted-foreground">
          Modo de teste com alunos, compras e valores fictícios.
        </p>
        {schoolAccessUrl && (
          <div className="border-t border-border pt-4 text-center">
            <a
              href={schoolAccessUrl}
              className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4"
            >
              Área restrita da escola
            </a>
          </div>
        )}
      </div>
    </main>
  )
}
