import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
import { Dialog } from './Dialog'
import { Button } from './ui/button'
import { Textarea } from './ui/textarea'
import { Label } from './ui/label'

type Confirmation = {
  confirm: (message: string) => Promise<boolean>
  askReason: (message: string) => Promise<string | null>
}
const ConfirmationContext = createContext<Confirmation | null>(null)

export function useConfirmation() {
  const context = useContext(ConfirmationContext)
  if (!context) throw new Error('Confirmação fora do provedor.')
  return context
}

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<{ message: string; reason: boolean }>()
  const [reason, setReason] = useState('')
  const pending = useRef<((value: string | null) => void) | null>(null)

  function ask(message: string, needsReason: boolean) {
    if (pending.current) return Promise.resolve(null)
    setReason('')
    setRequest({ message, reason: needsReason })
    return new Promise<string | null>((resolve) => {
      pending.current = resolve
    })
  }

  function finish(value: string | null) {
    const resolve = pending.current
    pending.current = null
    setRequest(undefined)
    resolve?.(value)
  }

  return (
    <ConfirmationContext.Provider
      value={{
        confirm: async (message) => (await ask(message, false)) !== null,
        askReason: (message) => ask(message, true),
      }}
    >
      {children}
      {request && (
        <Dialog
          title={request.reason ? 'Confirmar alteração' : 'Confirme a operação'}
          onClose={() => finish(null)}
        >
          <p>{request.message}</p>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              if (!request.reason || reason.trim().length >= 5)
                finish(request.reason ? reason.trim() : '')
            }}
          >
            {request.reason && (
              <div className="space-y-2">
                <Label htmlFor="confirmation-reason">Motivo da alteração</Label>
                <Textarea
                  id="confirmation-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  required
                  minLength={5}
                  maxLength={500}
                  rows={3}
                  autoFocus
                />
                <p className="text-xs text-muted-foreground">Informe pelo menos 5 caracteres.</p>
              </div>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" type="button" onClick={() => finish(null)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={request.reason && reason.trim().length < 5}>
                Confirmar
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </ConfirmationContext.Provider>
  )
}
