import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Action, AdminData, Person, Registry } from './types'
import { roleLabels, normalize } from './shared'
import { useConfirmation } from '@/components/ConfirmationProvider'
import { AccessEditor, PayerEditor, LinkStudentEditor } from './AccessForms'
import { Badge } from '@/components/ui/badge'

export function AccessPanel({
  data,
  action,
  createAccess,
  linkPayer,
}: {
  data: AdminData
  action: Action
  createAccess: (input: Record<string, string>) => Promise<boolean>
  linkPayer: (profileId: string, customerId: string) => Promise<boolean>
}) {
  const { askReason } = useConfirmation()
  const [search, setSearch] = useState('')
  const [show, setShow] = useState<'pending' | 'guardians' | 'staff'>('pending')
  const [source, setSource] = useState<Registry>()
  const [role, setRole] = useState('guardian')
  const [link, setLink] = useState<Person>()
  const [payer, setPayer] = useState<Person>()
  const matches = (name: string, email: string | null) =>
    normalize(`${name} ${email ?? ''}`).includes(normalize(search))
  return (
    <section className="admin-box">
      <h2>Equipe e responsáveis</h2>
      <div className="admin-actions">
        {(['pending', 'guardians', 'staff'] as const).map((value) => (
          <Button
            variant={show === value ? 'default' : 'outline'}
            key={value}
            type="button"
            className="button"
            onClick={() => setShow(value)}
          >
            {value === 'pending' ? 'Pendentes' : value === 'guardians' ? 'Responsáveis' : 'Equipe'}
          </Button>
        ))}
      </div>
      <AccessEditor
        key={source?.source_id ?? 'new'}
        source={source}
        students={data.students}
        role={role}
        setRole={setRole}
        createAccess={createAccess}
        clear={() => setSource(undefined)}
      />
      <label>
        Buscar
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Nome ou e-mail"
        />
      </label>
      {show === 'pending' ? (
        <div className="admin-list">
          {data.registry
            .filter((r) => !r.profile_id && matches(r.name, r.email))
            .map((r) => (
              <article className="admin-row" key={r.source_id}>
                <div>
                  <strong>{r.name}</strong>
                  <p>{r.email || 'E-mail a confirmar'}</p>
                  <small>{r.students.map((s) => s.name).join(' · ')}</small>
                </div>
                <Button
                  variant="outline"
                  className="button"
                  type="button"
                  onClick={() => {
                    setSource(r)
                    setTimeout(
                      () =>
                        document.querySelector('.admin-form')?.scrollIntoView({ block: 'start' }),
                      0,
                    )
                  }}
                >
                  Conferir
                </Button>
              </article>
            ))}
        </div>
      ) : (
        <div className="admin-list">
          {(show === 'staff' ? data.staff : data.guardians)
            .filter((p) => matches(p.name, p.email))
            .map((p) => (
              <article className="admin-row" key={p.id}>
                <div>
                  <strong>{p.name}</strong>
                  <p>{p.email}</p>
                  <small>
                    {roleLabels[p.role]}{' '}
                    <Badge variant={p.active ? 'success' : 'secondary'}>
                      {p.active ? 'Ativo' : 'Inativo'}
                    </Badge>
                  </small>
                  {p.role === 'guardian' && (
                    <p>
                      Asaas produção:{' '}
                      {data.payers.find((pay) => pay.profile_id === p.id)?.production
                        ? 'Vinculado'
                        : 'Pendente'}
                    </p>
                  )}
                  {p.students?.map((s) => (
                    <div className="admin-link" key={s.id}>
                      {s.name}
                      <Button
                        variant="link"
                        size="sm"
                        type="button"
                        className="text-button"
                        onClick={async () => {
                          const reason = await askReason('Motivo da remoção do vínculo')
                          if (reason)
                            void action('unlink_guardian', {
                              profile_id: p.id,
                              student_id: s.id,
                              reason,
                            })
                        }}
                      >
                        Remover vínculo
                      </Button>
                    </div>
                  ))}
                </div>
                <div className="admin-actions">
                  <Button
                    variant="outline"
                    className="button"
                    type="button"
                    onClick={async () => {
                      const reason = await askReason('Motivo da alteração de acesso')
                      if (reason)
                        void action(p.role === 'guardian' ? 'guardian_active' : 'staff_active', {
                          id: p.id,
                          active: !p.active,
                          reason,
                        })
                    }}
                  >
                    {p.active ? 'Desativar' : 'Ativar'}
                  </Button>
                  {p.role === 'guardian' && p.active && (
                    <>
                      <Button
                        variant="outline"
                        type="button"
                        className="button"
                        onClick={() => setLink(p)}
                      >
                        Vincular aluno
                      </Button>
                      <Button
                        variant="outline"
                        type="button"
                        className="button"
                        onClick={() => setPayer(p)}
                      >
                        Verificar pagador
                      </Button>
                    </>
                  )}
                </div>
              </article>
            ))}
        </div>
      )}
      {payer && (
        <PayerEditor
          key={payer.id}
          payer={payer}
          linkPayer={linkPayer}
          close={() => setPayer(undefined)}
        />
      )}
      {link && (
        <LinkStudentEditor
          key={link.id}
          person={link}
          students={data.students}
          action={action}
          close={() => setLink(undefined)}
        />
      )}
    </section>
  )
}
