import { useRef, type ReactNode } from 'react'
import {
  Dialog as DialogRoot,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const previousFocus = useRef(document.activeElement)
  return (
    <DialogRoot
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        className="cantina-dialog"
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          if (previousFocus.current instanceof HTMLElement && previousFocus.current.isConnected) {
            event.preventDefault()
            previousFocus.current.focus()
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </DialogRoot>
  )
}
