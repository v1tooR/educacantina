import {
  LayoutDashboard,
  IdCard,
  Users,
  UtensilsCrossed,
  Wallet,
  ScanLine,
  PackageCheck,
  Menu,
  LogOut,
  type LucideIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { SchoolMark } from '@/components/SchoolMark'
import { cn } from '@/lib/utils'
import type { Profile } from '@/connected/repository'
import type { Section } from '@/connected/admin/types'

export type AdminDestination = Section | 'sales' | 'pickup'
const navigation: { id: AdminDestination; label: string; icon: LucideIcon }[] = [
  { id: 'overview', label: 'Visão geral', icon: LayoutDashboard },
  { id: 'students', label: 'Alunos e cartões', icon: IdCard },
  { id: 'families', label: 'Acessos', icon: Users },
  { id: 'menu', label: 'Cardápio', icon: UtensilsCrossed },
  { id: 'finance', label: 'Financeiro', icon: Wallet },
  { id: 'sales', label: 'Venda no balcão', icon: ScanLine },
  { id: 'pickup', label: 'Pedidos', icon: PackageCheck },
]

function AdminNavigation({
  current,
  onNavigate,
}: {
  current: AdminDestination
  onNavigate: (destination: AdminDestination) => void
}) {
  return (
    <nav aria-label="Navegação do painel">
      <ul className="space-y-1">
        {navigation.map(({ id, label, icon: Icon }) => (
          <li key={id}>
            <button
              type="button"
              aria-current={current === id ? 'page' : undefined}
              onClick={() => onNavigate(id)}
              className={cn(
                'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                current === id
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{label}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}

type Props = {
  profile: Profile
  logout: () => void
  hasNavigation: boolean
  admin?: { current: AdminDestination; onNavigate: (destination: AdminDestination) => void }
  children: ReactNode
}

export function PortalLayout({ profile, logout, hasNavigation, admin, children }: Props) {
  const [menuOpen, setMenuOpen] = useState(false)
  const signOut = (
    <Button variant="outline" className="min-h-11 shrink-0" size="sm" onClick={logout}>
      <LogOut aria-hidden /> Sair
    </Button>
  )
  if (admin)
    return (
      <div className="connected-operation connected-admin-shell min-h-dvh bg-background lg:flex">
        <aside className="admin-sidebar hidden w-64 shrink-0 border-r border-border bg-card lg:flex lg:flex-col">
          <div className="border-b border-border p-5">
            <SchoolMark className="w-full justify-center" />
            <p className="mt-2 text-center text-xs text-muted-foreground">Cantina Educa</p>
          </div>
          <div className="flex-1 overflow-y-auto p-3">
            <AdminNavigation current={admin.current} onNavigate={admin.onNavigate} />
          </div>
          <div className="border-t border-border p-4">
            <p className="truncate text-sm font-semibold">{profile.display_name}</p>
            <p className="text-xs text-muted-foreground">Administrador</p>
            <Button variant="outline" size="sm" className="mt-3 w-full" onClick={logout}>
              <LogOut aria-hidden /> Sair
            </Button>
          </div>
        </aside>
        <div className="admin-layout-content flex min-w-0 flex-1 flex-col">
          <header className="connected-topbar admin-mobile-header sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-border bg-background/90 px-4 py-3 backdrop-blur lg:hidden">
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" className="size-11" aria-label="Abrir menu">
                  <Menu aria-hidden />
                </Button>
              </SheetTrigger>
              <SheetContent side="left">
                <div>
                  <SheetTitle>Cantina Educa</SheetTitle>
                  <SheetDescription>Painel administrativo</SheetDescription>
                </div>
                <div className="flex-1 overflow-y-auto">
                  <AdminNavigation
                    current={admin.current}
                    onNavigate={(destination) => {
                      setMenuOpen(false)
                      admin.onNavigate(destination)
                    }}
                  />
                </div>
                <div className="border-t border-border pt-4">
                  <p className="truncate text-sm font-semibold">{profile.display_name}</p>
                  <p className="text-xs text-muted-foreground">Administrador</p>
                </div>
              </SheetContent>
            </Sheet>
            <SchoolMark className="[&>img]:size-10" />
            {signOut}
          </header>
          <main className="connected-main w-full">{children}</main>
        </div>
      </div>
    )
  return (
    <div
      className={cn(
        'connected-operation min-h-dvh bg-background',
        hasNavigation && 'has-operation-nav',
      )}
    >
      <header className="connected-topbar sticky top-0 z-30 border-b border-border/80 bg-background/85 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <SchoolMark className="[&>img]:size-10" />
            <span className="truncate text-sm font-semibold text-primary sm:text-base">
              Cantina Educa
            </span>
          </div>
          {signOut}
        </div>
      </header>
      <main className="connected-main w-full">{children}</main>
    </div>
  )
}
