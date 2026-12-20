import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, Tables } from '../lib/database.types'
import type { OrderStatus, Role } from '../domain/model'
import { schoolDate } from '../domain/rules'

export type CantinaClient = SupabaseClient<Database>
export type Profile = { id: string; display_name: string; role: Role }
export type Learner = Pick<Tables<'students'>, 'id' | 'name' | 'registration' | 'class_name'>
export type Product = Pick<
  Tables<'products'>,
  | 'id'
  | 'name'
  | 'description'
  | 'category'
  | 'price_cents'
  | 'stock_remaining'
  | 'dietary_information'
  | 'image_path'
>
export type PickupSlot = Pick<
  Tables<'pickup_slots'>,
  'id' | 'label' | 'service_date' | 'cutoff_at' | 'capacity' | 'reserved_count'
>
export type Order = Pick<
  Tables<'orders'>,
  'id' | 'code' | 'student_id' | 'service_date' | 'total_cents' | 'created_at'
> & {
  status: OrderStatus
  channel: 'preorder' | 'pos'
  student: Pick<Learner, 'name' | 'class_name' | 'registration'> | null
  pickup: { label: string } | null
  items: Pick<
    Tables<'order_items'>,
    'product_id' | 'product_name' | 'quantity' | 'unit_price_cents'
  >[]
}
export type OperationData = {
  students: Learner[]
  products: Product[]
  slots: PickupSlot[]
  orders: Order[]
  wallets: Tables<'wallets'>[]
  restrictions: Tables<'student_product_restrictions'>[]
}

const learnerFields = 'id,name,registration,class_name'

const orderFields =
  'id,code,student_id,service_date,total_cents,created_at,status,channel,student:students(name,class_name,registration),pickup:pickup_slots(label),items:order_items(product_id,product_name,quantity,unit_price_cents)'
const activeStatuses = ['confirmed', 'preparing', 'ready']
const finishedStatuses = ['delivered', 'cancelled']
const historyPageSize = 12

function rows<T>(result: { data: T[] | null; error: { message: string } | null }): T[] {
  if (result.error) throw new Error(result.error.message)
  return result.data ?? []
}

export async function loadPurchaseHistory(
  client: CantinaClient,
  studentId: string,
  cursor: Pick<Order, 'created_at' | 'id'> | null,
  signal: AbortSignal,
) {
  const query = client
    .from('orders')
    .select(orderFields)
    .eq('student_id', studentId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(historyPageSize + 1)
    .abortSignal(signal)

  if (cursor) {
    query.or(
      `created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`,
    )
  }

  const orders = rows(await query.overrideTypes<Order[], { merge: false }>())
  return { orders: orders.slice(0, historyPageSize), hasMore: orders.length > historyPageSize }
}

export async function loadOperation(
  client: CantinaClient,
  role: Role,
  signal: AbortSignal,
): Promise<OperationData> {
  const baseOrders = () => client.from('orders').select(orderFields).abortSignal(signal)
  const activeOrders = baseOrders()
    .in('status', activeStatuses)
    .order('service_date')
    .order('created_at')
    .order('id')
    .limit(100)
    .overrideTypes<Order[], { merge: false }>()
  const recentOrders = baseOrders()
    .in('status', finishedStatuses)
    .order('updated_at', { ascending: false })
    .order('id')
    .limit(15)
    .overrideTypes<Order[], { merge: false }>()

  const salesAccess = role !== 'kitchen'
  const slots =
    role === 'guardian'
      ? client
          .from('pickup_slots')
          .select('id,label,service_date,cutoff_at,capacity,reserved_count')
          .eq('active', true)
          .gte('service_date', schoolDate())
          .gt('cutoff_at', new Date().toISOString())
          .order('service_date')
          .order('starts_at')
          .limit(60)
          .abortSignal(signal)
      : null
  const [active, recent, learners, products, intervals, wallets, restrictions] = await Promise.all([
    activeOrders,
    recentOrders,
    role === 'guardian'
      ? client
          .from('students')
          .select(learnerFields)
          .eq('active', true)
          .order('name')
          .order('id')
          .limit(100)
          .abortSignal(signal)
      : null,
    salesAccess
      ? client
          .from('products')
          .select(
            'id,name,description,category,price_cents,stock_remaining,dietary_information,image_path',
          )
          .eq('active', true)
          .order('category')
          .order('name')
          .limit(150)
          .abortSignal(signal)
      : null,
    slots,
    role === 'guardian' ? client.from('wallets').select('*').abortSignal(signal) : null,
    role === 'guardian'
      ? client
          .from('student_product_restrictions')
          .select('student_id,product_id')
          .abortSignal(signal)
      : null,
  ])

  // Each query is a separate snapshot. An order that just changed groups can appear twice.
  const orders = new Map(rows(active).map((order) => [order.id, order]))
  for (const order of rows(recent)) orders.set(order.id, order)

  return {
    orders: [...orders.values()],
    students: learners ? rows(learners) : [],
    products: products ? rows(products) : [],
    slots: intervals ? rows(intervals) : [],
    wallets: wallets ? rows(wallets) : [],
    restrictions: restrictions ? rows(restrictions) : [],
  }
}

export async function loadCardAccount(
  client: CantinaClient,
  studentId: string,
  signal: AbortSignal,
) {
  const [student, wallet, restrictions] = await Promise.all([
    client
      .from('students')
      .select(learnerFields)
      .eq('id', studentId)
      .eq('active', true)
      .abortSignal(signal)
      .single(),
    client
      .from('wallets')
      .select('*')
      .eq('student_id', studentId)
      .abortSignal(signal)
      .maybeSingle(),
    client
      .from('student_product_restrictions')
      .select('student_id,product_id')
      .eq('student_id', studentId)
      .abortSignal(signal),
  ])
  if (student.error || wallet.error) throw new Error('Não foi possível carregar o aluno.')
  return {
    student: student.data,
    wallet: wallet.data ?? undefined,
    restrictions: rows(restrictions),
  }
}

export type Purchase = {
  studentId: string
  intervalId: string | null
  channel: 'preorder' | 'pos'
  items: { product_id: string; quantity: number }[]
}

export async function placeOrder(
  client: CantinaClient,
  purchase: Purchase,
  key: string,
  cardToken?: string,
) {
  if (cardToken) {
    return client.rpc('place_card_order', {
      p_token: cardToken,
      p_items: purchase.items,
      p_key: key,
    })
  }
  const args = {
    p_student_id: purchase.studentId,
    p_items: purchase.items,
    // The database also verifies that the supplied interval is valid for a preorder.
    p_slot_id:
      purchase.intervalId as Database['public']['Functions']['place_order']['Args']['p_slot_id'],
    p_channel: purchase.channel,
    p_key: key,
  }
  return client.rpc('place_order', args)
}

export function actionFor(
  role: Role,
  status: OrderStatus,
): { status: OrderStatus; label: string } | undefined {
  if (role === 'kitchen' || role === 'admin') {
    if (status === 'confirmed') return { status: 'preparing', label: 'Começar preparo' }
    if (status === 'preparing') return { status: 'ready', label: 'Marcar como pronto' }
  }
  if ((role === 'cashier' || role === 'admin') && status === 'ready') {
    return { status: 'delivered', label: 'Confirmar retirada' }
  }
}

const expectedFailures = new Set([
  'Saldo insuficiente.',
  'Limite diário excedido.',
  'Produto indisponível ou sem estoque.',
  'Produto bloqueado pela família.',
  'Intervalo indisponível.',
  'Aluno ou carteira bloqueados.',
  'Vínculo não autorizado.',
  'Carteira não encontrada.',
  'Transição não autorizada.',
  'Cartão inválido.',
  'Vendas temporariamente suspensas.',
  'Recargas temporariamente suspensas.',
])

export function businessFailure(message: string) {
  return expectedFailures.has(message) ? message : null
}
