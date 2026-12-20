import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { FieldError } from '@/components/ui/field-error'
import { schoolDate } from '@/domain/rules'
import type { Action, Product, Slot } from './types'
import { foodImages, timeOnly } from './shared'

export function ProductEditor({
  product,
  action,
  close,
}: {
  product?: Product
  action: Action
  close: () => void
}) {
  const schema = z
    .object({
      name: z.string().trim().min(1, 'Informe o nome.').max(120, 'Use até 120 caracteres.'),
      category: z.string().trim().min(1, 'Informe a categoria.'),
      description: z.string(),
      price: z
        .number({ error: 'Informe o preço.' })
        .min(0.01, 'Informe um preço positivo.')
        .max(10000, 'Preço acima do limite.')
        .refine(
          (value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001,
          'Use até duas casas decimais.',
        ),
      stock: z
        .number({ error: 'Informe o estoque.' })
        .int('Informe uma quantidade inteira.')
        .min(
          product ? -(product.stock_remaining ?? 0) : 0,
          'A quantidade é maior que o estoque disponível.',
        ),
      reason: z.string(),
      dietary: z.string(),
      image: z.string(),
      active: z.boolean(),
    })
    .refine((value) => !product || value.stock === 0 || value.reason.trim().length >= 5, {
      path: ['reason'],
      error: 'Informe o motivo do ajuste de estoque.',
    })
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: product?.name ?? '',
      category: product?.category ?? '',
      description: product?.description ?? '',
      price: product ? product.price_cents / 100 : 5,
      stock: 0,
      reason: '',
      dietary:
        product?.dietary_information ?? 'Ingredientes e alérgenos a confirmar com a cantina.',
      image: product?.image_path ?? '',
      active: product?.active ?? true,
    },
  })
  return (
    <form
      className="admin-form"
      noValidate
      onSubmit={handleSubmit(async (values) => {
        const ok = await action('save_product', {
          id: product?.id,
          name: values.name,
          category: values.category,
          description: values.description,
          price_cents: Math.round(values.price * 100),
          stock_delta: values.stock,
          reason: values.reason,
          image_path: values.image,
          dietary_information: values.dietary,
          active: values.active,
        })
        if (ok) close()
      })}
    >
      <label>
        Nome
        <Input
          {...register('name')}
          maxLength={120}
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? 'product-name-error' : undefined}
        />
        <FieldError id="product-name-error" message={errors.name?.message} />
      </label>
      <label>
        Categoria
        <Input
          {...register('category')}
          aria-invalid={!!errors.category}
          aria-describedby={errors.category ? 'category-error' : undefined}
        />
        <FieldError id="category-error" message={errors.category?.message} />
      </label>
      <label>
        Descrição
        <Input {...register('description')} />
      </label>
      <label>
        Preço em reais
        <Input
          {...register('price', { valueAsNumber: true })}
          type="number"
          min="0.01"
          step="0.01"
          aria-invalid={!!errors.price}
          aria-describedby={errors.price ? 'product-price-error' : undefined}
        />
        <FieldError id="product-price-error" message={errors.price?.message} />
      </label>
      <label>
        {product ? 'Ajuste de estoque (+ ou −)' : 'Estoque inicial'}
        <Input
          {...register('stock', { valueAsNumber: true })}
          type="number"
          min={product ? -(product.stock_remaining ?? 0) : 0}
          step="1"
          aria-invalid={!!errors.stock}
          aria-describedby={errors.stock ? 'product-stock-error' : undefined}
        />
        <FieldError id="product-stock-error" message={errors.stock?.message} />
      </label>
      <label>
        Motivo de ajuste
        <Input
          {...register('reason')}
          aria-invalid={!!errors.reason}
          aria-describedby={errors.reason ? 'product-reason-error' : undefined}
        />
        <FieldError id="product-reason-error" message={errors.reason?.message} />
      </label>
      <label>
        Ingredientes e alérgenos
        <Input {...register('dietary')} />
      </label>
      <label>
        Foto
        <Select {...register('image')}>
          <option value="">Sem foto</option>
          {foodImages.map((name) => (
            <option key={name} value={`/menu/${name}.jpg`}>
              {name.replaceAll('-', ' ')}
            </option>
          ))}
        </Select>
      </label>
      <label className="admin-check">
        <input {...register('active')} type="checkbox" /> Produto ativo
      </label>
      <div className="admin-actions">
        <Button type="submit" disabled={isSubmitting}>
          Salvar produto
        </Button>
        <Button variant="outline" type="button" onClick={close}>
          Fechar
        </Button>
      </div>
    </form>
  )
}

export function SlotEditor({
  slot,
  action,
  close,
}: {
  slot?: Slot
  action: Action
  close: () => void
}) {
  const schema = z
    .object({
      date: z.iso.date('Informe uma data válida.'),
      label: z.string().trim().min(1, 'Informe o nome do intervalo.'),
      starts: z.string().regex(/^\d{2}:\d{2}$/, 'Informe a hora de retirada.'),
      cutoff: z.string().regex(/^\d{2}:\d{2}$/, 'Informe o horário-limite.'),
      capacity: z
        .number({ error: 'Informe a capacidade.' })
        .int('Informe um número inteiro.')
        .min(Math.max(1, slot?.reserved_count ?? 0), 'A capacidade deve comportar as reservas.'),
      active: z.boolean(),
    })
    .refine((value) => value.cutoff <= value.starts, {
      path: ['cutoff'],
      error: 'O encerramento deve ocorrer até o horário de retirada.',
    })
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      date: slot?.service_date ?? schoolDate(),
      label: slot?.label ?? 'Manhã',
      starts: slot?.starts_at.slice(0, 5) ?? '09:30',
      cutoff: slot ? timeOnly.format(new Date(slot.cutoff_at)) : '09:00',
      capacity: slot?.capacity ?? 100,
      active: slot?.active ?? true,
    },
  })
  return (
    <form
      className="admin-form"
      noValidate
      onSubmit={handleSubmit(async (values) => {
        if (
          await action('save_slot', {
            id: slot?.id,
            service_date: values.date,
            label: values.label,
            starts_at: values.starts,
            cutoff_time: values.cutoff,
            capacity: values.capacity,
            active: values.active,
          })
        )
          close()
      })}
    >
      <label>
        Data
        <Input
          {...register('date')}
          type="date"
          aria-invalid={!!errors.date}
          aria-describedby={errors.date ? 'slot-date-error' : undefined}
        />
        <FieldError id="slot-date-error" message={errors.date?.message} />
      </label>
      <label>
        Nome do intervalo
        <Input
          {...register('label')}
          aria-invalid={!!errors.label}
          aria-describedby={errors.label ? 'slot-label-error' : undefined}
        />
        <FieldError id="slot-label-error" message={errors.label?.message} />
      </label>
      <label>
        Hora de retirada
        <Input
          {...register('starts')}
          type="time"
          aria-invalid={!!errors.starts}
          aria-describedby={errors.starts ? 'slot-start-error' : undefined}
        />
        <FieldError id="slot-start-error" message={errors.starts?.message} />
      </label>
      <label>
        Encerramento dos pedidos
        <Input
          {...register('cutoff')}
          type="time"
          aria-invalid={!!errors.cutoff}
          aria-describedby={errors.cutoff ? 'slot-cutoff-error' : undefined}
        />
        <FieldError id="slot-cutoff-error" message={errors.cutoff?.message} />
      </label>
      <label>
        Capacidade
        <Input
          {...register('capacity', { valueAsNumber: true })}
          type="number"
          min={Math.max(1, slot?.reserved_count ?? 0)}
          aria-invalid={!!errors.capacity}
          aria-describedby={errors.capacity ? 'slot-capacity-error' : undefined}
        />
        <FieldError id="slot-capacity-error" message={errors.capacity?.message} />
      </label>
      <label className="admin-check">
        <input {...register('active')} type="checkbox" /> Disponível
      </label>
      <div className="admin-actions">
        <Button type="submit" disabled={isSubmitting}>
          Salvar horário
        </Button>
        <Button variant="outline" type="button" onClick={close}>
          Fechar
        </Button>
      </div>
    </form>
  )
}
