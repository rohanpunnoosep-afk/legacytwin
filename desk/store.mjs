import { DatabaseSync } from 'node:sqlite'
import { parse } from 'csv-parse/sync'
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { catalog, base, proposed, validate, route } from '../engine.mjs'
export function check(ok, msg) {
  if (!ok) throw new UserError(msg)
}
export class UserError extends Error {}
export const day = 86400000
const stamp = () => Date.now()
const clean = (s, label, min = 1, max = 120) => {
  check(
    typeof s === 'string' &&
      s.trim().length >= min &&
      s.trim().length <= max &&
      !/[\x00-\x08\x0e-\x1f]/.test(s),
    `${label} must have ${min}–${max} characters.`,
  )
  return s.trim()
}
function whole(x, label, min = 0, max = 100000) {
  check(
    (typeof x === 'number' || typeof x === 'string') &&
      /^-?\d+$/.test(String(x)) &&
      +x >= min &&
      +x <= max,
    `${label} must be a whole number from ${min} to ${max}.`,
  )
  return +x
}
const id = (s, label) => {
  const v = clean(s, label, 1, 60)
  check(/^[A-Za-z0-9#][A-Za-z0-9#_.:/ -]*$/.test(v), label + ' contains unsupported characters.')
  return v
}
const hash = (pass, salt) => scryptSync(pass, salt, 64).toString('hex')
export function status(c, now = stamp()) {
  if (c.cancelled) return 'Cancelled'
  if (c.sent && c.received) return 'Closed'
  if (c.sent) return c.due <= now ? 'Overdue' : 'In transit'
  if (!c.received && !c.instant) return 'Awaiting return'
  return c.reserved ? 'Ready to ship' : 'Needs stock'
}
export function openStore(file = ':memory:', demo = false) {
  const initialRule = demo ? proposed(14, 200) : base
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=4500; PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY, data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS products(sku TEXT PRIMARY KEY,name TEXT NOT NULL,stock INTEGER CHECK(stock>=0));
 CREATE TABLE IF NOT EXISTS orders(ref TEXT PRIMARY KEY,sku TEXT REFERENCES products(sku),customer TEXT NOT NULL,cents INTEGER NOT NULL,added INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS cases(num INTEGER PRIMARY KEY AUTOINCREMENT,ref TEXT REFERENCES orders(ref),reason TEXT,created INTEGER,instant INTEGER,days INTEGER,reserved INTEGER DEFAULT 0,sent INTEGER,tracking TEXT,carrier TEXT,due INTEGER,received INTEGER,cancelled INTEGER,owner TEXT,policy TEXT);
 CREATE UNIQUE INDEX IF NOT EXISTS one_case ON cases(ref) WHERE cancelled IS NULL;
 CREATE UNIQUE INDEX IF NOT EXISTS one_tracking ON cases(carrier,tracking) WHERE sent IS NOT NULL;
 CREATE TABLE IF NOT EXISTS journal(seq INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER,actor TEXT,subject TEXT,action TEXT,detail TEXT);`)
  const all = (q, ...a) => db.prepare(q).all(...a)
  const one = (q, ...a) => db.prepare(q).get(...a)
  const run = (q, ...a) => db.prepare(q).run(...a)
  const get = (k) => JSON.parse(one('SELECT v FROM kv WHERE k=?', k)?.v ?? 'null')
  const set = (k, v) => run('INSERT OR REPLACE INTO kv VALUES(?,?)', k, JSON.stringify(v))
  function event(subject, action, detail = '', at = stamp()) {
    run(
      'INSERT INTO journal(at,actor,subject,action,detail) VALUES(?,?,?,?,?)',
      at,
      get('operator') || 'System',
      subject,
      action,
      detail,
    )
  }
  function tx(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const v = fn()
      db.exec('COMMIT')
      return v
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  const rev = () => one('SELECT coalesce(max(seq),0) n FROM journal').n
  const stock = (sku) =>
    one(
      'SELECT stock-(SELECT count(*) FROM cases c JOIN orders o ON c.ref=o.ref WHERE c.reserved=1 AND o.sku=?) AS free FROM products WHERE sku=?',
      sku,
      sku,
    )?.free
  const cases = () =>
    all(
      'SELECT c.*,o.sku,o.customer,o.cents,p.name FROM cases c JOIN orders o ON o.ref=c.ref JOIN products p ON p.sku=o.sku ORDER BY c.num DESC',
    ).map((c) => ({ ...c, state: status(c) }))
  function configure(name, operator, pass) {
    check(!get('workspace'), 'Workspace already exists.')
    set('workspace', clean(name, 'Company', 1, 56))
    set('operator', clean(operator, 'Operator', 1, 48))
    set('rule', initialRule)
    if (!demo) {
      check(
        typeof pass === 'string' && pass.length >= 12 && pass.length <= 200,
        'Use a passphrase of 12–200 characters.',
      )
      const salt = randomBytes(18).toString('hex')
      set('auth', { salt, hash: hash(pass, salt) })
    }
    event('Workspace', 'Workspace created', name)
  }
  function login(pass) {
    const a = get('auth')
    return (
      !!a &&
      typeof pass === 'string' &&
      pass.length < 201 &&
      timingSafeEqual(Buffer.from(hash(pass, a.salt)), Buffer.from(a.hash))
    )
  }
  function normalize(input) {
    let rows = input
    if (typeof input === 'string') {
      const sep = input.split(/\r?\n/)[0].includes('\t') ? '\t' : ','
      try {
        rows = parse(input, {
          columns: (cols) => cols.map((c) => c.trim().toLowerCase().replaceAll(' ', '_')),
          bom: true,
          skip_empty_lines: true,
          trim: true,
          delimiter: sep,
        })
      } catch {
        throw new UserError('Could not parse rows. Check quotes, delimiters and column counts.')
      }
    }
    check(
      Array.isArray(rows) && rows.length > 0 && rows.length <= 3000,
      'Provide 1–3,000 rows including an order reference, SKU, product, customer and unit price.',
    )
    const seen = new Map(),
      products = new Map(),
      list = []
    let skipped = 0
    for (const [i, o] of rows.entries()) {
      const label = 'Row ' + (i + 2) + ' · '
      check(o && typeof o === 'object', label + 'Missing row')
      const ref = id(o.order_id ?? o.ref, label + 'Order ID'),
        sku = id(o.sku, label + 'SKU').toUpperCase(),
        customer = clean(o.customer, label + 'Customer'),
        name = clean(o.product ?? o.name, label + 'Product')
      const price = String(o.unit_price ?? o.price ?? '').replace(/^\$/, '')
      check(/^\d{1,7}(\.\d{1,2})?$/.test(price), label + 'Use a USD price like 149.95.')
      const cents = Math.round(Number(price) * 100)
      const qty = o.stock == null || o.stock === '' ? null : whole(o.stock, label + 'Opening stock')
      const saved = one('SELECT * FROM products WHERE sku=?', sku),
        prev = products.get(sku) || saved
      check(!prev || prev.name === name, label + 'SKU ' + sku + ' already belongs to another product.')
      if (!saved) {
        check(
          prev?.stock == null || qty === null || prev.stock === qty,
          label + 'Conflicting opening stock for ' + sku,
        )
        if (!prev || prev.stock === null) products.set(sku, { sku, name, stock: qty })
      }
      const old = seen.get(ref) || one('SELECT * FROM orders WHERE ref=?', ref)
      const record = { ref, sku, customer, name, cents }
      if (old) {
        check(
          old.sku === sku && old.customer === customer && old.cents === cents,
          label + 'Order ID ' + ref + ' conflicts with an existing line. Use unique line IDs.',
        )
        skipped++
        continue
      }
      list.push(record)
      seen.set(ref, record)
    }
    return {
      list,
      skipped,
      products: [...products.values()].map((p) => ({ ...p, stock: p.stock ?? 0 })),
    }
  }
  function ingest(rows) {
    const result = normalize(rows)
    for (const p of result.products) run('INSERT INTO products VALUES(?,?,?)', p.sku, p.name, p.stock)
    const now = stamp()
    for (const o of result.list)
      run('INSERT INTO orders VALUES(?,?,?,?,?)', o.ref, o.sku, o.customer, o.cents, now)
    if (result.list.length)
      event(
        'Orders',
        'Imported ' + result.list.length + ' order lines',
        result.products.length + ' new SKUs · ' + result.skipped + ' duplicates skipped',
      )
    return result
  }
  function start(data, at = stamp(), rule = get('rule')) {
    const o = one('SELECT * FROM orders WHERE ref=?', data.ref)
    check(o, 'Order not found.')
    check(
      !one('SELECT num FROM cases WHERE ref=? AND cancelled IS NULL', o.ref),
      'This order already has a case.',
    )
    const instant = route({ replacement: true, value: o.cents / 100 }, rule).instant
    const reserve = instant && stock(o.sku) > 0
    const reason = clean(data.reason, 'Reason', 1, 480)
    const num = Number(
      run(
        'INSERT INTO cases(ref,reason,created,instant,days,reserved,owner,policy) VALUES(?,?,?,?,?,?,?,?)',
        o.ref,
        reason,
        at,
        +instant,
        rule.returnDays,
        +reserve,
        get('operator'),
        JSON.stringify(rule),
      ).lastInsertRowid,
    )
    event('RMA-' + num, 'Case opened', o.ref + ' · ' + reason, at)
    if (reserve) event('RMA-' + num, 'Reserved 1 unit', o.sku, at)
    return num
  }
  function update(n, d, at = stamp()) {
    const c = one('SELECT c.*,o.sku FROM cases c JOIN orders o ON c.ref=o.ref WHERE num=?', n)
    check(c, 'Unknown case.')
    const subject = 'RMA-' + n
    if (d.op === 'note') {
      event(subject, 'Note added', clean(d.text, 'Note', 1, 680), at)
      return
    }
    check(!c.cancelled && !(c.received && c.sent), 'This case has ended.')
    if (d.op === 'cancel') {
      check(!c.sent && !c.received, 'Cannot cancel after receipt or dispatch.')
      run('UPDATE cases SET cancelled=?,reserved=0 WHERE num=?', at, n)
      event(subject, 'Case cancelled', clean(d.text, 'Cancellation reason', 1, 480), at)
    } else if (d.op === 'receive') {
      check(!c.received, 'Original already received.')
      const reserve = !c.sent && (c.reserved || stock(c.sku) > 0)
      run('UPDATE cases SET received=?,reserved=? WHERE num=?', at, +reserve, n)
      event(
        subject,
        'Original received',
        clean(d.text, 'Receipt reference', 1, 160) +
          ' · ' +
          (c.sent ? 'Case closed' : reserve ? 'Unit reserved' : 'Waiting for stock'),
        at,
      )
    } else if (d.op === 'reserve') {
      check(
        !c.sent && !c.reserved && (c.instant || c.received) && stock(c.sku) > 0,
        'No available unit or original still required.',
      )
      run('UPDATE cases SET reserved=1 WHERE num=?', n)
      event(subject, 'Reserved 1 unit', c.sku, at)
    } else if (d.op === 'dispatch') {
      check(
        c.reserved && !c.sent && (c.received || c.instant),
        'Shipment must be reserved and eligible.',
      )
      const carrier = clean(d.carrier, 'Carrier', 1, 60),
        tracking = id(d.tracking, 'Tracking reference')
      check(
        !one(
          'SELECT 1 FROM cases WHERE carrier=? COLLATE NOCASE AND tracking=? COLLATE NOCASE',
          carrier,
          tracking,
        ),
        'This shipment is already recorded.',
      )
      run(
        'UPDATE cases SET sent=?,tracking=?,carrier=?,reserved=0,due=? WHERE num=?',
        at,
        tracking,
        carrier,
        c.received ? null : at + c.days * day,
        n,
      )
      run('UPDATE products SET stock=stock-1 WHERE sku=?', c.sku)
      event(subject, 'Shipment recorded', carrier + ' · ' + tracking + ' · ' + c.sku, at)
    } else throw new UserError('Unknown case action.')
  }
  function adjust(d) {
    const delta = whole(d.delta, 'Adjustment', -100000, 100000),
      reason = clean(d.text, 'Reason', 1, 240)
    check(
      delta && stock(d.sku) + delta >= 0,
      'Enter a nonzero adjustment and leave reserved stock intact.',
    )
    run('UPDATE products SET stock=stock+? WHERE sku=?', delta, d.sku)
    event(d.sku, 'Inventory ' + (delta > 0 ? '+' : '') + delta, reason)
  }
  function audit(rule) {
    const sales = all(
      'SELECT * FROM orders WHERE ref NOT IN (SELECT ref FROM cases WHERE cancelled IS NULL)',
    )
    const eligible = sales.filter(
      (o) => route({ replacement: true, value: o.cents / 100 }, rule).instant,
    )
    const checks = [
      ['Dispatch on request', rule.shipOn === 'request'],
      ['Manual review only', rule.overdue === 'review'],
      [
        'Deadline is 1–90 days',
        Number.isInteger(rule.returnDays) && rule.returnDays >= 1 && rule.returnDays <= 90,
      ],
      ['Price cap respected', eligible.every((o) => rule.limit == null || o.cents <= rule.limit * 100)],
      ['At least one eligible order', eligible.length > 0],
    ]
    const counts = new Map()
    for (const o of eligible) counts.set(o.sku, (counts.get(o.sku) || 0) + 1)
    const available = [...counts].reduce((t, [sku, n]) => t + Math.min(n, stock(sku)), 0)
    return {
      summary: `${eligible.length} of ${sales.length} unused order lines qualify. ${available} could be reserved together with current stock.`,
      eligible: eligible.length,
      available,
      orders: sales.length,
      cents: eligible.reduce((t, o) => t + o.cents, 0),
      checks,
      passed: checks.every((a) => a[1]),
      rev: rev(),
    }
  }
  function state() {
    return {
      company: get('workspace'),
      operator: get('operator'),
      revision: rev(),
      rule: get('rule'),
      draft: get('draft'),
      active: get('active'),
      cases: cases(),
      orders: all(
        'SELECT o.*,p.name FROM orders o JOIN products p ON p.sku=o.sku ORDER BY added DESC,o.rowid DESC',
      ),
      products: all(
        'SELECT p.*,stock-(SELECT count(*) FROM cases c JOIN orders o ON o.ref=c.ref WHERE o.sku=p.sku AND c.reserved=1) AS free FROM products p ORDER BY name',
      ),
      events: all('SELECT * FROM journal ORDER BY at DESC,seq DESC'),
    }
  }
  function seed() {
    configure('Northstar Parts', 'Operations', null)
    const rows = Array.from({ length: 84 }, (_, i) => {
      const k = i % 6,
        p = catalog[k]
      return {
        ref: 'SO-' + (4811 + i),
        sku: ['DK-04', 'HB-20', 'KB-22', 'MS-14', 'DS-09', 'HS-18'][k],
        name: p.name,
        customer: [
          'Juniper Works',
          'Marlow Studio',
          'Summit Co.',
          'Otter Labs',
          'Field Supply',
          'Walden Design',
          'Brighton Co.',
          'Orbit Studio',
          'Camp Office',
          'North Coast',
          'Aster Labs',
        ][i % 11],
        price: p.price,
        stock: k === 3 ? 2 : p.stock,
      }
    })
    ingest(rows)
    const now = stamp()
    for (let i = 0; i < 19; i++) {
      const at = now - (24 - i) * day,
        n = start(
          {
            ref: rows[i].ref,
            reason: [
              'Intermittent power',
              'Damaged in transit',
              'Wrong finish',
              'Stopped responding',
              'Screen flicker',
              'Audio cuts out',
            ][i % 6],
          },
          at,
          i % 6 === 2 ? base : get('rule'),
        )
      const c = one('SELECT * FROM cases WHERE num=?', n)
      if (c.reserved && [0, 1, 3, 5, 6, 7, 9, 11, 12, 13].includes(i)) {
        update(n, { op: 'dispatch', carrier: 'UPS', tracking: 'TEST-' + (1004 + i) }, at + day)
        if ([1, 9].includes(i)) update(n, { op: 'receive', text: 'Inbound ' + n }, at + day * 4)
      }
    }
  }
  if (demo && !get('workspace')) tx(seed)
  function execute(d) {
    check(d.revision === rev(), 'Records changed in another tab. Refresh and retry.')
    if (d.op === 'import') return ingest(d.rows).list.length
    if (d.op === 'start') return start(d)
    if (d.op === 'adjust') return adjust(d)
    if (d.op === 'reset') {
      check(demo, 'Only the sample workspace can be reset.')
      // Preserve the journal sequence so stale tabs cannot alter a newly seeded case.
      db.exec(
        "DELETE FROM requests;DELETE FROM cases;DELETE FROM orders;DELETE FROM products;DELETE FROM kv;DELETE FROM journal;DELETE FROM sqlite_sequence WHERE name='cases';",
      )
      return seed()
    }
    return update(whole(d.num, 'Case', 1, 100000000), d)
  }
  const request = (id) => JSON.parse(one('SELECT data FROM requests WHERE id=?', id)?.data ?? 'null')
  const saveRequest = (r) =>
    run(
      'INSERT INTO requests VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data',
      r.id,
      JSON.stringify(r),
    )
  function decide(id, approve) {
    return tx(() => {
      const r = request(id)
      check(r?.status === 'review', 'This decision has already been resolved.')
      if (approve) {
        check(r.revision === rev(), 'Records changed. Run the request again before approving.')
        const a = r.action
        check(['start', 'reserve', 'dispatch', 'receive'].includes(a.op), 'Unknown proposal.')
        const result = execute({ ...a, revision: r.revision })
        r.caseNumber = a.num ?? result
        r.status = 'approved'
        r.answer = 'RMA-' + r.caseNumber + ' · ' + cases().find((c) => c.num === r.caseNumber).state
      } else {
        r.status = 'dismissed'
        r.answer = 'Dismissed without changing the ledger.'
      }
      saveRequest(r)
      return r
    })
  }
  return {
    state,
    get,
    login,
    setup: (...args) => tx(() => configure(...args)),
    write: (d) => tx(() => execute(d)),
    request,
    saveRequest,
    decide,
    markBrief: (signature) => set('lastBrief', signature),
    requests: () =>
      all(
        "SELECT data FROM requests WHERE json_extract(data,'$.status') IN ('review','running') OR rowid IN (SELECT rowid FROM requests ORDER BY rowid DESC LIMIT 20) ORDER BY rowid DESC",
      ).map((row) => JSON.parse(row.data)),
    preview: normalize,
    saveSidebar: (version, items) =>
      tx(() => {
        check((get('sidebar')?.version ?? 0) === version, 'Sidebar changed. Refresh and try again.')
        set('sidebar', { version: version + 1, items })
      }),
    stageInput: (draft) =>
      tx(() => {
        check(!get('intake'), 'Review or dismiss the existing intake first.')
        set('intake', draft)
      }),
    reviewInput: (id, approve, design) =>
      tx(() => {
        const draft = get('intake')
        check(draft && draft.id === id, 'Intake changed. Refresh first.')
        if (approve) {
          if (draft.kind === 'orders')
            execute({ op: 'import', revision: draft.revision, rows: draft.rows })
          else {
            check(
              (get('erpTwin')?.id ?? '') === draft.snapshot,
              'Snapshot changed. Dismiss and submit again.',
            )
            set('erpTwin', {
              ...draft.data,
              design,
              id,
              at: stamp(),
              origin: 'Agent intake',
              ai: !!design?.factory,
              pages: 0,
              steps: [],
            })
          }
        }
        set('intake', null)
      }),
    saveTwin: (snapshot) => tx(() => set('erpTwin', snapshot)),
    audit,
    saveDraft: (r) => tx(() => set('draft', r)),
    activate(r) {
      tx(() => {
        check(!get('active'), 'A policy is already active.')
        validate(r.artifact.rule, r.expected)
        check(
          r.stage === 'approved' && r.report.passed && r.report.rev === rev(),
          'Order book changed. Rebuild to confirm the latest impact.',
        )
        set('previousRule', get('rule'))
        set('rule', r.artifact.rule)
        set('active', r)
        set('draft', null)
        event('Policy', 'Ship first enabled', r.artifact.instruction)
      })
    },
    restore() {
      tx(() => {
        check(get('active'), 'No active policy to restore.')
        const previous = get('previousRule') ?? initialRule
        set('rule', previous)
        set('active', null)
        set('previousRule', null)
        const detail =
          previous.shipOn === 'receipt'
            ? 'Return first'
            : `Ship first · ${previous.returnDays} days · ${previous.limit === null ? 'no cap' : '$' + previous.limit + ' cap'}`
        event('Policy', detail + ' restored', 'Open cases keep their original terms.')
      })
    },
    close: () => db.close(),
  }
}
