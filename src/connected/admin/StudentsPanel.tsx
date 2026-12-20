import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import type { Action, Student } from './types'
import { money, normalize } from './shared'
import { useConfirmation } from '@/components/ConfirmationProvider'

const studentSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome.').max(120, 'Use até 120 caracteres.'),
  registration: z.string().trim().min(1, 'Informe a matrícula.'),
  class_name: z.string().trim().min(1, 'Informe a turma.'),
  active: z.boolean(),
})

function StudentEditor({
  student,
  action,
  close,
}: {
  student?: Student
  action: Action
  close: () => void
}) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof studentSchema>>({
    resolver: zodResolver(studentSchema),
    defaultValues: {
      name: student?.name ?? '',
      registration: student?.registration ?? '',
      class_name: student?.class_name ?? '',
      active: student?.active ?? true,
    },
  })
  return (
    <form
      className="admin-form"
      noValidate
      onSubmit={handleSubmit(async (values) => {
        if (await action('save_student', { id: student?.id, ...values })) close()
      })}
    >
      <label>
        Nome
        <Input
          {...register('name')}
          maxLength={120}
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? 'student-name-error' : undefined}
        />
        {errors.name && (
          <span id="student-name-error" className="text-sm text-destructive" role="alert">
            {errors.name.message}
          </span>
        )}
      </label>
      <label>
        Matrícula
        <Input
          {...register('registration')}
          aria-invalid={!!errors.registration}
          aria-describedby={errors.registration ? 'student-registration-error' : undefined}
        />
        {errors.registration && (
          <span id="student-registration-error" className="text-sm text-destructive" role="alert">
            {errors.registration.message}
          </span>
        )}
      </label>
      <label>
        Turma
        <Input
          {...register('class_name')}
          aria-invalid={!!errors.class_name}
          aria-describedby={errors.class_name ? 'student-class-error' : undefined}
        />
        {errors.class_name && (
          <span id="student-class-error" className="text-sm text-destructive" role="alert">
            {errors.class_name.message}
          </span>
        )}
      </label>
      <label className="admin-check">
        <input {...register('active')} type="checkbox" /> Aluno ativo
      </label>
      <div className="admin-actions">
        <Button type="submit" disabled={isSubmitting}>
          Salvar aluno
        </Button>
        <Button variant="outline" type="button" onClick={close}>
          Fechar
        </Button>
      </div>
    </form>
  )
}

export function StudentsPanel({
  students,
  action,
  issue,
}: {
  students: Student[]
  action: Action
  issue: (students: string[], replace: boolean) => Promise<boolean>
}) {
  const { confirm } = useConfirmation()
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [editing, setEditing] = useState<Student | 'new' | null>(null)
  const matching = students.filter((s) =>
    normalize(`${s.name} ${s.registration} ${s.class_name}`).includes(normalize(search)),
  )
  const eligible = matching
    .filter((s) => s.active && !s.card_active)
    .slice(0, 50)
    .map((s) => s.id)
  const edit = editing === 'new' ? undefined : (editing ?? undefined)
  return (
    <section className="admin-box">
      <div className="admin-actions">
        <h2>Alunos e carteirinhas</h2>
        <Button
          variant="default"
          type="button"
          className="button"
          onClick={() => setEditing('new')}
        >
          Novo aluno
        </Button>
      </div>
      {editing && (
        <StudentEditor
          key={edit?.id ?? 'new'}
          student={edit}
          action={action}
          close={() => setEditing(null)}
        />
      )}
      <label>
        Buscar aluno ou turma
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Nome, matrícula ou turma"
        />
      </label>
      <div className="admin-actions">
        <Button
          variant="outline"
          type="button"
          className="button"
          onClick={() => setSelected(eligible)}
        >
          Selecionar até 50 sem QR
        </Button>
        <Button variant="outline" type="button" className="button" onClick={() => setSelected([])}>
          Limpar
        </Button>
        <Button
          variant="default"
          type="button"
          className="button"
          disabled={!selected.length}
          onClick={() =>
            void issue(selected, false).then((ok) => {
              if (ok) setSelected([])
            })
          }
        >
          Emitir ({selected.length})
        </Button>
      </div>
      <p className="muted">{matching.length} aluno(s) · lote de até 50</p>
      <div className="admin-list">
        {matching.map((s) => (
          <article className="admin-row" key={s.id}>
            <label className="admin-check">
              <input
                type="checkbox"
                aria-label={`Selecionar ${s.name}`}
                disabled={!s.active || (!selected.includes(s.id) && selected.length >= 50)}
                checked={selected.includes(s.id)}
                onChange={(e) =>
                  setSelected((prev) =>
                    e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id),
                  )
                }
              />
              <div>
                <strong>{s.name}</strong>
                <p>
                  {s.class_name} · {s.registration}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <Badge variant={s.card_active ? 'success' : 'secondary'}>
                    {s.card_active ? 'QR ativo' : 'Sem QR'}
                  </Badge>
                  <Badge variant={s.active ? 'accent' : 'secondary'}>
                    {s.active ? 'Ativo' : 'Inativo'}
                  </Badge>
                  <small>{money(s.wallet?.balance_cents ?? 0)}</small>
                  {s.wallet?.test_topups_enabled && <Badge variant="warning">Homologação</Badge>}
                </div>
              </div>
            </label>
            <div className="admin-actions">
              <Button
                variant="outline"
                type="button"
                className="button"
                onClick={() => setEditing(s)}
              >
                Editar
              </Button>
              {s.card_active && (
                <>
                  <Button
                    variant="outline"
                    type="button"
                    className="button"
                    disabled={!s.active}
                    onClick={async () => {
                      if (await confirm('O QR anterior será invalidado. Emitir outro?'))
                        void issue([s.id], true)
                    }}
                  >
                    Reemitir
                  </Button>
                  <Button
                    variant="outline"
                    type="button"
                    className="button"
                    onClick={async () => {
                      if (await confirm('Revogar o cartão atual?'))
                        void action('revoke_card', { student_id: s.id })
                    }}
                  >
                    Revogar
                  </Button>
                </>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
