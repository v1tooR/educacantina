import { AlertCircle, CheckCircle2 } from 'lucide-react'
import { Alert, AlertDescription } from './ui/alert'

export function FeedbackNotice({ text, error = false }: { text: string; error?: boolean }) {
  const Icon = error ? AlertCircle : CheckCircle2
  return (
    <Alert
      variant={error ? 'destructive' : 'success'}
      role={error ? 'alert' : 'status'}
      className="my-3"
    >
      <Icon aria-hidden />
      <AlertDescription>{text}</AlertDescription>
    </Alert>
  )
}
