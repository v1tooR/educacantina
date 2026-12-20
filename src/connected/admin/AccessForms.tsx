import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { FieldError } from '@/components/ui/field-error'
import { useConfirmation } from '@/components/ConfirmationProvider'
import type { Action, Person, Registry, Student } from './types'
import { roleLabels } from './shared'

export function AccessEditor({
  source,
  students,
  role,
  setRole,
  createAccess,
  clear,
}: {
  source?: Registry
  students: Student[]
  role: string
  setRole: (role: string) => void
  createAccess: (values: Record<string, string>) => Promise<boolean>
  clear: () => void
}) {
  const { confirm } = useConfirmation()
  const schema = z
    .object({
      name: z.string().trim().min(1, 'Informe o nome.').max(120, 'Use até 120 caracteres.'),
      email: z.string().trim().email('Informe um e-mail válido.'),
      student_id: z.string().optional(),
    })
    .refine((values) => !!source || role !== 'guardian' || !!values.student_id, {
      path: ['student_id'],
      error: 'Selecione o aluno.',
    })
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { name: source?.name ?? '', email: source?.email ?? '', student_id: '' },
    shouldUnregister: true,
  })
  return (
    <form
      className="admin-form"
      noValidate
      onSubmit={handleSubmit(async (values) => {
        if (
          !(await confirm(
            'Confirma que a escola conferiu a identidade, o e-mail e o vínculo deste usuário?',
          ))
        )
          return
        if (
          await createAccess({
            name: values.name,
            email: values.email,
            role: source ? 'guardian' : role,
            ...(source ? { source_id: source.source_id } : {}),
            ...(values.student_id ? { student_id: values.student_id } : {}),
          })
        ) {
          reset()
          clear()
        }
      })}
    >
      <h3>{source ? 'Conferir cadastro da escola' : 'Liberar novo acesso'}</h3>
      <label>
        Nome
        <Input
          {...register('name')}
          maxLength={120}
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? 'access-name-error' : undefined}
        />
        <FieldError id="access-name-error" message={errors.name?.message} />
      </label>
      <label>
        E-mail
        <Input
          {...register('email')}
          type="email"
          aria-invalid={!!errors.email}
          aria-describedby={errors.email ? 'access-email-error' : undefined}
        />
        <FieldError id="access-email-error" message={errors.email?.message} />
      </label>
      {!source && (
        <label>
          Perfil
          <Select value={role} onChange={(event) => setRole(event.target.value)}>
            {Object.entries(roleLabels).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Select>
        </label>
      )}
      {source ? (
        <p className="muted">Alunos: {source.students.map((s) => s.name).join(', ')}</p>
      ) : (
        role === 'guardian' && (
          <label>
            Aluno
            <Select
              {...register('student_id')}
              aria-invalid={!!errors.student_id}
              aria-describedby={errors.student_id ? 'access-student-error' : undefined}
            >
              <option value="">Selecione</option>
              {students
                .filter((s) => s.active)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {s.registration}
                  </option>
                ))}
            </Select>
            <FieldError id="access-student-error" message={errors.student_id?.message} />
          </label>
        )
      )}
      <div className="admin-actions">
        <Button type="submit" disabled={isSubmitting}>
          Liberar acesso
        </Button>
        {source && (
          <Button variant="outline" type="button" onClick={clear}>
            Limpar
          </Button>
        )}
      </div>
    </form>
  )
}

const payerSchema = z.object({
  customer: z
    .string()
    .trim()
    .regex(/^cus_[a-zA-Z0-9_-]{1,120}$/, 'Informe um ID válido no formato cus_...'),
})
export function PayerEditor({
  payer,
  linkPayer,
  close,
}: {
  payer: Person
  linkPayer: (profileId: string, customerId: string) => Promise<boolean>
  close: () => void
}) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof payerSchema>>({
    resolver: zodResolver(payerSchema),
    defaultValues: { customer: '' },
  })
  return (
    <form
      className="admin-form"
      noValidate
      onSubmit={handleSubmit(async (values) => {
        if (await linkPayer(payer.id, values.customer)) close()
      })}
    >
      <h3>Pagador Asaas de {payer.name}</h3>
      <p className="muted">
        Informe o ID do cadastro Asaas da mesma conta da escola. O e-mail precisa coincidir com o
        e-mail confirmado do responsável.
      </p>
      <label>
        ID do cliente Asaas
        <Input
          {...register('customer')}
          placeholder="cus_..."
          aria-invalid={!!errors.customer}
          aria-describedby={errors.customer ? 'payer-error' : undefined}
        />
        <FieldError id="payer-error" message={errors.customer?.message} />
      </label>
      <div className="admin-actions">
        <Button type="submit" disabled={isSubmitting}>
          Verificar e vincular
        </Button>
        <Button variant="outline" type="button" onClick={close}>
          Fechar
        </Button>
      </div>
    </form>
  )
}

const linkSchema = z.object({ student: z.string().min(1, 'Selecione um aluno.') })
export function LinkStudentEditor({
  person,
  students,
  action,
  close,
}: {
  person: Person
  students: Student[]
  action: Action
  close: () => void
}) {
  const { confirm } = useConfirmation()
  const eligible = students.filter((s) => s.active && !person.students?.some((p) => p.id === s.id))
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof linkSchema>>({
    resolver: zodResolver(linkSchema),
    defaultValues: { student: eligible[0]?.id ?? '' },
  })
  return (
    <form
      className="admin-form"
      noValidate
      onSubmit={handleSubmit(async (values) => {
        if (await confirm('Confere o vínculo deste responsável com o aluno?')) {
          if (await action('link_guardian', { profile_id: person.id, student_id: values.student }))
            close()
        }
      })}
    >
      <h3>Vincular aluno a {person.name}</h3>
      <label>
        Aluno
        <Select
          {...register('student')}
          aria-invalid={!!errors.student}
          aria-describedby={errors.student ? 'link-student-error' : undefined}
        >
          {!eligible.length && <option value="">Nenhum aluno disponível</option>}
          {eligible.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.registration}
            </option>
          ))}
        </Select>
        <FieldError id="link-student-error" message={errors.student?.message} />
      </label>
      <div className="admin-actions">
        <Button type="submit" disabled={isSubmitting || !eligible.length}>
          Confirmar vínculo
        </Button>
        <Button variant="outline" type="button" onClick={close}>
          Fechar
        </Button>
      </div>
    </form>
  )
}
