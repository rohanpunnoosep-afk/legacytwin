import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { openStore } from './store.mjs'
import { sidebar, validateLayout } from './sidebar.mjs'

const page = {
  name: 'Orders',
  columns: ['order_id', 'customer'],
  records: [{ order_id: 'A1', customer: 'Studio' }],
}
const example = {
  id: 'first',
  origin: 'https://training.example',
  tables: [page, { ...page, records: [{ order_id: 'A2', customer: 'Studio' }] }],
}
const custom = {
  id: 'view-' + randomUUID(),
  source: 'cases',
  icon: 'Clock',
  label: 'Late returns',
  group: 'Digital twin',
  field: 'status',
  value: 'Overdue',
  columns: ['case', 'customer'],
}

test('a saved layout changes navigation independently of the ledger and other workspaces', (t) => {
  const a = openStore(':memory:', true),
    b = openStore()
  t.after(() => {
    a.close()
    b.close()
  })
  const before = a.state()
  const current = sidebar(null, null)
  const items = [custom, ...current.items.toReversed().map((m) => ({ ...m, hidden: m.id === 'Orders' }))]
  a.saveSidebar(0, validateLayout({ ...current, items }, current))
  const loaded = sidebar(a.get('sidebar'), null)
  assert.deepEqual(loaded.items, items)
  assert.equal(loaded.version, 1)
  assert.equal(b.get('sidebar'), null)
  assert.deepEqual(a.state(), before)
  assert.throws(() => a.saveSidebar(0, []), /changed/)
  a.saveSidebar(1, validateLayout({ ...loaded, reset: true }, loaded))
  assert.deepEqual(sidebar(a.get('sidebar'), null).items, current.defaults)
})
test('ERP pages combine by schema and origin and refresh without stale rows', () => {
  const first = sidebar(null, example)
  assert.equal(first.sources.length, 1)
  assert.equal(first.sources[0].rows.length, 2)
  const saved = { items: first.items.map((m) => (m.source ? { ...m, label: 'Wholesale' } : m)) }
  const refreshed = sidebar(saved, {
    ...example,
    id: 'second',
    tables: [{ ...page, columns: page.columns.toReversed() }],
  })
  assert.equal(refreshed.items.at(-1).label, 'Wholesale')
  assert.equal(refreshed.sources[0].rows.length, 1)
  assert.equal(
    sidebar(saved, { ...example, origin: 'https://elsewhere.example' }).items.at(-1).label,
    'ERP · Orders',
  )
  assert.equal(sidebar(saved, null).items.length, first.defaults.length - 1)
  assert.throws(() => validateLayout(first, refreshed), /changed/)
})
test('configuration rejects duplicate or missing routes, unknown fields and untrusted sources', () => {
  const current = sidebar(null, example)
  for (const items of [
    current.items.slice(1),
    [...current.items, custom, custom],
    current.items.map((m) => ({ ...m, hidden: true })),
    ...[
      { columns: ['auth'] },
      { field: '__proto__' },
      { columns: ['case', 'case'] },
      { source: 'https://example.com' },
      { label: '  ' },
      { source: 'table-' + '0'.repeat(20) },
    ].map((change) => [...current.items, { ...custom, ...change }]),
  ])
    assert.throws(() => validateLayout({ ...current, items }, current))
})
