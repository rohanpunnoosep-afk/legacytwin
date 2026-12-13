import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { createOperations } from './operations.mjs'
import { createLab } from './tasks.mjs'
import { openStore } from './store.mjs'
import { interpret } from './investigate.mjs'

function fixture(t, model) {
  const db = openStore(':memory:', true)
  const run = ({ event }) => ops.dispatch(event)
  const lab = createLab({
    memory: true,
    watch: { dispatch: { tail: 'operations', run }, deadlines: { tail: 'reminders', run } },
  })
  const ops = createOperations({ db, team: lab.team, model })
  async function settle() {
    for (let i = 0; i < 300 && ops.active.size; i++) await wait(10)
    assert.equal(ops.active.size, 0, 'Board watcher should settle')
  }
  async function ask(request, parent) {
    const id = await ops.start({ request, parent, ai: !!model })
    await settle()
    const r = db.request(id)
    assert.notEqual(r.status, 'failed')
    return r
  }
  t.after(async () => {
    await settle()
    // The local backend delivers trailing Board replies on its own event queue.
    await wait(60)
    await lab.close()
    db.close()
  })
  return { db, ops, team: lab.team, ask, settle }
}
test('the Board watcher prepares a proposal without writes and approval commits only once', async (t) => {
  const { db, team, ops, ask, settle } = fixture(t)
  const before = db.state()
  const r = await ask('My headset on order SO-4894 arrived broken. Can you replace it?')
  assert.equal(r.status, 'review')
  assert.deepEqual(db.state(), before)
  assert.equal((await team.thread(r.approval)).message.task.state, 'blocked')
  const shipping = r.steps.find((t) => t.who === 'shipping')
  assert.equal((await team.thread(shipping.id)).message.task.needs.length, 2)
  const n = await ops.decide(r.id, true)
  await assert.rejects(ops.decide(r.id, true), /already/)
  assert.equal((await team.thread(r.approval)).message.task.state, 'completed')
  assert.equal(db.state().cases[0].reserved, 1)
  const duplicate = await ask('Replace SO-4894')
  assert.equal(duplicate.action, undefined)
  assert.equal(duplicate.caseNumber, n)
  const dispatch = await ask('RMA-' + n + ' shipped UPS tracking TEST-8133', r.id)
  assert.equal(dispatch.thread, r.thread)
  assert.equal(db.state().cases[0].sent, null)
  await ops.decide(dispatch.id, true)
  assert.equal(db.state().cases[0].tracking, 'TEST-8133')
  await ops.monitor()
  await settle()
  const received = await ask('RMA-' + n + ' original received receipt IN-6201', dispatch.id)
  await ops.decide(received.id, true)
  assert.equal(db.state().cases[0].state, 'Closed')
  await ops.monitor()
  await settle()
})
test('stale approvals fail, dismissal makes no change and reset clears history', async (t) => {
  const { db, ops, ask } = fixture(t)
  const r = await ask('Replace SO-4892')
  assert.match(r.answer, /on hold/)
  db.write({ op: 'adjust', sku: 'MS-14', text: 'Receipt', delta: 1, revision: db.state().revision })
  await assert.rejects(ops.decide(r.id, true), /Records changed/)
  const before = db.state()
  await ops.decide(r.id, false)
  assert.deepEqual(db.state(), before)
  const reserve = await ask('Reserve a unit for RMA-16')
  await ops.decide(reserve.id, true)
  assert.equal(ops.snapshot().queues.inventory.length, 0)
  db.write({ op: 'reset', revision: db.state().revision })
  assert.equal(db.requests().length, 0)
})
test('a live policy comparison preserves context and has no side effects', async (t) => {
  const { db, ask } = fixture(t)
  const state = db.state()
  const report = await ask('Simulate a 30-day return window and a $250 cap.')
  assert.equal(report.simulation.next.eligible, 54)
  assert.equal(report.simulation.next.available, 41)
  assert.equal(report.simulation.alternative.limit, 449)
  const next = await ask('What if we raise it to $450?', report.id)
  assert.equal(next.simulation.rule.returnDays, 30)
  assert.equal(next.simulation.next.eligible, 65)
  assert.equal(next.simulation.next.available, 50)
  assert.deepEqual(db.state(), state)
})
test('a proactive review runs once per snapshot and prepares drafts without sending', async (t) => {
  const { db, ops, settle } = fixture(t)
  const state = db.state()
  await ops.monitor()
  await settle()
  await ops.monitor()
  const { queues, requests } = ops.snapshot()
  assert.equal(requests.length, 1)
  assert.equal(requests[0].automatic, true)
  assert.deepEqual(requests[0].insight, { limit: 449, additional: 11, available: 9 })
  assert.equal(queues.overdue.length, 5)
  assert.equal(queues.shipping.length, 2)
  assert.match(queues.inventory[0].draft, /MS-14/)
  assert.deepEqual(db.state(), state)
})
test('ambiguous, missing, negated and unverifiable instructions cannot change the ledger', async (t) => {
  const { db, ask } = fixture(t)
  const state = db.state()
  for (const q of [
    'replace SO-4894 and SO-4893',
    'replace SO-0000',
    'never replace SO-4894',
    'RMA-19 not shipped UPS TRACK123',
    'RMA-19 shipped UPS tracking pending',
    'RMA-19 shipped UPS TRACK123 SO-4894',
    'simulate a $0 cap',
    'simulate 5.5 days',
    'RMA-19 received receipt pending',
  ]) {
    const plan = interpret(q, state)
    assert.ok(['lookup', 'clarify'].includes(plan.intent), q)
  }
  const missing = await ask('My purchase arrived broken, please replace it')
  const r = await ask('SO-4893', missing.id)
  assert.equal(r.action.ref, 'SO-4893')
  assert.match(r.answer, /wait for the original/)
  assert.deepEqual(db.state(), state)
})
test('Droid cannot override the referenced order, approval or policy checks', async (t) => {
  const inputs = []
  const { ask, db } = fixture(t, async (who, data) => {
    inputs.push([who, data])
    if (who === 'operations') return { intent: 'replacement', order: 'SO-4894', reason: 'Screen cracked' }
    return 'Review the receipt requirement.'
  })
  const r = await ask('SO-4893 arrived cracked')
  assert.equal(r.action.ref, 'SO-4893')
  assert.ok(r.steps.filter((s) => s.droid).length >= 3)
  assert.equal(inputs.length, 3)
  assert.ok(!JSON.stringify(inputs.slice(1)).includes('SO-'))
  assert.equal(db.state().cases.length, 19)
})
test('a service failure is visible and leaves local checks available', async (t) => {
  const { ask } = fixture(t, async () => {
    throw Error('offline')
  })
  const r = await ask('Replace SO-4894')
  assert.equal(r.fallback, true)
  assert.equal(r.status, 'review')
  assert.ok(r.steps.every((x) => !x.droid))
})
