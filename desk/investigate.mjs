import { proposed, route } from '../engine.mjs'

const amount = (cents) => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
export const terms = (rule) =>
  rule.shipOn === 'receipt'
    ? 'Return first'
    : (rule.limit == null ? 'No cap' : '$' + rule.limit + ' cap') + ' · ' + rule.returnDays + ' days'
const count = (n, thing) => n + ' ' + thing + (n === 1 ? '' : 's')
const clarify = (answer) => ({ intent: 'clarify', answer })
const reference = (text, orders) => {
  const ids = new Set(
    text
      .toUpperCase()
      .match(/[A-Z0-9][A-Z0-9_#:/.-]*/g)
      ?.map((id) => id.replace(/\.+$/, '')),
  )
  return orders.filter((o) => ids.has(o.ref.toUpperCase()))
}

export function interpret(request, state, previous, plan) {
  const q = request.trim().toLowerCase()
  const ticket = q.match(/\brma[- #]*(\d+)\b/i)
  const matches = reference(request, state.orders)
  if (
    matches.length > 1 ||
    (q.match(/\bso-\d+\b/g) || []).length > 1 ||
    (q.match(/\brma[- #]*\d+/g) || []).length > 1
  )
    return clarify('Which single order or case should I work on?')
  if (ticket) {
    const c = state.cases.find((c) => c.num === Number(ticket[1]))
    if (!c) return clarify('I could not find that case. Check the RMA number.')
    if (matches.length && matches[0].ref !== c.ref)
      return clarify('The case and order IDs do not match. Check both references.')
    const sent = request.match(
      /\b(?:shipped|dispatched|sent)\b.*?\b(UPS|USPS|DHL|FedEx)\b[\s,:#-]+(?:tracking[\s:#-]+)?([a-z0-9][a-z0-9_-]{2,59})\b/i,
    )
    const receipt = request.match(
      /\b(?:received|returned)\b.*?\b(?:receipt|scan|reference|inbound)[\s:#]+([a-z0-9][a-z0-9_-]{2,59})\b/i,
    )
    if (!/\?|never|don't|not |hasn't|if |will |cancel/i.test(q)) {
      if (sent && /\d/.test(sent[2]) && c.state === 'Ready to ship')
        return { intent: 'dispatch', ref: c.ref, num: c.num, carrier: sent[1], tracking: sent[2] }
      if (receipt && /\d/.test(receipt[1]) && !c.received && !c.cancelled)
        return { intent: 'receive', ref: c.ref, num: c.num, text: receipt[1] }
      if (/\breserve\b/.test(q) && c.state === 'Needs stock')
        return { intent: 'reserve', ref: c.ref, num: c.num }
    }
    return { intent: 'lookup', ref: c.ref, num: c.num }
  }
  if (
    /\b(premium|vip|loyalty|tier|history|repeat|exceptions? for|unless|only if|last \d+ days|refund|charge|discount)\b/.test(
      q,
    ) &&
    !matches.length
  )
    return clarify(
      'This rule needs conditions beyond a price cap and return window. Relay cannot verify customer tiers or prior purchase conditions. No policy was drafted.',
    )
  const prior = previous?.simulation?.rule
  const days = q.match(/(-?\d+(?:\.\d+)?)\s*[- ]?days?\b/)
  const caps = [
    ...q.matchAll(/(?:\$\s*|usd\s*|(?:up to|cap|limit)\s+(?:(?:of|at|to)\s+)?)(-?[\d,]+(?:\.\d+)?)/g),
  ]
  if (caps.length > 1 || (q.match(/\d+\s*[- ]?days?\b/g) || []).length > 1)
    return clarify('Use one price cap and one return window per scenario.')
  const noCap = /no (?:price )?(cap|limit)|uncapped|remove (?:the )?cap/.test(q)
  const policy =
    !matches.length &&
    !/\bso-\d+/.test(q) &&
    (caps.length ||
      noCap ||
      /\b(simulate|policy|cap|what if|return window)\b/.test(q) ||
      (days && prior) ||
      plan?.intent === 'policy')
  if (policy) {
    if (/return first|after (we |the )?(receive|receipt|return)|never ship|do not ship/.test(q))
      return clarify(
        'I can simulate shipping replacements before return. Specify a price cap and return window.',
      )
    const base = prior || state.rule
    const modelLimit = plan?.intent === 'policy' ? plan.cap : null
    const modelDays = plan?.intent === 'policy' ? plan.days : null
    const limit = noCap
      ? null
      : caps.length
        ? Number(caps[0][1].replaceAll(',', ''))
        : (modelLimit ?? base.limit)
    const returnDays = days ? Number(days[1]) : (modelDays ?? (base.returnDays || 14))
    if (!days && !caps.length && !noCap && modelLimit == null && modelDays == null)
      return clarify('What terms should I simulate? Try “30 days and a $250 cap”.')
    if (
      !Number.isInteger(returnDays) ||
      returnDays < 1 ||
      returnDays > 90 ||
      (limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 100000))
    )
      return clarify('Choose 1–90 days and a whole dollar cap from $1 to $100,000, or say “no cap”.')
    return { intent: 'policy', rule: proposed(returnDays, limit) }
  }
  if (!matches.length && !/\bso-\d+/.test(q)) {
    if (/overdue|late return|follow.up|reminder/.test(q)) return { intent: 'overdue' }
    if (/stock|shortage|replenish|inventory|blocked/.test(q)) return { intent: 'inventory' }
    if (/ship|dispatch|fulfill/.test(q)) return { intent: 'shipping' }
    if (/brief|attention|summary|summarize|priorit|today|backlog/.test(q)) return { intent: 'brief' }
    if (['overdue', 'inventory', 'shipping', 'brief'].includes(plan?.intent)) return { intent: plan.intent }
  }
  const order =
    matches[0] ||
    (previous?.ref && !/\bso-\d+/.test(q) && /\bit\b|\bthat order\b/.test(q)
      ? state.orders.find((o) => o.ref === previous.ref)
      : null)
  if (!order) {
    if (/\bso-\d+/.test(q))
      return clarify('That order is missing. Import it in Orders or check the order ID.')
    if (plan?.intent === 'clarify' && plan.question) return clarify(plan.question.slice(0, 240))
    return clarify(
      'Include an order ID and the problem, ask about stock or overdue returns, or try a policy simulation.',
    )
  }
  if (
    previous?.intent === 'clarify' &&
    /replac|damag|broke|crack/i.test(previous.request) &&
    q === order.ref.toLowerCase()
  ) {
    return {
      intent: 'replacement',
      ref: order.ref,
      reason: previous.request.replace(/\s+/g, ' ').slice(0, 480),
    }
  }
  const requested =
    /replac|broke|damag|crack|fault|stopped working|wrong item|another one|defect|doesn.t work/.test(q) ||
    plan?.intent === 'replacement'
  if (!requested || /do not|don.t|cancel|never|refund|\bstatus\b|already|where is|what if/.test(q))
    return { intent: 'lookup', ref: order.ref }
  return {
    intent: 'replacement',
    ref: order.ref,
    reason: (plan?.reason?.trim() || request).replace(/\s+/g, ' ').slice(0, 480),
  }
}

export function reviewQueues(state) {
  const free = new Map(state.products.map((p) => [p.sku, p.free]))
  const waiting = state.cases.filter((c) => c.state === 'Needs stock').sort((a, b) => a.created - b.created)
  const overdue = state.cases.filter((c) => c.state === 'Overdue').sort((a, b) => a.due - b.due)
  const shipping = state.cases.filter((c) => c.state === 'Ready to ship')
  return {
    inventory: waiting.map((c) => {
      const n = free.get(c.sku) || 0
      if (n) free.set(c.sku, n - 1)
      return {
        num: c.num,
        title: c.name + ' · ' + c.sku,
        detail: n ? 'Stock is available. Reserve a unit.' : 'No unit available for this case.',
        canReserve: !!n,
        draft: n
          ? null
          : 'Please replenish one ' +
            c.name +
            ' (' +
            c.sku +
            ') for RMA-' +
            c.num +
            ' and confirm the expected arrival date.',
      }
    }),
    overdue: overdue.map((c) => ({
      num: c.num,
      title: c.customer,
      detail:
        'Due ' +
        new Date(c.due).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
        ' · ' +
        c.name,
      draft:
        'Hi ' +
        c.customer +
        ', we’re following up on the original ' +
        c.name +
        ' for order ' +
        c.ref +
        '. Could you confirm whether you’ve sent it back and share the tracking reference? Thank you.',
    })),
    shipping: shipping.map((c) => ({
      num: c.num,
      title: c.customer,
      detail: 'Pick 1 × ' + c.name + ' · ' + c.sku + ' · ' + c.ref,
      draft:
        'RMA-' +
        c.num +
        ' / ' +
        c.ref +
        ' — Pick one ' +
        c.sku +
        ' for ' +
        c.customer +
        '. Confirm the carrier and tracking reference after dispatch.',
    })),
  }
}
export function simulate(db, state, rule) {
  const current = db.audit(state.rule),
    next = db.audit(rule)
  const delta = next.eligible - current.eligible,
    capacity = next.available - current.available
  const taken = new Set(state.cases.filter((c) => !c.cancelled).map((c) => c.ref))
  const higher = state.orders
    .filter((o) => !taken.has(o.ref) && rule.limit != null && o.cents > rule.limit * 100)
    .reduce((min, o) => Math.min(min, Math.ceil(o.cents / 100)), Infinity)
  const alternative =
    higher <= 100000 ? { limit: higher, ...db.audit(proposed(rule.returnDays, higher)) } : null
  const answer =
    delta === 0
      ? 'Eligibility stays at ' + next.eligible + ' of ' + next.orders + ' unused orders.'
      : Math.abs(delta) + ' ' + (delta > 0 ? 'more' : 'fewer') + ' orders qualify.'
  return {
    current,
    next,
    rule,
    baseline: state.rule,
    alternative,
    answer:
      answer +
      ' ' +
      (capacity === 0
        ? 'Capacity is unchanged.'
        : Math.abs(capacity) + ' ' + (capacity > 0 ? 'more' : 'fewer') + ' units could be reserved at once.'),
  }
}

export function inspectOrder(state, plan) {
  const o = state.orders.find((o) => o.ref === plan.ref)
  const c = state.cases.find((c) => (plan.num ? c.num === plan.num : c.ref === o.ref && !c.cancelled))
  const free = state.products.find((p) => p.sku === o.sku).free
  const instant = route({ replacement: true, value: o.cents / 100 }, state.rule).instant
  const title = o.ref + ' · ' + o.name + ' · ' + amount(o.cents)
  let action, answer
  if (plan.intent === 'dispatch') {
    action = { op: 'dispatch', num: c.num, carrier: plan.carrier, tracking: plan.tracking }
    answer = 'Record ' + plan.carrier + ' shipment ' + plan.tracking + ' and deduct one unit from stock.'
  } else if (plan.intent === 'receive') {
    action = { op: 'receive', num: c.num, text: plan.text }
    answer =
      'Record receipt ' +
      plan.text +
      (c.sent ? ' and close the case.' : '. The original stays out of stock pending inspection.')
  } else if (plan.intent === 'reserve' && free > 0) {
    action = { op: 'reserve', num: c.num }
    answer = 'Reserve one ' + o.name + ' for RMA-' + c.num + '.'
  } else if (c)
    answer =
      'RMA-' +
      c.num +
      ' · ' +
      c.state +
      '. ' +
      (c.state === 'Needs stock'
        ? free
          ? 'A unit can now be reserved.'
          : 'Replenish ' + o.sku + ' to proceed.'
        : 'See the case for the recorded steps.')
  else if (plan.intent === 'replacement') {
    action = { op: 'start', ref: o.ref, reason: plan.reason }
    answer = !instant
      ? 'Open a case and wait for the original before reserving stock.'
      : free
        ? 'Open a case and reserve one ' +
          o.name +
          '. The original is due ' +
          state.rule.returnDays +
          ' days after shipment.'
        : 'Open a case on hold until ' + o.sku + ' is back in stock.'
  } else
    answer =
      'No case on this order. ' + (instant ? 'Eligible for advance replacement.' : 'Original required first.')
  return {
    action,
    answer,
    caseNumber: c?.num,
    ref: o.ref,
    title,
    customer: o.customer,
    free,
    sku: o.sku,
    terms: c ? terms(JSON.parse(c.policy)) : terms(state.rule),
  }
}
export function queueSummary(queues) {
  return {
    inventory: count(queues.inventory.length, 'case') + ' waiting for stock',
    overdue: count(queues.overdue.length, 'overdue return'),
    shipping: count(queues.shipping.length, 'case') + ' ready to ship',
  }
}
