import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { FieldError } from '@/components/ui/field-error'
import { Checkbox } from '@/components/ui/checkbox'
import type { Product } from './repository'

const policySchema = z.object({
  limit: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || (/^\d+(\.\d{1,2})?$/.test(value) && Number(value) <= 1000000),
      'Informe um limite válido com até duas casas decimais.',
    ),
  blocked: z.array(z.string()).max(200, 'Selecione até 200 produtos.'),
})

export function WalletControls({
  dailyLimit,
  restrictedIds,
  products,
  busy,
  save,
}: {
  dailyLimit: number | null
  restrictedIds: string[]
  products: Product[]
  busy: boolean
  save: (dailyLimit: number | null, blocked: string[]) => Promise<void>
}) {
  const {
    register,
    control,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof policySchema>>({
    resolver: zodResolver(policySchema),
    defaultValues: {
      limit: dailyLimit === null ? '' : String(dailyLimit / 100),
      blocked: restrictedIds,
    },
  })
  const blocked = useWatch({ control, name: 'blocked' })
  return (
    <form
      className="connected-topup connected-policy"
      noValidate
      onSubmit={handleSubmit((values) =>
        save(values.limit === '' ? null : Math.round(Number(values.limit) * 100), values.blocked),
      )}
    >
      <label>
        Limite diário em reais (vazio = sem limite)
        <Input
          {...register('limit')}
          type="number"
          min="0"
          step="0.01"
          max="1000000"
          aria-invalid={!!errors.limit}
          aria-describedby={errors.limit ? 'wallet-limit-error' : undefined}
        />
        <FieldError id="wallet-limit-error" message={errors.limit?.message} />
      </label>
      <p className="text-sm text-muted-foreground">Marque os produtos que deseja bloquear.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {products.map((p) => (
          <Checkbox
            key={p.id}
            label={p.name}
            checked={blocked.includes(p.id)}
            onChange={(e) =>
              setValue(
                'blocked',
                e.target.checked ? [...blocked, p.id] : blocked.filter((id) => id !== p.id),
                { shouldDirty: true },
              )
            }
          />
        ))}
      </div>
      <FieldError id="wallet-products-error" message={errors.blocked?.message} />
      <Button type="submit" disabled={busy || isSubmitting}>
        Salvar controles
      </Button>
    </form>
  )
}
