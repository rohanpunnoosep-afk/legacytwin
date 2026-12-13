import { randomUUID } from 'node:crypto'
import { consult } from '../droid.mjs'
import { check } from './store.mjs'
import { interpret, inspectOrder, reviewQueues, queueSummary, simulate, terms } from './investigate.mjs'

// Board owns work and conversation. SQLite stores the UI projection and the
// exact proposal alongside the ledger so approval and mutation commit together.
export function createOperations({ db, team, model = consult }) {
  const active = new Set()
  const started = new Set()
  let timer
  for (const r of db.requests()) {
    if (r.status === 'running') {
      r.status = 'failed'
      r.answer = 'The server restarted. Run this request again.'
      db.saveRequest(r)
    }
  }
  const save = (r) => db.saveRequest(r)
  function snapshot() {
    const state = db.state()
    const requests = db.requests()
    return { ...state, requests, queues: reviewQueues(state) }
  }
  async function start({ request, parent, ai = false, automatic = false }) {
    check(
      typeof request === 'string' && request.trim() && request.length <= 1600,
      'Enter a request of up to 1,600 characters.',
    )
    check(active.size < 5, 'Five requests are running. Wait for one to finish.')
    check(parent == null || typeof parent === 'string', 'Choose a valid request.')
    const previous = parent ? db.request(parent) : null
    check(!parent || previous, 'That conversation is no longer available.')
    const r = {
      id: randomUUID(),
      request: request.trim(),
      parent: previous?.id,
      at: Date.now(),
      status: 'running',
      steps: [],
      ai,
      automatic,
      revision: db.state().revision,
    }
    active.add(r.id)
    save(r)
    try {
      const post = { text: r.request, noSync: true, labels: { request: r.id } }
      const author = team.as(automatic ? 'monitor' : 'owner')
      if (previous?.thread) await author.reply(previous.thread, post)
      else await author.post('operations', post)
    } catch (err) {
      active.delete(r.id)
      r.status = 'failed'
      r.answer = 'Board could not start this request.'
      save(r)
      throw err
    }
    return r.id
  }
  async function dispatch(event) {
    if (event.type !== 'message.posted') return
    const m = event.message
    if (m?.schedule && m.channel === 'reminders') return monitor()
    const id = m?.labels?.request
    if (!id || !active.has(id) || started.has(id)) return
    started.add(id)
    const r = db.request(id)
    try {
      r.thread = m.re || m.id
      save(r)
      await investigate(r)
    } catch (err) {
      console.error('Relay investigation', err.code || err.name)
      r.status = 'failed'
      r.answer =
        db.state().revision !== r.revision
          ? 'Records changed while the team was working. Run it again.'
          : 'The investigation stopped. No ledger changes were made. Run it again.'
      save(r)
    } finally {
      started.delete(id)
      active.delete(id)
    }
  }
  async function investigate(r) {
    const state = db.state()
    r.revision = state.revision
    const previous = r.parent ? db.request(r.parent) : null
    const channel = 'work/' + r.id
    async function step(who, title, needs, work) {
      const { task } = await team.tasks.create(channel, {
        text: title,
        needs,
        noSync: true,
        labels: { department: who, request_id: r.id },
      })
      const agent = team.as(who)
      const held = await agent.tasks.claim(task.id, { lease: 180 })
      const row = { id: task.id, who, title, needs, state: 'claimed' }
      r.steps.push(row)
      save(r)
      try {
        const { text, facts } = await work()
        if (r.ai && !r.fallback && facts) {
          try {
            row.advice = await model(who, facts, (progress) => {
              row.progress = progress
              save(r)
            })
            row.droid = true
          } catch {
            r.fallback = true
          }
        }
        const result = text + (row.advice ? ' ' + row.advice : '')
        await agent.reply(task.id, result)
        await agent.reply(r.thread, result)
        await held.complete(result)
        Object.assign(row, { result: text, state: 'completed' })
        save(r)
        return task.id
      } catch (e) {
        row.state = 'canceled'
        await team.tasks.cancel(task.id, 'Investigation stopped').catch(() => {})
        throw e
      }
    }
    let plan
    const first = await step('operations', 'Understand the request', [], async () => {
      let parsed
      if (r.ai) {
        try {
          parsed = await model('operations', {
            request: r.request,
            priorScenario: previous?.simulation?.rule,
            priorOrder: previous?.ref,
          })
          r.steps[0].droid = true
        } catch {
          r.fallback = true
        }
      }
      plan = interpret(r.request, state, previous, parsed)
      r.intent = plan.intent
      return {
        text: {
          replacement: 'Check the order and prepare a replacement.',
          lookup: 'Look up the order and case.',
          brief: 'Review the open case queues.',
          inventory: 'Investigate stock constraints.',
          shipping: 'Prepare a pick list.',
          overdue: 'Prepare return reminders for review.',
          policy: 'Compare the proposed rule with the active policy.',
          clarify: plan.answer,
          dispatch: 'Verify a shipment record.',
          receive: 'Verify an inbound receipt.',
          reserve: 'Check a pending reservation.',
        }[plan.intent],
      }
    })
    // Re-read after a slow model call. Never mix two ledger revisions in a report.
    check(db.state().revision === r.revision, 'Records changed.')
    if (plan.intent === 'policy') {
      const report = simulate(db, state, plan.rule)
      r.simulation = report
      r.answer = report.answer
      const { next, current, alternative } = report
      const engineering = await step('engineering', 'Build a candidate rule', [first], () => ({
        text: 'Advance replacements · ' + terms(plan.rule) + '. Existing cases retain their terms.',
      }))
      const checks = await Promise.allSettled([
        step('inventory', 'Check available units', [engineering], () => ({
          text: next.available + ' units available for ' + next.eligible + ' eligible orders.',
          facts: {
            eligible: next.eligible,
            available: next.available,
            previouslyAvailable: current.available,
          },
        })),
        step('finance', 'Check the price threshold', [engineering], () => ({
          text: alternative
            ? 'The next price threshold is $' +
              alternative.limit +
              '. At that cap, ' +
              alternative.eligible +
              ' orders qualify.'
            : 'No higher price threshold in the remaining orders.',
          facts: {
            current: current.eligible,
            proposed: next.eligible,
            days: plan.rule.returnDays,
            nextThreshold: alternative?.limit,
          },
        })),
      ])
      const ids = checks.map((c) => {
        if (c.status === 'rejected') throw c.reason
        return c.value
      })
      await step('audit', 'Verify the simulation', ids, () => ({
        text:
          next.checks.filter((x) => x[1]).length +
          ' of ' +
          next.checks.length +
          ' checks passed. The simulation reserved no stock.',
      }))
    } else if (['brief', 'inventory', 'overdue', 'shipping'].includes(plan.intent)) {
      const queues = reviewQueues(state),
        summary = queueSummary(queues)
      const kinds = plan.intent === 'brief' ? ['inventory', 'overdue', 'shipping'] : [plan.intent]
      r.answer = kinds.map((k) => summary[k]).join(' · ') + '.'
      const results = await Promise.allSettled(
        kinds.map((k) =>
          step(
            k === 'overdue' ? 'finance' : k,
            'Check ' + (k === 'overdue' ? 'late returns' : k),
            [first],
            () => ({
              text:
                summary[k] +
                '. ' +
                (k === 'inventory'
                  ? queues[k].filter((x) => x.canReserve).length + ' can be reserved now.'
                  : k === 'overdue'
                    ? 'Reminders are drafts only.'
                    : 'Verify carrier handoff before recording shipment.'),
              facts: r.automatic
                ? null
                : {
                    queue: k,
                    count: queues[k].length,
                    reservable: queues[k].filter((x) => x.canReserve).length,
                  },
            }),
          ),
        ),
      )
      for (const result of results) if (result.status === 'rejected') throw result.reason
      if (plan.intent === 'brief' && state.rule.shipOn === 'request' && state.rule.limit != null) {
        await step('audit', 'Find the next meaningful price cap', [first], () => {
          check(db.state().revision === r.revision, 'Records changed.')
          const { current, alternative } = simulate(db, state, state.rule)
          if (!alternative) return { text: 'The current cap already covers every unused order.' }
          r.insight = {
            limit: alternative.limit,
            additional: alternative.eligible - current.eligible,
            available: alternative.available - current.available,
          }
          return {
            text:
              'A $' +
              alternative.limit +
              ' cap would cover ' +
              r.insight.additional +
              ' more orders. Stock could support ' +
              r.insight.available +
              ' more at once.',
          }
        })
      }
    } else if (plan.intent === 'clarify') {
      r.answer = plan.answer
    } else {
      const order = inspectOrder(state, plan)
      Object.assign(r, order)
      const support = await step('support', 'Match the order', [first], () => ({
        text: order.title + ' · ' + order.customer,
      }))
      const tasks = await Promise.allSettled([
        step('inventory', 'Check unreserved stock', [support], () => ({
          text: order.sku + ' · ' + order.free + ' available before this request.',
          facts: { available: order.free, action: order.action?.op || 'lookup' },
        })),
        step('finance', 'Check replacement terms', [support], () => ({
          text: order.terms,
          facts: {
            terms: order.terms,
            action: order.action?.op || 'lookup',
            priceCents: state.orders.find((o) => o.ref === order.ref).cents,
          },
        })),
      ])
      const ids = tasks.map((c) => {
        if (c.status === 'rejected') throw c.reason
        return c.value
      })
      const last = await step('shipping', 'Confirm the next step', ids, () => ({ text: order.answer }))
      if (order.action) {
        const { task } = await team.tasks.create(channel, {
          text: order.answer,
          needs: [last],
          noSync: true,
          labels: { department: 'owner' },
        })
        await team.tasks.block(task.id, 'Operator approval required.')
        r.approval = task.id
        r.steps.push({
          id: task.id,
          who: 'owner',
          title: 'Review the proposed change',
          state: 'blocked',
          needs: [last],
        })
      }
    }
    r.status = r.action ? 'review' : 'done'
    save(r)
  }
  async function decide(id, approve) {
    check(typeof id === 'string', 'Choose a request.')
    const r = db.decide(id, approve)
    const row = r.steps.find((s) => s.id === r.approval)
    try {
      const owner = team.as('owner')
      if (approve) {
        await team.tasks.unblock(row.id)
        const held = await owner.tasks.claim(row.id)
        await held.complete(r.answer)
        row.state = 'completed'
      } else {
        await team.tasks.cancel(row.id, 'Dismissed by operator')
        row.state = 'canceled'
      }
      await owner.reply(r.thread, r.answer)
      row.result = r.answer
    } catch {
      r.syncError = true
    }
    save(r)
    return r.caseNumber
  }
  let checking = false
  async function monitor() {
    if (checking || active.size || !db.get('workspace')) return
    checking = true
    try {
      const state = db.state()
      const due = state.cases.filter((c) => c.state === 'In transit').map((c) => c.due)
      const signature = state.revision + '-' + state.cases.filter((c) => c.state === 'Overdue').length
      if (state.cases.length && db.get('lastBrief') !== signature) {
        await start({ request: 'Today’s operations brief', automatic: true })
        db.markBrief(signature)
      }
      const next = due.length ? Math.min(...due) : null
      if (timer?.due !== next) {
        if (timer) await team.cancelSchedule(timer.id).catch(() => {})
        timer = null
        if (next && next > Date.now()) {
          const s = await team.schedule('reminders', {
            text: 'Recheck outstanding returns',
            at: new Date(next),
            noSync: true,
          })
          timer = { id: s.id, due: next }
        }
      }
    } finally {
      checking = false
    }
  }
  return { snapshot, start, dispatch, decide, monitor, active }
}
