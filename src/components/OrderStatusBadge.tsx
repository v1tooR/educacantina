import { Badge } from './ui/badge'
import { statusLabel, type OrderStatus } from '@/domain/model'

const tones = {
  confirmed: 'accent',
  preparing: 'warning',
  ready: 'success',
  delivered: 'secondary',
  cancelled: 'destructive',
} as const

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge variant={tones[status]} className="status-label">
      {statusLabel[status]}
    </Badge>
  )
}
