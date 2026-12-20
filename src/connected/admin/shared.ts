import type { Json } from '@/lib/database.types'
import type { CantinaClient } from '../repository'
import type { Section } from './types'

export const money = (cents: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
export const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
export const roleLabels: Record<string, string> = {
  guardian: 'Responsável',
  cashier: 'Balcão',
  kitchen: 'Cozinha',
  admin: 'Administrador',
}
export const foodImages = [
  'pao-de-queijo',
  'bolo-de-cenoura',
  'suco-de-laranja',
  'salada-de-frutas',
  'sanduiche',
]
export const dateTime = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
})
export const timeOnly = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'America/Sao_Paulo',
})
export const tabs: [Section, string][] = [
  ['overview', 'Visão geral'],
  ['students', 'Alunos e cartões'],
  ['families', 'Acessos'],
  ['menu', 'Cardápio'],
  ['finance', 'Financeiro'],
]

export async function rpc<T>(client: CantinaClient, action: string, input: Json = {}) {
  const { data, error } = await client.rpc('admin_cantina', { p_action: action, p_input: input })
  if (error) throw new Error(error.message)
  return data as unknown as T
}

export function downloadCsv(
  filename: string,
  columns: string[],
  values: (string | number | null | undefined)[][],
) {
  const quote = (value: string | number | null | undefined) => {
    let cell = String(value ?? '')
    if (typeof value === 'string' && /^[\s]*[=+\-@\t\r]/.test(cell)) cell = `'${cell}`
    return `"${cell.replaceAll('"', '""')}"`
  }
  const blob = new Blob(
    ['\ufeff', [columns, ...values].map((row) => row.map(quote).join(';')).join('\r\n')],
    { type: 'text/csv;charset=utf-8' },
  )
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function financeRows<T extends { id: string; created_at: string }>(
  client: CantinaClient,
  kind: 'orders' | 'receipts',
  from: string,
  to: string,
) {
  const rows: T[] = []
  let cursor: T | undefined
  for (;;) {
    const { data, error } = await client.rpc('admin_finance_export', {
      p_kind: kind,
      p_from: from,
      p_to: to,
      p_cursor_at: cursor?.created_at,
      p_cursor_id: cursor?.id,
    })
    if (error) throw new Error(error.message)
    const page = data as T[]
    rows.push(...page)
    if (page.length < 500) return rows
    cursor = page.at(-1)
  }
}
