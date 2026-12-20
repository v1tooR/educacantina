import type { ComponentType } from 'react'
import { cn } from '@/lib/utils'

export type MetricTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger'
const tones: Record<MetricTone, { icon: string; value: string }> = {
  neutral: { icon: 'bg-secondary text-secondary-foreground', value: 'text-foreground' },
  primary: { icon: 'bg-accent text-accent-foreground', value: 'text-foreground' },
  success: { icon: 'bg-success/10 text-success', value: 'text-success' },
  warning: { icon: 'bg-warning/10 text-warning', value: 'text-warning' },
  danger: { icon: 'bg-destructive/10 text-destructive', value: 'text-destructive' },
}

export function MetricCard({
  label,
  value,
  icon: Icon,
  tone = 'neutral',
}: {
  label: string
  value: string | number
  icon: ComponentType<{ className?: string }>
  tone?: MetricTone
}) {
  const style = tones[tone]
  return (
    <li className="min-w-0 rounded-xl border border-border bg-card p-4 shadow-soft">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium leading-tight text-muted-foreground">{label}</p>
        <span
          className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', style.icon)}
        >
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      <p
        className={cn(
          'mt-3 break-words text-xl font-bold tabular-nums leading-none sm:text-3xl',
          value === 0 ? 'text-muted-foreground' : style.value,
        )}
      >
        {value}
      </p>
    </li>
  )
}
