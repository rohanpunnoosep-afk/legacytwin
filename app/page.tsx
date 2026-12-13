'use client'
import { useState, useEffect, useRef, FormEvent, ReactNode } from 'react'
import {
  Inbox,
  Plug,
  Sparkles,
  SlidersHorizontal,
  Boxes,
  ArrowUpRight,
  Plus,
  ChevronsUpDown,
  RefreshCw,
  LogOut,
  Upload,
  ChevronRight,
  Search,
  Download,
  Box,
  PackageCheck,
  Truck,
  Clock3,
  Undo2,
  ArrowRight,
  Check,
  StickyNote,
  X,
  RotateCcw,
  LockKeyhole,
  Building2,
  Menu,
  Headphones,
  Monitor,
  Mouse,
  Keyboard,
  Usb,
  PackageOpen,
  ChevronLeft,
  Warehouse,
} from 'lucide-react'
import {
  type Workspace,
  type Ticket,
  type Product,
  type Command,
  type Scope,
  date,
  when,
  money,
  open,
  status,
  matches,
  download,
} from './records'
import Intake from './Intake'
import Twin from './Twin'
import Platform from './Platform'
import { AgentAccess, useAccess } from './AgentAccess'
import Operations from './Operations'
import Workflow from './Workflow'

import { ModuleNav, ModuleEditor, DataView, useSources, type Sidebar, ordered } from './Modules'

const titles = {
  start: 'New replacement',
  dispatch: 'Record shipment',
  receive: 'Receive original',
  cancel: 'Cancel replacement',
  note: 'Add a note',
  adjust: 'Adjust inventory',
  reserve: 'Reserve a unit',
  manual: 'Add order line',
  import: 'Import orders',
  reset: 'Reset sample data',
  switch: 'Workspaces',
  modules: 'Customize sidebar',
  access: 'Agent access',
}
type Modal = keyof typeof titles
const filters = [
  'Open',
  'Ready to ship',
  'Needs stock',
  'Overdue',
  'Awaiting return',
  'Return due',
  'Closed',
  'Cancelled',
  'All',
]
const inFilter = (c: Ticket, f: string) =>
  f === 'All' || (f === 'Open' ? open(c) : status(c.state) === f)
const iso = (n: number | null) => (n ? new Date(n).toISOString() : '')
function Brand() {
  return (
    <div className="brand">
      <span>
        <svg width="25" height="25" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="currentColor" d="M2 3h14v3h4v3h2v6h-4v3h3v3h-6v-3h-3v-3H8v6H2v-9h13V9H2z" />
        </svg>
      </span>
      Relay
    </div>
  )
}
function Badge({ s }: { s: string }) {
  return (
    <span className="badge" data-tone={s}>
      <i />
      {status(s)}
    </span>
  )
}
function ProductIcon({ sku }: { sku: string }) {
  const Icon =
    (
      { DK: Usb, HB: Box, KB: Keyboard, MS: Mouse, DS: Monitor, HS: Headphones } as Record<
        string,
        typeof Box
      >
    )[sku.split('-')[0]] || Box
  return (
    <span className="itemIcon">
      <Icon size={21} />
    </span>
  )
}
function Dialog({
  title,
  children,
  close,
  wide,
  busy,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide: boolean
  busy: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="dialogTitle">
        <h2>{title}</h2>
        <button className="icon plain" aria-label="Close" disabled={busy} onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export default function Home() {
  const [scope, setScope] = useState<Scope | null>(null)
  useEffect(() => setScope(localStorage.getItem('relay-scope') === 'company' ? 'company' : 'sample'), [])
  return scope ? (
    <Desk
      key={scope}
      scope={scope}
      change={(s) => {
        localStorage.setItem('relay-scope', s)
        setScope(s)
      }}
    />
  ) : (
    <div className="center">
      <Brand />
    </div>
  )
}
function Desk({ scope, change }: { scope: Scope; change: (s: Scope) => void }) {
  const sample = scope === 'sample'
  const [state, setState] = useState<Workspace | null>(null),
    [factory, setFactory] = useState(false),
    [locked, setLocked] = useState<boolean | null>(null)
  const [sidebar, setSidebar] = useState<Sidebar | null>(null)
  const sources = useSources(state, sidebar)
  const [route, setRoute] = useState('')
  const modules = ordered(sidebar?.items ?? [])
  const current = modules.find((m) => m.id.toLowerCase() === route) ?? modules.find((m) => !m.hidden)
  const screen = current?.id ?? 'Operations'
  const source = sources.find((t) => t.id === current?.source)
  const [q, setQ] = useState(''),
    [filter, setFilter] = useState('Open'),
    [selected, select] = useState(0)
  const [detail, showDetail] = useState(false),
    [menu, setMenu] = useState(false),
    [modal, setModal] = useState<Modal | null>(null)
  const [chosen, setChosen] = useState(''),
    [sku, setSku] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [toast, tell] = useState(''),
    [page, setPage] = useState(0)
  const [northline, setNorthline] = useState<{ phase: string; progress: string; error?: string } | null>(
    null,
  )
  const [intake, setIntake] = useState(null)
  const [runId, setRun] = useState('')
  const access = useAccess(!!state, sidebar?.snapshot, call)
  const [floorKey, resetFloor] = useState(0)
  const gate = useRef(false)
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => tell(''), 3500)
      return () => clearTimeout(t)
    }
  }, [toast])
  function close() {
    setModal(null)
    setError('')
  }
  function go(s: string, history = true) {
    if (history && window.location.hash !== '#' + s.toLowerCase())
      window.history.pushState(null, '', '#' + s.toLowerCase())
    window.scrollTo(0, 0)
    tell('')
    if (s === 'Operations' && history) resetFloor((key) => key + 1)
    setRun('')
    setRoute(s.toLowerCase())
    setPage(0)
    setQ('')
    setMenu(false)
    setFilter('Open')
    showDetail(false)
    close()
  }
  function focusCase(num: number) {
    go('Replacements')
    setPage(Math.max(0, Math.floor((state?.cases.findIndex((c) => c.num === num) ?? 0) / 50)))
    select(num)
    showDetail(true)
    setFilter('All')
  }
  function pop(m: Modal, id = '') {
    setError('')
    setModal(m)
    setChosen(id)
    setSku(id)
    setMenu(false)
  }
  async function call(d: Command) {
    if (gate.current) throw Error('Please wait for the current action.')
    gate.current = true
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/ops', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-relay': 'operations' },
        body: JSON.stringify({
          version: sidebar?.version,
          snapshot: sidebar?.snapshot,
          ...d,
          scope,
          desk: true,
          revision: state?.revision,
        }),
      })
      if (!res.headers.get('content-type')?.includes('application/json'))
        throw Error('Relay is unavailable. Refresh and check your most recent change.')
      const data = await res.json()
      if (data.error) throw Error(data.error)
      if ('northline' in data) setNorthline(data.northline)
      if ('intake' in data) setIntake(data.intake)
      if (data.sidebar) setSidebar(data.sidebar)
      if (data.locked) {
        setIntake(null)
        setSidebar(null)
        setState(null)
        setLocked(data.setup)
        go(window.location.hash.slice(1), false)
        if (d.op !== 'state' && d.op !== 'logout') throw Error('Session ended. Unlock to continue.')
      }
      if (data.state) {
        setState(data.state)
        setFactory(data.factory)
        setLocked(null)
      }
      if (d.op === 'import') {
        go('Orders')
        tell(data.result === 1 ? '1 order line added' : data.result + ' order lines added')
      }
      return data
    } finally {
      setBusy(false)
      gate.current = false
    }
  }
  async function perform(d: Command) {
    try {
      const data = await call(d)
      close()
      if (d.op === 'start') {
        focusCase(data.result)
        tell('Replacement opened')
      } else if (d.op === 'reset') {
        go('Replacements')
        select(0)
        tell('Sample workspace restored')
      } else if (d.op === 'state' && state) tell('Records refreshed')
      else if (d.num) {
        if (d.op !== 'note') focusCase(Number(d.num))
        tell(d.op === 'note' ? 'Note saved' : 'Case updated')
      } else if (d.op === 'adjust') tell('Stock updated')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  useEffect(() => {
    const navigate = () => go(window.location.hash.slice(1), false)
    navigate()
    window.addEventListener('hashchange', navigate)
    if (!gate.current) void perform({ op: 'state' })
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  useEffect(() => {
    const timer = setInterval(
      () => {
        if (!gate.current && state && !modal && !document.hidden && (screen !== 'Workflow' || !sample))
          void call({ op: 'state' }).catch(() => setError('Could not refresh. Check the local server.'))
      },
      northline?.phase === 'scanning' || state?.requests?.some((r) => r.status === 'running')
        ? 650
        : screen === 'Home'
          ? 5000
          : screen === 'Operations'
            ? 15000
            : 60000,
    )
    return () => clearInterval(timer)
  }, [state, screen, modal, northline])
  function submit(e: FormEvent<HTMLFormElement>, d: Command) {
    e.preventDefault()
    void perform({ ...Object.fromEntries(new FormData(e.currentTarget)), ...d })
  }
  const warning = error ? (
    <div role="alert" className="error">
      {error}
    </div>
  ) : null
  if (!state || !sidebar || !current)
    return (
      <div className="center">
        <section className="access">
          <Brand />
          {locked === null ? (
            <>
              {warning || <p>Opening workspace…</p>}
              {error && <button onClick={() => perform({ op: 'state' })}>Retry</button>}
            </>
          ) : (
            <>
              <h1>{locked ? 'Create your workspace' : 'Unlock your workspace'}</h1>
              <p>
                {locked
                  ? 'Start with empty orders and inventory. Data stays in a separate database on this computer. Save your passphrase somewhere safe.'
                  : 'Enter the passphrase for this computer’s company workspace.'}
              </p>
              <form className="stack" onSubmit={(e) => submit(e, { op: locked ? 'setup' : 'login' })}>
                {locked && (
                  <>
                    <label>
                      Company name
                      <input required name="name" maxLength={56} />
                    </label>
                    <label>
                      Your name
                      <input required name="operator" maxLength={48} />
                    </label>
                  </>
                )}
                <label>
                  Passphrase
                  <input
                    name="pass"
                    type="password"
                    autoComplete={locked ? 'new-password' : 'current-password'}
                    minLength={12}
                    maxLength={200}
                    required
                    placeholder="At least 12 characters"
                  />
                </label>
                {warning}
                <button disabled={busy} className="primary">
                  <LockKeyhole />
                  {locked ? 'Create workspace' : 'Unlock'}
                </button>
              </form>
              <button className="plain" onClick={() => change('sample')}>
                <ChevronLeft /> Back to sample data
              </button>
            </>
          )}
        </section>
      </div>
    )
  const { company, operator, products, cases, orders, events, rule } = state
  const byOrder = new Map(cases.filter((c) => !c.cancelled).map((c) => [c.ref, c]))
  const unused = orders.filter((o) => !byOrder.has(o.ref))
  const chosenOrder = unused.find((o) => o.ref === chosen)
  const relevant = cases.filter(
    (c) =>
      inFilter(c, filter) &&
      matches(q, 'RMA-' + c.num, c.customer, c.ref, c.name, c.sku, c.tracking, c.reason),
  )
  const ticket =
    relevant.slice(page * 50, page * 50 + 50).find((c) => c.num === selected) ??
    relevant[page * 50] ??
    relevant.at(-1)
  const product = products.find((p) => p.sku === ticket?.sku)
  const target = products.find((p) => p.sku === sku)
  const orderRows = orders.filter((o) => matches(q, o.ref, o.name, o.sku, o.customer))
  const stockRows = products.filter((p) => matches(q, p.sku, p.name))
  const logs = events.filter((e) => matches(q, e.subject, e.action, e.actor, e.detail))
  const list =
    screen === 'Orders'
      ? orderRows
      : screen === 'Inventory'
        ? stockRows
        : screen === 'Activity'
          ? logs
          : relevant
  const pages = Math.ceil(list.length / 50),
    cur = Math.max(0, Math.min(page, pages - 1)),
    offset = cur * 50
  function exportRows() {
    const data =
      screen === 'Orders'
        ? [
            ['order_id', 'sku', 'product', 'customer', 'unit_price'],
            ...orderRows.map((o) => [o.ref, o.sku, o.name, o.customer, (o.cents / 100).toFixed(2)]),
          ]
        : screen === 'Inventory'
          ? [
              ['sku', 'product', 'stock', 'reserved', 'available'],
              ...stockRows.map((p) => [p.sku, p.name, p.stock, p.stock - p.free, p.free]),
            ]
          : screen === 'Activity'
            ? [
                ['date', 'operator', 'subject', 'action', 'details'],
                ...logs.map((e) => [iso(e.at), e.actor, e.subject, e.action, e.detail]),
              ]
            : [
                [
                  'case',
                  'order_id',
                  'customer',
                  'sku',
                  'product',
                  'unit_price',
                  'reason',
                  'status',
                  'opened',
                  'shipped',
                  'carrier',
                  'tracking',
                  'return_due',
                  'received',
                ],
                ...relevant.map((c) => [
                  'RMA-' + c.num,
                  c.ref,
                  c.customer,
                  c.sku,
                  c.name,
                  (c.cents / 100).toFixed(2),
                  c.reason,
                  status(c.state),
                  iso(c.created),
                  iso(c.sent),
                  c.carrier || '',
                  c.tracking || '',
                  iso(c.due),
                  iso(c.received),
                ]),
              ]
    download('Relay-' + scope + '-' + screen, data)
  }
  const toolbar = (
    <div className="tools">
      <div className="search">
        <Search />
        <input
          type="search"
          aria-label={'Search ' + screen}
          placeholder={
            screen === 'Replacements'
              ? 'Search cases, orders, customers…'
              : 'Search ' + screen.toLowerCase() + '…'
          }
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setPage(0)
            showDetail(false)
          }}
        />
      </div>
      {screen === 'Replacements' && (
        <select
          aria-label="Filter status"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value)
            setPage(0)
            showDetail(false)
          }}
        >
          {filters.map((f) => (
            <option key={f} value={f}>
              {f === 'All' ? 'All cases' : f === 'Open' ? 'Open cases' : f}
            </option>
          ))}
        </select>
      )}
      <button
        className="icon"
        disabled={!list.length}
        onClick={exportRows}
        title="Export filtered CSV"
        aria-label="Export filtered CSV"
      >
        <Download />
      </button>
    </div>
  )
  const pager = pages > 1 && (
    <div className="pager">
      <span>
        {offset + 1}–{Math.min(offset + 50, list.length)} of {list.length}
      </span>
      <button
        className="icon"
        aria-label="Previous page"
        disabled={!cur}
        onClick={() => {
          setPage(cur - 1)
          select(relevant[offset - 50]?.num || 0)
        }}
      >
        <ChevronLeft />
      </button>
      <button
        className="icon"
        aria-label="Next page"
        disabled={cur >= pages - 1}
        onClick={() => {
          setPage(cur + 1)
          select(relevant[offset + 50]?.num || 0)
        }}
      >
        <ChevronRight />
      </button>
    </div>
  )
  const empty = (
    <div className="empty">
      <Inbox size={28} />
      <h3>{q ? 'No matching records' : !orders.length ? 'Add your first order' : 'Nothing here yet'}</h3>
      {q ? (
        <button onClick={() => setQ('')}>Clear search</button>
      ) : !orders.length ? (
        <>
          <p>Import order lines or enter one by hand to start processing replacements.</p>
          <button onClick={() => pop('manual')}>Add order</button>
        </>
      ) : (
        screen === 'Replacements' && <button onClick={() => setFilter('All')}>View all cases</button>
      )}
    </div>
  )
  const cards = [
    { title: 'Open cases', filter: 'Open', icon: Inbox, color: 'blue' },
    { title: 'Ready to ship', filter: 'Ready to ship', icon: Truck, color: 'green' },
    { title: 'Needs stock', filter: 'Needs stock', icon: Boxes, color: 'amber' },
    { title: 'Overdue', filter: 'Overdue', icon: Clock3, color: 'red' },
  ]
  const active = cases.filter(open).length
  function inspector(c: Ticket) {
    const missing = !c.received && !c.cancelled,
      ship = !!c.reserved,
      available = product?.free ?? 0
    const history = events.filter((e) => e.subject === 'RMA-' + c.num)
    return (
      <aside key={c.num} className={'panel inspector' + (detail ? ' expanded' : '')}>
        <div className="inspectTitle">
          <strong className="mono">RMA-{c.num}</strong>
          <Badge s={c.state} />
          <button
            aria-label="Close details"
            className="plain icon closeDetail"
            onClick={() => showDetail(false)}
          >
            <X />
          </button>
        </div>
        <div className="inspectBody">
          <h2>{c.customer}</h2>
          <p className="muted">
            {c.ref} · Opened {date(c.created)}
          </p>
          <div className="lineItem">
            <ProductIcon sku={c.sku} />
            <div>
              <b>{c.name}</b>
              <small>{c.sku} · 1 unit</small>
            </div>
            <b>{money(c.cents)}</b>
          </div>
          <p className="reason">{c.reason}</p>
          <div className="steps">
            <div>
              <span className={c.sent ? 'done' : ''}>{c.sent ? <Check /> : <Truck />}</span>
              <div>
                <b>
                  {c.sent
                    ? 'Shipped ' + date(c.sent)
                    : ship
                      ? 'Unit reserved'
                      : c.state === 'Needs stock'
                        ? 'Waiting for stock'
                        : 'Replacement'}
                </b>
                <small>
                  {c.sent
                    ? c.carrier + ' · ' + c.tracking
                    : c.cancelled
                      ? 'Cancelled'
                      : ship
                        ? 'Ready for dispatch'
                        : c.state === 'Needs stock'
                          ? available + ' available'
                          : 'Release after receipt'}
                </small>
              </div>
            </div>
            <div>
              <span className={c.received ? 'done' : c.state === 'Overdue' ? 'late' : ''}>
                {c.received ? <Check /> : <Undo2 />}
              </span>
              <div>
                <b>
                  {c.received
                    ? 'Original received'
                    : c.cancelled
                      ? 'Return cancelled'
                      : c.due
                        ? 'Original due ' + date(c.due)
                        : 'Original return'}
                </b>
                <small>
                  {c.received
                    ? when(c.received)
                    : c.cancelled
                      ? 'No action needed'
                      : c.due
                        ? c.state === 'Overdue'
                          ? 'Overdue · manual review'
                          : 'Waiting for receipt'
                        : c.instant
                          ? c.days + ' days from shipment'
                          : 'Required before shipping'}
                </small>
              </div>
            </div>
          </div>
          <div className="actions">
            {ship && (
              <button className="primary" onClick={() => pop('dispatch')}>
                <Truck />
                Record shipment
              </button>
            )}
            {c.state === 'Needs stock' &&
              (available ? (
                <button className="primary" onClick={() => pop('reserve')}>
                  <PackageCheck />
                  Reserve unit
                </button>
              ) : (
                <button className="primary" onClick={() => pop('adjust', c.sku)}>
                  <Warehouse />
                  Adjust stock
                </button>
              ))}
            {missing && (
              <button
                className={ship || c.state === 'Needs stock' ? '' : 'primary'}
                onClick={() => pop('receive')}
              >
                <PackageOpen />
                Receive original
              </button>
            )}
          </div>
          <div className="historyTop">
            <h3>Case history</h3>
            <button className="plain link" onClick={() => pop('note')}>
              <StickyNote />
              Add note
            </button>
          </div>
          {history.map((e) => (
            <div className="event" key={e.seq}>
              <b>{e.action}</b>
              <small>
                {when(e.at)} · {e.actor}
              </small>
              {e.action !== 'Case opened' && <p>{e.detail}</p>}
            </div>
          ))}
          {!c.sent && missing && (
            <button className="plain danger" onClick={() => pop('cancel')}>
              Cancel case
            </button>
          )}
        </div>
      </aside>
    )
  }

  const newCase = () => pop(unused.length ? 'start' : 'manual')
  const intro =
    screen === 'ERP'
      ? 'Build a local snapshot from your signed-in ERP.'
      : screen === 'Replacements'
        ? 'Manage returns, stock reservations and replacement shipments.'
        : screen === 'Orders'
          ? 'Each order line can have one active replacement.'
          : screen === 'Inventory'
            ? 'Track available units and reservations across replacement cases.'
            : screen === 'Activity'
              ? 'Review changes to cases, inventory and workflow policies.'
              : 'Configure replacement rules for future cases.'
  return (
    <div className="shell">
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}
      <aside className={'rail' + (menu ? ' reveal' : '')}>
        <Brand />
        <button className="org" onClick={() => pop('switch')} title="Switch workspace">
          <Building2 />
          <div>
            {company}
            <small>{sample ? 'Sample data' : 'Local workspace'}</small>
          </div>
          <ChevronsUpDown />
        </button>
        <ModuleNav
          items={modules}
          active={active}
          draft={!!state.draft}
          sources={sources}
          screen={screen}
          go={go}
          edit={() => pop('modules', 'new')}
        />
        <div className="foot">
          <button aria-label="Agent access" title="Agent access" onClick={() => pop('access')}>
            <Plug />
            <span>Agent access{access.grant ? ' · On' : ''}</span>
          </button>
          <button
            title="Customize sidebar"
            aria-label="Customize sidebar"
            onClick={() => pop('modules', screen)}
          >
            <SlidersHorizontal />
            <span>Customize sidebar</span>
          </button>
          {sample ? (
            <>
              <button
                className="workspaceLink"
                title="Open company workspace"
                onClick={() => change('company')}
              >
                <ArrowUpRight />
                <span>Company workspace</span>
              </button>
              <button title="Reset sample data" onClick={() => pop('reset')}>
                <RotateCcw />
                <span>Reset sample data</span>
              </button>
            </>
          ) : (
            <button title="Lock workspace" onClick={() => perform({ op: 'logout' })}>
              <LogOut />
              <span>Lock workspace</span>
            </button>
          )}
          <div className="operator">
            <span>{operator.slice(0, 2).toUpperCase()}</span>
            <div>
              {operator}
              <small>Operator</small>
            </div>
          </div>
        </div>
      </aside>
      <main>
        <div className="top">
          <button
            className="plain icon mobileMenu"
            onClick={() => setMenu(true)}
            aria-label="Open navigation"
          >
            <Menu />
          </button>
          <button className="plain path" onClick={() => pop('switch')}>
            {company}
          </button>
          <ChevronRight size={14} />
          <b>{current.label}</b>
          <div className="spacer" />
          {screen !== 'Home' && (
            <button
              className="plain link"
              onClick={() => {
                go('Home')
                requestAnimationFrame(() => document.getElementById('twin-question')?.focus())
              }}
            >
              <Sparkles />
              Ask twin
            </button>
          )}
          {sample && (
            <button onClick={() => pop('switch')} className="sample">
              Sample data
            </button>
          )}
          <button
            className="icon plain"
            disabled={busy}
            title="Refresh records"
            aria-label="Refresh records"
            onClick={() => perform({ op: 'state' })}
          >
            <RefreshCw className={busy ? 'spin' : ''} />
          </button>
        </div>
        <div className="content">
          {!source && screen !== 'Operations' && screen !== 'Home' && (
            <header className="pageTitle">
              <div>
                <h1>{current.label}</h1>
                <p>{intro}</p>
              </div>
              {['Replacements', 'Orders'].includes(screen) && (
                <div className="buttons">
                  <button onClick={() => pop('import')}>
                    <Upload />
                    Import orders
                  </button>
                  {screen === 'Orders' ? (
                    <button className="primary" onClick={() => pop('manual')}>
                      <Plus />
                      Add order
                    </button>
                  ) : (
                    <button className="primary" onClick={newCase}>
                      <Plus />
                      {unused.length ? 'New case' : 'Add order'}
                    </button>
                  )}
                </div>
              )}
            </header>
          )}
          {!modal && warning}
          {source ? (
            <DataView
              key={screen}
              sidebar={sidebar}
              item={current}
              source={source}
              edit={() => pop('modules', screen)}
              focusCase={focusCase}
            />
          ) : screen === 'Home' ? (
            <Platform
              key={sidebar.snapshot}
              northline={northline}
              state={state}
              scope={scope}
              sidebar={sidebar}
              sources={sources}
              factory={factory}
              busy={busy}
              intake={sidebar.demo ? null : intake}
              call={call}
              go={go}
              upload={() => pop('import')}
              operation={(id) => {
                go('Operations')
                setRun(id)
              }}
            />
          ) : screen === 'Operations' ? (
            <Operations
              key={floorKey}
              initialRequest={runId}
              state={state}
              call={call}
              factory={factory}
              sample={sample}
              focusCase={focusCase}
              go={go}
              importOrders={() => pop('import')}
            />
          ) : screen === 'Replacements' ? (
            <>
              <div className="metrics">
                {cards.map((card) => {
                  const Icon = card.icon
                  return (
                    <button
                      key={card.title}
                      data-color={card.color}
                      aria-pressed={filter === card.filter}
                      onClick={() => {
                        setFilter(card.filter)
                        setPage(0)
                        setQ('')
                        showDetail(false)
                      }}
                    >
                      <span>
                        <Icon />
                        {card.title}
                      </span>
                      <strong>{cases.filter((c) => inFilter(c, card.filter)).length}</strong>
                    </button>
                  )
                })}
              </div>
              <div className={'workbench' + (!ticket ? ' single' : '')}>
                <section className="panel caseList">
                  {toolbar}
                  <div className="caseGrid tableHead">
                    <span>Case / Order</span>
                    <span>Customer / Item</span>
                    <span>Status</span>
                    <span>Opened</span>
                    <span />
                  </div>
                  {relevant.slice(offset, offset + 50).map((c) => (
                    <button
                      key={c.num}
                      className="caseGrid row"
                      aria-pressed={ticket?.num === c.num}
                      onClick={() => {
                        select(c.num)
                        showDetail(true)
                      }}
                    >
                      <div>
                        <b className="mono">RMA-{c.num}</b>
                        <small>{c.ref}</small>
                      </div>
                      <div>
                        <b>{c.customer}</b>
                        <small>{c.name}</small>
                      </div>
                      <div>
                        <Badge s={c.state} />
                      </div>
                      <div className="dates">{date(c.created)}</div>
                      <ChevronRight />
                    </button>
                  ))}
                  {!ticket && empty}
                  {pager}
                </section>
                {ticket && (
                  <>
                    {detail && <div className="shade" onClick={() => showDetail(false)} />}{' '}
                    {inspector(ticket)}
                  </>
                )}
              </div>
            </>
          ) : screen === 'ERP' ? (
            <Twin
              sample={sample}
              factory={factory}
              call={call}
              home={() => go('Home')}
              switchCompany={() => change('company')}
              orders={() => go('Orders')}
            />
          ) : screen === 'Workflow' ? (
            <Workflow state={state} factory={factory} call={call} />
          ) : (
            <section className="panel ledger">
              {toolbar}
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      {(screen === 'Orders'
                        ? ['Order line', 'Customer', 'Product', 'Price', 'Replacement']
                        : screen === 'Inventory'
                          ? ['Product', 'SKU', 'On hand', 'Reserved', 'Available', '']
                          : ['Date', 'Record', 'Activity', 'Operator']
                      ).map((t) => (
                        <th key={t}>{t}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {screen === 'Orders'
                      ? orderRows.slice(offset, offset + 50).map((o) => {
                          const c = byOrder.get(o.ref)
                          return (
                            <tr key={o.ref}>
                              <td className="mono">{o.ref}</td>
                              <td>{o.customer}</td>
                              <td>
                                {o.name}
                                <small>{o.sku}</small>
                              </td>
                              <td>{money(o.cents)}</td>
                              <td>
                                {c ? (
                                  <button className="plain link" onClick={() => focusCase(c.num)}>
                                    RMA-{c.num}
                                    <ArrowRight />
                                  </button>
                                ) : (
                                  <button onClick={() => pop('start', o.ref)}>
                                    <Plus />
                                    New case
                                  </button>
                                )}
                              </td>
                            </tr>
                          )
                        })
                      : screen === 'Inventory'
                        ? stockRows.slice(offset, offset + 50).map((p) => (
                            <tr key={p.sku}>
                              <td>
                                <span className="productCell">
                                  <ProductIcon sku={p.sku} />
                                  {p.name}
                                </span>
                              </td>
                              <td className="mono">{p.sku}</td>
                              <td>{p.stock}</td>
                              <td>{p.stock - p.free}</td>
                              <td>{p.free || <Badge s="Out of stock" />}</td>
                              <td>
                                <button onClick={() => pop('adjust', p.sku)}>Adjust stock</button>
                              </td>
                            </tr>
                          ))
                        : logs.slice(offset, offset + 50).map((e) => (
                            <tr key={e.seq}>
                              <td>{when(e.at)}</td>
                              <td>
                                {/^RMA-\d+$/.test(e.subject) &&
                                cases.some((c) => 'RMA-' + c.num === e.subject) ? (
                                  <button
                                    className="plain link"
                                    onClick={() => focusCase(+e.subject.slice(4))}
                                  >
                                    {e.subject}
                                  </button>
                                ) : (
                                  e.subject
                                )}
                              </td>
                              <td>
                                <b>{e.action}</b>
                                <small>{e.detail}</small>
                              </td>
                              <td>{e.actor}</td>
                            </tr>
                          ))}
                  </tbody>
                </table>
              </div>
              {!list.length && empty}
              {pager}
            </section>
          )}
        </div>
      </main>
      {toast && (
        <div role="status" className="toast">
          <Check size={16} />
          {toast}
        </div>
      )}
      {modal && (
        <Dialog
          key={modal}
          title={titles[modal]}
          close={close}
          busy={busy}
          wide={modal === 'import' || modal === 'manual' || modal === 'modules'}
        >
          {modal === 'access' ? (
            <AgentAccess access={access} demo={!!sidebar.demo} busy={busy} />
          ) : modal === 'modules' ? (
            <>
              {warning}
              <ModuleEditor
                sidebar={sidebar}
                sources={sources}
                selected={chosen}
                busy={busy}
                close={close}
                save={async (d, openId) => {
                  try {
                    const data = await call(d)
                    const next = ordered((data.sidebar as Sidebar).items)
                    if (openId) go(openId)
                    else if (!next.some((m) => m.id === screen && !m.hidden))
                      go(next.find((m) => !m.hidden)!.id)
                    else close()
                    tell('Sidebar updated')
                  } catch (e) {
                    setError((e as Error).message)
                  }
                }}
              />
            </>
          ) : modal === 'switch' ? (
            <div className="stack">
              {warning}
              {(['sample', 'company'] as Scope[]).map((s) => (
                <button
                  key={s}
                  className="pick"
                  disabled={busy}
                  onClick={async () => {
                    if (s === scope) return close()
                    if (!sample) {
                      try {
                        await call({ op: 'logout' })
                      } catch (e) {
                        setError((e as Error).message)
                        return
                      }
                    }
                    change(s)
                  }}
                >
                  {s === 'sample' ? <Boxes /> : <LockKeyhole />}
                  <div>
                    {s === 'sample' ? 'Northstar Parts' : 'Company workspace'}
                    <small>
                      {s === 'sample'
                        ? 'Sample records · can be reset'
                        : 'Private local records · passphrase protected'}
                    </small>
                  </div>
                  {s === scope ? <Check /> : <ChevronRight />}
                </button>
              ))}
            </div>
          ) : modal === 'import' || modal === 'manual' ? (
            <Intake mode={modal} call={call} close={close} />
          ) : (
            <form
              className="stack"
              onSubmit={(e) =>
                submit(e, {
                  op: modal,
                  ...(modal === 'adjust'
                    ? { sku }
                    : modal === 'start'
                      ? { ref: chosen }
                      : modal !== 'reset'
                        ? { num: ticket.num }
                        : {}),
                })
              }
            >
              {modal === 'start' ? (
                <>
                  <label>
                    Order line
                    <input
                      list="eligible"
                      placeholder="Find an order ID or customer"
                      required
                      value={chosen}
                      onChange={(e) => setChosen(e.target.value)}
                    />
                    <datalist id="eligible">
                      {unused.map((o) => (
                        <option key={o.ref} value={o.ref}>
                          {o.customer} · {o.name}
                        </option>
                      ))}
                    </datalist>
                  </label>
                  {chosenOrder ? (
                    <div className="notice">
                      <b>
                        {chosenOrder.customer} · {chosenOrder.name}
                      </b>
                      <p>
                        {money(chosenOrder.cents)} ·{' '}
                        {rule.shipOn === 'request' &&
                        (rule.limit == null || chosenOrder.cents <= rule.limit * 100)
                          ? 'Advance replacement · ' + rule.returnDays + ' days to return'
                          : 'Original required before shipping'}
                      </p>
                    </div>
                  ) : (
                    <p>Select one of {unused.length} order lines without a case.</p>
                  )}
                  <label>
                    Why is a replacement needed?
                    <textarea
                      required
                      rows={3}
                      maxLength={480}
                      name="reason"
                      placeholder="Describe the issue"
                    />
                  </label>
                </>
              ) : modal === 'reset' ? (
                <p>
                  This replaces all sample orders, stock, cases and policies with the original sample
                  data. Your company workspace stays intact.
                </p>
              ) : modal === 'adjust' ? (
                <>
                  <div className="notice">
                    <b>
                      {target?.name} · {target?.sku}
                    </b>
                    <p>
                      {target?.stock} on hand · {target?.free} available
                    </p>
                  </div>
                  <label>
                    Units to add or remove
                    <input
                      name="delta"
                      required
                      type="number"
                      min={-(target?.free ?? 0)}
                      max={100000}
                      placeholder="Use 5 to add or -5 to remove"
                    />
                  </label>
                  <label>
                    Reason
                    <input
                      name="text"
                      required
                      maxLength={240}
                      placeholder="Purchase order or count correction"
                    />
                  </label>
                </>
              ) : (
                <>
                  <div className="notice">
                    <b>
                      RMA-{ticket.num} · {ticket.customer}
                    </b>
                    <p>
                      {ticket.name} · {ticket.sku} · {ticket.ref}
                    </p>
                  </div>
                  {modal === 'dispatch' ? (
                    <>
                      <p>Record a shipment you’ve already sent. This deducts one unit from stock.</p>
                      <label>
                        Carrier
                        <input required name="carrier" maxLength={60} placeholder="UPS" />
                      </label>
                      <label>
                        Tracking reference
                        <input required name="tracking" maxLength={60} />
                      </label>
                    </>
                  ) : modal === 'receive' ? (
                    <>
                      <p>
                        Confirm the original item arrived. It stays out of available stock until
                        inspected and added manually.
                      </p>
                      <label>
                        Receipt reference
                        <input
                          required
                          name="text"
                          maxLength={160}
                          placeholder="Inbound record or scan ID"
                        />
                      </label>
                    </>
                  ) : modal === 'reserve' ? (
                    <p>Reserve one of {availableText(product)} for this replacement?</p>
                  ) : (
                    <label>
                      {modal === 'cancel' ? 'Why are you cancelling this case?' : 'Internal note'}
                      <textarea
                        required
                        name="text"
                        rows={4}
                        maxLength={modal === 'cancel' ? 480 : 680}
                      />
                    </label>
                  )}
                </>
              )}
              {warning}
              <div className="buttons end">
                <button type="button" disabled={busy} onClick={close}>
                  Back
                </button>
                <button
                  disabled={busy || (modal === 'start' && !chosenOrder)}
                  className={['cancel', 'reset'].includes(modal) ? 'destructive' : 'primary'}
                >
                  {modal === 'start'
                    ? 'Open case'
                    : modal === 'adjust'
                      ? 'Save adjustment'
                      : modal === 'note'
                        ? 'Save note'
                        : titles[modal]}
                </button>
              </div>
            </form>
          )}
        </Dialog>
      )}
    </div>
  )
}
function availableText(p?: Product) {
  return (p?.free ?? 0) + ' available units'
}
