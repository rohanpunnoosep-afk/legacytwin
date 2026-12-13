import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { base, proposed } from '../engine.mjs'
import { openStore, day, status } from './store.mjs'
import { createLab } from './tasks.mjs'

const pass = 'long example passphrase'
const csv =
  'order_id,sku,product,customer,unit_price,stock\nA1,k22,Keyboard,"Beau, Ltd",99.99,\nA2,K22,Keyboard,Cloud,$100,1\nA3,K22,Keyboard,Rain,100.01,1'
const write = (db, op, args = {}) => db.write({ op, revision: db.state().revision, ...args })
const start = (db, ref) => write(db, 'start', { ref, reason: 'Faulty key' })
const find = (db, num) => db.state().cases.find((c) => c.num === num)
function fixture(t, demo = false) {
  const dir = mkdtempSync(join(tmpdir(), 'relay-desk-')),
    file = join(dir, 'workspace.sqlite')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  let db = openStore(file, demo)
  const lab = createLab({
    memory: true,
    audit: (r) => db.audit(r),
    generator: async (_, rule) => ({
      rule,
      source: 'test fixture',
      instruction: 'Reserve an eligible replacement.',
    }),
  })
  t.after(async () => {
    db.close()
    await lab.close()
  })
  if (!demo) db.setup('Example Company', 'Terry', pass)
  return {
    db,
    lab,
    reopen() {
      db.close()
      db = openStore(file, demo)
      return db
    },
  }
}
async function build(db, lab, days = 10, limit = 100) {
  const pending = await lab.intake('Ship replacements before returns')
  db.saveDraft(pending)
  const review = await lab.change(pending.id, 'build', { days, limit })
  db.saveDraft(review)
  assert.equal(review.stage, 'review')
  assert.equal(review.tasks.find((t) => t.who === 'audit').claimed, true)
  assert.equal(review.report.rev, db.state().revision)
  return review
}
test('CSV and TSV preview, transactional import, duplicate checks, login and reopening', (t) => {
  const f = fixture(t),
    { db } = f
  assert.equal(db.login(pass), true)
  assert.equal(db.login('incorrect'), false)
  const preview = db.preview(csv)
  assert.equal(preview.list[0].customer, 'Beau, Ltd')
  assert.equal(preview.list[0].cents, 9999)
  assert.deepEqual(preview.products, [{ name: 'Keyboard', sku: 'K22', stock: 1 }])
  assert.equal(db.state().orders.length, 0)
  assert.equal(
    db.preview('order id\tsku\tproduct\tcustomer\tunit price\nR\tK22\tKeyboard\tA\t123.35').list[0]
      .cents,
    12335,
  )
  assert.throws(
    () => write(db, 'import', { rows: csv + '\nA4,K22,Keyboard,Cloud,1,7' }),
    /Conflicting opening stock/,
  )
  assert.equal(db.state().orders.length, 0)
  assert.equal(write(db, 'import', { rows: csv }), 3)
  assert.equal(write(db, 'import', { rows: csv }), 0)
  const old = db.state()
  assert.throws(
    () => write(db, 'import', { rows: csv.replace('A1', 'A0').replace('Rain', 'Snow') }),
    /conflicts/,
  )
  assert.deepEqual(db.state(), old)
  const restarted = f.reopen()
  assert.deepEqual(restarted.state(), old)
  assert.equal(restarted.login(pass), true)
  assert.throws(() => write(restarted, 'reset'), /sample/)
})
test('receipt before dispatch, stock shortfall, restock and duplicate shipment rejection', (t) => {
  const { db } = fixture(t)
  write(db, 'import', { rows: csv })
  const a = start(db, 'A1'),
    b = start(db, 'A2')
  assert.equal(find(db, a).state, 'Awaiting return')
  assert.throws(() => start(db, 'A1'), /already/)
  assert.throws(() => write(db, 'reserve', { num: a }), /required/)
  const shipment = { carrier: 'Local', tracking: 'ab-123' }
  assert.throws(() => write(db, 'dispatch', { num: a, ...shipment }), /eligible/)
  for (const num of [a, b]) write(db, 'receive', { num, text: 'receipt ' + num })
  assert.equal(find(db, a).state, 'Ready to ship')
  assert.equal(find(db, b).state, 'Needs stock')
  assert.throws(() => write(db, 'receive', { num: a, text: 'again' }), /already received/)
  assert.throws(() => write(db, 'adjust', { sku: 'K22', delta: -1, text: 'damaged' }), /reserved/)
  write(db, 'dispatch', { num: a, ...shipment })
  assert.equal(find(db, a).state, 'Closed')
  assert.equal(db.state().products[0].stock, 0)
  assert.throws(() => write(db, 'dispatch', { num: a, ...shipment }), /ended/)
  write(db, 'adjust', { sku: 'K22', delta: 1, text: 'restock' })
  write(db, 'reserve', { num: b })
  const prior = db.state()
  assert.throws(
    () => write(db, 'dispatch', { num: b, carrier: 'local', tracking: 'AB-123' }),
    /already recorded/,
  )
  assert.deepEqual(db.state(), prior)
  write(db, 'dispatch', { num: b, ...shipment, tracking: 'b-124' })
  assert.equal(db.state().products[0].stock, 0)
  assert.equal(find(db, b).state, 'Closed')
})
test('Board audit and approval use real orders, rollback survives restart and preserves existing case terms', async (t) => {
  const f = fixture(t),
    { db, lab } = f
  write(db, 'import', { rows: csv })
  const review = await build(db, lab)
  assert.equal(review.report.eligible, 2)
  assert.equal(review.report.available, 1)
  assert.equal(review.report.cents, 19999)
  assert.equal(review.report.passed, true)
  assert.equal(review.tasks.at(-1).state, 'blocked')
  db.activate(await lab.change(review.id, 'approve'))
  assert.equal(db.state().draft, null)
  assert.deepEqual(db.state().rule, proposed(10, 100))
  const a = start(db, 'A1'),
    b = start(db, 'A2'),
    c = start(db, 'A3')
  assert.equal(find(db, a).state, 'Ready to ship')
  assert.equal(find(db, b).state, 'Needs stock')
  assert.equal(find(db, c).state, 'Awaiting return')
  write(db, 'cancel', { num: a, text: 'withdrawn' })
  assert.equal(db.state().products[0].free, 1)
  write(db, 'reserve', { num: b })
  const restarted = f.reopen()
  const rollback = await lab.change(review.id, 'rollback')
  assert.match(rollback.tasks.at(-1).result, /previous policy/)
  restarted.restore()
  assert.deepEqual(restarted.state().rule, base)
  assert.equal(find(restarted, start(restarted, 'A1')).state, 'Awaiting return')
  write(restarted, 'dispatch', { num: b, carrier: 'Local', tracking: '123' })
  const sent = find(restarted, b)
  assert.equal(sent.state, 'In transit')
  assert.equal(sent.due, sent.sent + 10 * day)
  assert.equal(status(sent, sent.due + 1), 'Overdue')
  assert.throws(() => write(restarted, 'cancel', { num: b, text: 'too late' }), /dispatch/)
  write(restarted, 'receive', { num: b, text: 'inbound receipt' })
  assert.equal(find(restarted, b).state, 'Closed')
  assert.throws(() => restarted.restore(), /No active/)
})
test('sample rollback restores the seeded rule, reset invalidates stale writes even when row counts match', async (t) => {
  const f = fixture(t, true),
    { db, lab } = f
  const baseline = db.state()
  assert.equal(baseline.orders.length, 84)
  assert.equal(baseline.cases.length, 19)
  write(db, 'reset')
  assert.ok(db.state().revision > baseline.revision)
  assert.throws(
    () => write(db, 'note', { num: 1, text: 'old', revision: baseline.revision }),
    /Records changed/,
  )
  const draft = await build(db, lab, 30, null)
  db.activate(await lab.change(draft.id, 'approve'))
  assert.deepEqual(db.state().rule, proposed(30))
  const reopened = f.reopen()
  await lab.change(draft.id, 'rollback')
  reopened.restore()
  assert.deepEqual(reopened.state().rule, proposed(14, 200))
  assert.equal(reopened.state().active, null)
  assert.match(reopened.state().events[0].action, /14 days/)
})
test('failed audit blocks approval and an approved stale report cannot replace policy', async (t) => {
  const { db, lab } = fixture(t)
  const failed = await build(db, lab)
  assert.equal(failed.report.passed, false)
  await assert.rejects(lab.change(failed.id, 'approve'))
  await lab.change(failed.id, 'discard')
  db.saveDraft(null)
  write(db, 'import', { rows: csv })
  const reviewed = await build(db, lab)
  const accepted = await lab.change(reviewed.id, 'approve')
  write(db, 'adjust', { sku: 'K22', text: 'count', delta: 2 })
  assert.throws(() => db.activate(accepted), /Order book changed/)
  assert.deepEqual(db.state().rule, base)
  assert.equal(db.state().active, null)
})

test('API isolates the company workspace, checks the local origin and revokes a logged-out session', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'relay-ops-api-'))
  const previous = process.env.RELAY_HOME
  process.env.RELAY_HOME = dir
  const { handle } = await import('./backend.mjs')
  t.after(async () => {
    if (previous === undefined) delete process.env.RELAY_HOME
    else process.env.RELAY_HOME = previous
    for (const ctx of Object.values(globalThis[Symbol.for('relay.local')].scopes)) {
      await ctx.board.close()
      ctx.db.close()
    }
    rmSync(dir, { recursive: true, force: true })
  })
  const host = '127.0.0.1:4153'
  const send = async (op, fields = {}, cookie = '', origin = 'http://' + host) => {
    const req = new Request('http://' + host + '/api/ops', {
      method: 'POST',
      headers: { host, origin, 'x-relay': 'operations', cookie },
      body: JSON.stringify({ op, scope: 'company', ...fields }),
    })
    const r = await handle(req)
    return { status: r.status, body: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] }
  }
  assert.equal((await send('state', {}, '', 'https://example.org')).status, 403)
  assert.equal((await send('state')).body.setup, true)
  const created = await send('setup', { name: 'Local shop', operator: 'Example', pass })
  assert.ok(created.cookie)
  const data = created.body.state
  assert.equal(data.orders.length, 0)
  assert.equal(data.rule.shipOn, 'receipt')
  assert.equal((await send('import', { rows: csv, revision: data.revision })).body.locked, true)
  assert.equal(
    (await send('import', { rows: csv, revision: data.revision }, created.cookie)).body.result,
    3,
  )
  const sample = (await send('state', { scope: 'sample' }, created.cookie)).body.state
  assert.equal(sample.orders.length, 84)
  assert.equal(sample.cases.length, 19)
  assert.equal((await send('logout', {}, created.cookie)).body.locked, true)
  assert.equal((await send('state', {}, created.cookie)).body.locked, true)
  assert.equal((await send('login', { pass: 'incorrect' })).status, 422)
  assert.equal((await send('login', { pass })).body.state.orders.length, 3)
})
