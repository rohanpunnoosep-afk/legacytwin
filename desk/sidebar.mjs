import { createHash } from 'node:crypto'
import { z } from 'zod'
import { localColumns } from './module-fields.mjs'
import { check } from './store.mjs'

// Built-in destinations retain their route and behavior when their presentation changes.
const builtins = [
  ['Home', 'Layers', 'Workspace'],
  ['Operations', 'Floor', 'Workspace'],
  ['Replacements', 'Swap', 'Workspace'],
  ['Orders', 'Bag', 'Workspace'],
  ['Inventory', 'Boxes', 'Workspace'],
  ['Workflow', 'Flow', 'Manage'],
  ['Activity', 'History', 'Manage'],
  ['ERP', 'Cable', 'Manage'],
].map(([id, icon, group]) => ({
  id,
  icon,
  group,
  label: id === 'Home' ? 'Digital twin' : id === 'ERP' ? 'Connect ERP' : id,
}))

const sourceId = /^(cases|orders|inventory|activity|table-[0-9a-f]{20})$/
const field = z.string().regex(/^[a-z_]{1,32}$/)
const moduleSchema = z
  .object({
    id: z.string().max(48),
    group: z.string().trim().min(1).max(24),
    label: z.string().trim().min(1).max(36),
    icon: z.enum([
      'Floor',
      'Swap',
      'Bag',
      'Boxes',
      'Flow',
      'History',
      'Cable',
      'Grid',
      'Truck',
      'Clock',
      'Users',
      'Chart',
      'Flag',
      'Star',
      'Receipt',
      'Layers',
    ]),
    hidden: z.boolean().optional(),
    source: z.string().regex(sourceId).optional(),
    columns: z.array(field).min(1).max(40).optional(),
    field: field.optional(),
    value: z.string().trim().max(100).optional(),
  })
  .strict()

// Pages of the same ERP list form one module. Different origins or schemas never
// inherit each other's filters, even when the visible section names are identical.
export function twinSources(twin, demo = false) {
  const sources = new Map()
  for (const t of twin?.tables ?? []) {
    const key = JSON.stringify([demo ? 'northline' : twin.origin, t.name, [...t.columns].sort()])
    const id = 'table-' + createHash('sha256').update(key).digest('hex').slice(0, 20)
    if (!sources.has(id)) {
      const title =
        t.name !== 'Current page'
          ? t.name
          : t.columns.includes('order_id')
            ? 'Sales orders'
            : t.columns.includes('sku')
              ? 'Products'
              : t.columns.includes('customer')
                ? 'Customers'
                : 'Records'
      const base = 'ERP · ' + title
      let label = base,
        n = 1
      while ([...sources.values()].some((s) => s.label === label)) label = base + ' ' + ++n
      sources.set(id, { id, label, columns: t.columns, rows: [] })
    }
    sources.get(id).rows.push(...t.records)
  }
  const stock = new Map((twin?.relationships ?? []).map((r) => [r.sku, r.stock]))
  const orders = [...sources.values()].filter(
    (t) =>
      t.columns.includes('order_id') && t.columns.includes('sku') && /Orders|Sales orders/.test(t.label),
  )
  if (orders.length && stock.size) {
    const rows = orders.flatMap((t) =>
      t.rows
        .filter((r) => stock.get(r.sku?.toUpperCase()) === '0')
        .map((r) => ({
          order_id: r.order_id,
          sku: r.sku,
          customer: r.customer ?? '',
          status: r.status ?? '',
          stock: '0',
        })),
    )
    const id =
      'table-' +
      createHash('sha256')
        .update(
          'risk/' +
            orders
              .map((t) => t.id)
              .sort()
              .join('/'),
        )
        .digest('hex')
        .slice(0, 20)
    sources.set(id, {
      id,
      label: 'Stock risk',
      columns: ['order_id', 'sku', 'customer', 'status', 'stock'],
      rows,
    })
  }
  const rank = new Map(twin?.design?.order.map((id, i) => [id, i]))
  return [...sources.values()].sort((a, b) => (rank.get(a.id) ?? 100) - (rank.get(b.id) ?? 100))
}
export function sidebar(saved, twin, demo = false) {
  const sources = twinSources(twin, demo)
  const defaults = [
    ...builtins,
    ...sources.map((s) => ({
      id: s.id,
      source: s.id,
      label: s.label,
      group: 'Digital twin',
      icon: s.columns.includes('order_id')
        ? 'Receipt'
        : s.columns.includes('sku')
          ? 'Boxes'
          : s.columns.includes('customer')
            ? 'Users'
            : 'Grid',
    })),
  ]
  const remaining = new Map(defaults.map((m) => [m.id, m]))
  const items = []
  for (const item of saved?.items ?? []) {
    if (item.source?.startsWith('table-') && !sources.some((s) => s.id === item.source)) continue
    if (remaining.delete(item.id) || item.id.startsWith('view-')) items.push(item)
  }
  if (remaining.has('Home')) {
    items.unshift(remaining.get('Home'))
    remaining.delete('Home')
  }
  items.push(...remaining.values())
  if (!items.some((m) => !m.hidden)) items.find((m) => m.id === 'Operations').hidden = false
  return {
    items,
    defaults,
    sources,
    version: saved?.version ?? 0,
    snapshot: twin?.id ?? '',
    at: twin?.at,
    design: twin?.design,
    ai: twin?.ai,
    notes: twin?.warnings?.length,
    demo,
  }
}

export function validateLayout(d, current) {
  check(
    d.snapshot === current.snapshot && d.version === current.version,
    'Sidebar changed. Close the editor, refresh and try again.',
  )
  if (d.reset === true) return []
  const result = z.array(moduleSchema).min(1).max(100).safeParse(d.items)
  check(result.success, 'Check module names, icons and fields.')
  const items = result.data
  const seen = new Set()
  for (const m of items) {
    check(!seen.has(m.id), 'Each module must have a unique ID.')
    seen.add(m.id)
    const original = current.defaults.find((x) => x.id === m.id)
    check(
      original ? m.source === original.source : /^view-[0-9a-f-]{36}$/.test(m.id) && !!m.source,
      'Unknown module.',
    )
    check(m.source || (!m.columns && !m.field && !m.value), 'Only data views can use filters.')
    if (m.source) {
      const columns = localColumns[m.source] ?? current.sources.find((s) => s.id === m.source)?.columns
      check(
        columns &&
          (!m.field || columns.includes(m.field)) &&
          (!m.columns ||
            (new Set(m.columns).size === m.columns.length &&
              m.columns.every((c) => columns.includes(c)))),
        'Select fields from the current data source.',
      )
    }
  }
  check(
    current.defaults.every((m) => seen.has(m.id)),
    'Hide built-in modules instead of deleting them.',
  )
  check(
    items.some((m) => !m.hidden),
    'Keep at least one module visible.',
  )
  return items
}
