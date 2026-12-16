export type OrderStatus = 'confirmed' | 'preparing' | 'ready' | 'delivered' | 'cancelled'
export type Role = 'guardian' | 'cashier' | 'kitchen' | 'admin'
export interface Student {
  id: string
  name: string
  className: string
  registration: string
  balanceCents: number
  dailyLimitCents: number | null
  spendingBlocked: boolean
  blockedProductIds: string[]
}
export interface Product {
  id: string
  name: string
  description: string
  category: string
  priceCents: number
  stock: number
  active: boolean
  illustration: string
  allergens: string
}
export interface Slot {
  id: string
  date: string
  label: string
  cutoff: string
  capacity: number
  reserved: number
}
export interface Order {
  id: string
  code: number
  studentId: string
  date: string
  slotId: string | null
  channel: 'preorder' | 'pos'
  status: OrderStatus
  totalCents: number
  items: { productId: string; name: string; quantity: number; priceCents: number }[]
  createdAt: string
  idempotencyKey: string
  fingerprint: string
}
export interface Movement {
  id: string
  studentId: string
  kind: 'topup' | 'purchase' | 'reversal'
  amountCents: number
  label: string
  createdAt: string
  referenceId: string
}
export interface CantinaState {
  students: Student[]
  products: Product[]
  slots: Slot[]
  orders: Order[]
  movements: Movement[]
}
export const statusLabel: Record<OrderStatus, string> = {
  confirmed: 'Confirmado',
  preparing: 'Em preparo',
  ready: 'Pronto para retirar',
  delivered: 'Entregue',
  cancelled: 'Cancelado',
}
