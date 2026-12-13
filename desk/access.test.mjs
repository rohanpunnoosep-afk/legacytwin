import test from 'node:test'
import assert from 'node:assert/strict'
import { openStore } from './store.mjs'
import { gateway, issue, revoke, contextFor } from './access.mjs'
import { answerTwin, designTwin } from './twin-agent.mjs'
import { createLab } from './tasks.mjs'

function fixture(t) {
  const db = openStore(':memory:', true)
  const ctx = { db, ops: { snapshot: db.state } }
  const owner = crypto.randomUUID()
  t.after(() => {
    revoke('sample', owner)
    db.close()
  })
  const create = (stage) => issue(ctx, 'sample', owner, Date.now() + 10000, stage).key
  async function send(key, body, mcp = false, extra = {}) {
    const headers = {
      host: '127.0.0.1:4153',
      authorization: 'Bearer ' + key,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...extra,
    }
    const req = new Request('http://127.0.0.1:4153/api/' + (mcp ? 'mcp' : 'twin'), {
      headers,
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
    })
    const result = await gateway(req, mcp ? 'mcp' : 'api')
    return { code: result.status, ...(await result.json()) }
  }
  return { ctx, db, owner, create, send }
}
const order = {
  order_id: 'SO-EXP-420',
  sku: 'EXP-42',
  customer: 'Example',
  product: 'Desk',
  stock: 6,
  unit_price: 42,
}
const tables = [
  {
    name: 'Orders',
    headers: ['Order ID', 'SKU', 'Customer', 'Status'],
    rows: [
      ['ORD-100', 'EX-1', 'Private company', 'Open'],
      ['ORD-101', 'EX-2', 'Example', 'Shipped'],
    ],
  },
  {
    name: 'Inventory',
    headers: ['SKU', 'Product', 'On hand'],
    rows: [
      ['EX-1', 'Desk', 0],
      ['EX-2', 'Lamp', 8],
    ],
  },
]

test('agent keys enforce scope, host, expiry, rotation, revocation and least privilege', async (t) => {
  const { ctx, owner, create, send } = fixture(t)
  const key = create(false)
  assert.equal((await send('missing')).code, 401)
  assert.equal((await send(key, null, false, { origin: 'https://example.com' })).code, 403)
  assert.equal((await send(key, null, false, { host: 'remote.example' })).code, 403)
  assert.equal((await send(key)).tools.length, 4)
  assert.equal((await send(key, { tool: 'stage_orders', arguments: { rows: [order] } })).code, 422)
  assert.equal(
    (await send(key, { tool: 'read_records', arguments: { source: 'orders', columns: ['auth'] } })).code,
    422,
  )
  const next = create(true)
  assert.equal((await send(key)).code, 401)
  assert.equal((await send(next)).tools.length, 7)
  revoke('sample', owner)
  assert.equal((await send(next)).code, 401)
  assert.equal((await send(issue(ctx, 'sample', owner, Date.now() - 1).key)).code, 401)
})
test('MCP and JSON read the same records and never expose a direct write or approval', async (t) => {
  const { create, send } = fixture(t)
  const key = create(true)
  const rpc = (method, params) => send(key, { jsonrpc: '2.0', id: 11, method, params }, true)
  const names = (await rpc('tools/list', {})).result.tools.map((v) => v.name)
  assert.deepEqual(
    names,
    (await send(key)).tools.map((v) => v.name),
  )
  assert.equal(names.includes('approve'), false)
  const args = { source: 'orders', columns: ['sku'], limit: 3, offset: 3 }
  const data = (await rpc('tools/call', { name: 'read_records', arguments: args })).result
    .structuredContent
  const rest = await send(key, { tool: 'read_records', arguments: args })
  assert.deepEqual(rest.rows, data.rows)
  assert.equal(data.next, 6)
  assert.deepEqual(Object.keys(data.rows[0]), ['sku'])
  assert.equal((await send(key, { tool: 'read_records', arguments: { ...args, limit: 201 } })).code, 422)
})
test('order intake requires approval for the exact server-side batch and rejects stale imports', async (t) => {
  const { db, create, send } = fixture(t)
  const key = create(true)
  const submit = () => send(key, { tool: 'stage_orders', arguments: { rows: [order] } })
  const before = db.state()
  const a = await submit()
  assert.equal(a.status, 'pending')
  assert.equal((await submit()).code, 422)
  assert.deepEqual(db.state(), before)
  assert.throws(() => db.reviewInput('wrong', true))
  db.write({ op: 'import', revision: before.revision, rows: [{ ...order, order_id: 'OTHER' }] })
  assert.throws(() => db.reviewInput(a.id, true), /changed/)
  db.reviewInput(a.id, false)
  const b = await submit()
  db.reviewInput(b.id, true)
  assert.throws(() => db.reviewInput(b.id, true))
  assert.equal(db.state().orders.length, before.orders.length + 2)
})
test('agent ERP intake generates a linked twin and schema-only Droid plans without importing orders', async (t) => {
  const { db, ctx, create, send } = fixture(t)
  const key = create(true)
  const before = db.state()
  const submit = (tables) => send(key, { tool: 'stage_twin', arguments: { tables } })
  assert.equal((await submit([{ ...tables[0], headers: ['ignored'] }])).code, 422)
  const input = await submit(tables)
  assert.equal(input.count, 4)
  assert.equal(db.get('erpTwin'), null)
  const draft = db.get('intake')
  const signal = new AbortController().signal
  const design = await designTwin(
    { ...draft.data, origin: 'Agent intake' },
    false,
    true,
    signal,
    async (_, data) => {
      assert.doesNotMatch(JSON.stringify(data), /ORD-100|Private company|EX-1/)
      return { priority: [1, 0], focus: 0, field: 'status' }
    },
  )
  assert.equal(design.factory, true)
  db.reviewInput(input.id, true, design)
  assert.equal((await send(key)).code, 401)
  assert.deepEqual(db.state(), before)
  const active = create(false)
  const { sources } = contextFor(ctx)
  assert.equal(sources[0].label, 'ERP · Inventory')
  const links = await send(active, {
    tool: 'linked_records',
    arguments: { field: 'sku', value: 'EX-1' },
  })
  assert.equal(links.matches.length, 3)
  const teamLab = createLab({ memory: true })
  t.after(() => teamLab.close())
  const answer = await answerTwin({
    team: teamLab.team,
    sources,
    signal,
    question: 'Show orders with zero stock',
    ai: true,
    model: async (_, data) => {
      assert.doesNotMatch(JSON.stringify(data), /Private company|ORD-100/)
      return { index: 2, field: '', value: '', search: '', groupBy: '' }
    },
  })
  assert.equal(answer.factory, true)
  assert.equal(answer.rows.length, 1)
  assert.equal(answer.rows[0].order_id, 'ORD-100')
  const fallback = await answerTwin({
    team: teamLab.team,
    sources,
    signal,
    question: 'Orders by status',
    ai: true,
    model: async () => ({ index: 99 }),
  })
  assert.equal(fallback.factory, false)
  assert.equal(fallback.count, 2)
  assert.deepEqual(fallback.columns, ['status', 'count'])
})

test('demo grants cannot access the ledger or stage inputs, and expire on disconnect', async (t) => {
  const { ctx, create, send } = fixture(t)
  ctx.erp = { preview: () => ({ snapshot: { id: 'demo', tables: [] } }) }
  const key = create(true)
  assert.deepEqual(
    (await send(key)).tools.map((t) => t.name),
    ['describe_twin', 'read_records', 'linked_records'],
  )
  assert.equal((await send(key, { tool: 'read_records', arguments: { source: 'cases' } })).code, 422)
  assert.equal(
    (await send(key, { tool: 'request_work', arguments: { request: 'Review backlog' } })).code,
    422,
  )
  ctx.erp = undefined
  assert.equal((await send(key)).code, 401)
})
test('routing can open intake and work reviews but cannot execute generated actions', async (t) => {
  const teamLab = createLab({ memory: true })
  t.after(() => teamLab.close())
  const run = (route) =>
    answerTwin({
      team: teamLab.team,
      sources: [],
      question: 'Please help',
      ai: true,
      signal: new AbortController().signal,
      model: async () => ({ route, index: -1 }),
    })
  assert.equal((await run('intake')).route, 'intake')
  assert.equal((await run('operations')).route, 'operations')
  await assert.rejects(run('approve'), /match/)
})
