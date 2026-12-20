import { Check } from 'lucide-react'
import * as React from 'react'

import { cn } from '@/lib/utils'

interface CheckboxProps extends Omit<React.ComponentProps<'input'>, 'type' | 'children'> {
  label: React.ReactNode
  description?: React.ReactNode
}

/**
 * Caixa de confirmação com área de clique grande — a linha inteira é o
 * rótulo, o que ajuda bastante no toque em telas pequenas.
 *
 * O estado visual vem do React, e não de variantes `peer-checked`, para que a
 * marcação apareça de forma previsível em qualquer navegador.
 */
const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, label, description, checked, defaultChecked, onChange, ...props }, ref) => {
    const [internalChecked, setInternalChecked] = React.useState(defaultChecked ?? false)
    const isControlled = checked !== undefined
    const isChecked = isControlled ? checked : internalChecked

    function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
      if (!isControlled) setInternalChecked(event.target.checked)
      onChange?.(event)
    }

    return (
      <label
        className={cn(
          'flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors',
          isChecked
            ? 'border-primary bg-accent/50'
            : 'border-border bg-card hover:border-primary/40',
          className,
        )}
      >
        <input
          ref={ref}
          type="checkbox"
          className="peer sr-only"
          checked={isChecked}
          onChange={handleChange}
          {...props}
        />

        <span
          aria-hidden
          className={cn(
            'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2',
            isChecked
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-input bg-card',
          )}
        >
          {isChecked && <Check className="size-3.5" />}
        </span>

        <span className="min-w-0 space-y-0.5">
          <span className="block text-sm font-medium leading-snug text-foreground">{label}</span>
          {description && (
            <span className="block text-sm leading-relaxed text-muted-foreground">
              {description}
            </span>
          )}
        </span>
      </label>
    )
  },
)
Checkbox.displayName = 'Checkbox'

export { Checkbox }
