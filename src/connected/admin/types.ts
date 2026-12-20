import type { Json, Tables } from '@/lib/database.types'

export type Student = Tables<'students'> & {
  wallet: Tables<'wallets'> | null
  card_active: boolean
}
export type Product = Tables<'products'>
export type Slot = Tables<'pickup_slots'>
export type Person = {
  id: string
  name: string
  email: string
  role: string
  active: boolean
  students?: Pick<Student, 'id' | 'name' | 'registration'>[]
}
export type Registry = {
  source_id: string
  name: string
  email: string | null
  verified: boolean
  profile_id: string | null
  error: string | null
  students: Pick<Student, 'id' | 'name' | 'registration'>[]
}
export type Settings = { sales_enabled: boolean; recharges_enabled: boolean }
export type Overview = {
  students: number
  cards: number
  staff: number
  families_pending: number
  stock_low: number
  orders: number
  sales_cents: number
  settings: Settings
}
export type Card = Pick<Student, 'name' | 'registration' | 'class_name'> & {
  student_id: string
  token: string
}
export type Receipt = {
  id: string
  student: string
  payment_id: string
  gross_cents: number
  net_cents: number | null
  status: string
  created_at: string
  credited_at?: string
}
export type Sale = {
  id: string
  code: number
  student: string
  service_date: string
  channel: string
  total_cents: number
  status: string
}
export type Finance = {
  sales: { amount_cents: number; orders: number }
  topups: {
    gross_cents: number
    net_cents: number
    fee_cents: number
    pending: number
    review_required: number
  }
  review: Receipt[]
  orders: Sale[]
  receipts: Receipt[]
}
export type AdminData = {
  overview: Overview
  students: Student[]
  staff: Person[]
  guardians: Person[]
  registry: Registry[]
  payers: { profile_id: string; production: boolean; sandbox: boolean }[]
  products: Product[]
  slots: Slot[]
}
export type Section = 'overview' | 'students' | 'families' | 'menu' | 'finance'
export type Action = (action: string, input: Json, success?: string) => Promise<boolean>
