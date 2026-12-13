export type Order = {
  ref: string
  sku: string
  name: string
  cents: number
  customer: string
  added: number
}
export type Ticket = Order & {
  num: number
  state: string
  owner: string
  reason: string
  created: number
  reserved: number
  instant: number
  days: number
  sent: number | null
  received: number | null
  due: number | null
  tracking: string
  carrier: string
  cancelled: number | null
}
export type Product = { sku: string; name: string; stock: number; free: number }
export type Entry = {
  seq: number
  at: number
  actor: string
  subject: string
  action: string
  detail: string
}
export type QueueName = 'inventory' | 'shipping' | 'overdue'
export type QueueItem = { num: number; title: string; detail: string; draft?: string; canReserve?: boolean }
type Policy = { shipOn: string; returnDays: number; limit: number | null }
type Audit = {
  eligible: number
  available: number
  orders: number
  cents: number
  checks: [string, boolean][]
  passed: boolean
}
export type Operation = {
  id: string
  at: number
  request: string
  ai: boolean
  automatic?: boolean
  parent?: string
  thread?: string
  status: 'running' | 'review' | 'approved' | 'dismissed' | 'done' | 'failed'
  answer?: string
  intent?: string
  fallback?: boolean
  syncError?: boolean
  revision: number
  steps: {
    who: string
    title: string
    result?: string
    advice?: string
    progress?: string
    droid?: boolean
    state: string
    id: string
    needs: string[]
  }[]
  action?: { op: string; reason?: string }
  caseNumber?: number
  ref?: string
  customer?: string
  title?: string
  free?: number
  sku?: string
  terms?: string
  insight?: { limit: number; additional: number; available: number }
  simulation?: {
    rule: Policy
    baseline: Policy
    current: Audit
    next: Audit
    alternative?: Audit & { limit: number }
  }
}
export type Workspace = {
  requests: Operation[]
  queues: Record<QueueName, QueueItem[]>
  company: string
  operator: string
  revision: number
  cases: Ticket[]
  orders: Order[]
  products: Product[]
  events: Entry[]
  rule: { shipOn: string; returnDays: number; limit: number | null }
  draft: unknown
  active: unknown
}
export type Scope = 'sample' | 'company'
export type Command = Record<string, unknown>
export const money = (n: number) =>
  (n / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: n % 100 ? 2 : 0,
  })
export const date = (n: number) =>
  new Date(n).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(new Date(n).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
  })
export const when = (n: number) =>
  date(n) + ' · ' + new Date(n).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
export const open = (c: Ticket) => !['Closed', 'Cancelled'].includes(c.state)
export const status = (s: string) => (s === 'In transit' ? 'Return due' : s)
export const matches = (q: string, ...keys: string[]) =>
  keys.join(' ').toLowerCase().includes(q.trim().toLowerCase())
export function download(name: string, rows: (string | number)[][]) {
  const cell = (v: string | number) =>
    '"' +
    String(v)
      .replace(/^\s*[=+\-@\t\r]/, "'$&")
      .replaceAll('"', '""') +
    '"'
  const url = URL.createObjectURL(
    new Blob(['\ufeff' + rows.map((row) => row.map(cell).join(',')).join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = name + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
