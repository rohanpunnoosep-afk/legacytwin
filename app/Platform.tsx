'use client'
import { useMemo, useState } from 'react'
import { useChat } from '@ai-sdk/react'
import { DefaultChatTransport } from 'ai'
import { JSONUIProvider, Renderer, type ComponentRegistry } from '@json-render/react'
import type { Spec } from '@json-render/core'
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Boxes,
  Check,
  Cable,
  ChevronRight,
  Clock3,
  Database,
  FileUp,
  Layers,
  LoaderCircle,
  Plus,
  ShoppingBag,
  Sparkles,
  Truck,
  Users,
  X,
} from 'lucide-react'
import { Station } from './Floor'
import { records, type Sidebar } from './Modules'
import { type Workspace, type Command, type Scope, when } from './records'
import s from './Platform.module.css'

type Source = Sidebar['sources'][number]
type Result = Source & {
  count: number
  total: number
  factory: boolean
  task: string
  source: string
  plan: { search?: string; value?: string; field?: string; groupBy?: string }
}
type Props = {
  northline: { phase: string; progress: string; error?: string } | null
  state: Workspace
  scope: Scope
  sidebar: Sidebar
  sources: Source[]
  factory: boolean
  busy: boolean
  intake:
    | null
    | ({ id: string; count: number } & (
        | { kind: 'orders'; skipped: number; rows: unknown }
        | { kind: 'twin'; data: { warnings: string[]; tables: unknown } }
      ))
  call: (d: Command) => Promise<any>
  go: (id: string) => void
  upload: () => void
  operation: (id: string) => void
}
const routes: Record<string, string> = {
  cases: 'Replacements',
  inventory: 'Inventory',
  orders: 'Orders',
  activity: 'Activity',
}
const label = (s: string) =>
  s === 'sku'
    ? 'SKU'
    : s === 'order_id'
      ? 'Order ID'
      : s
          .replace(/^ERP · /, '')
          .replaceAll('_', ' ')
          .replace(/^./, (c) => c.toUpperCase())
const route = (t: Source) => routes[t.id] ?? t.id

function Overview({ sidebar, sources, go, state, operation }: Props) {
  const visible = (t: Source) => !sidebar.items.find((m) => m.id === route(t))?.hidden
  const tables = (sidebar.snapshot ? sidebar.sources : sources.filter((t) => t.id !== 'activity'))
    .filter(visible)
    .map((t) => {
      const mod = sidebar.items.find((m) => m.id === route(t))
      return mod?.value ? { ...t, rows: records(t, mod) } : t
    })
  const risk = tables.find((t) => t.label === 'Stock risk')
  const focus =
    tables.find((t) => t.id === sidebar.design?.focus) ??
    tables.find((t) => t.columns.includes('status')) ??
    tables[0]
  const field =
    focus?.columns.find((k) => k === sidebar.design?.field) ??
    ['status', 'product', 'customer', 'sku', 'currency', 'warehouse'].find((k) =>
      focus?.columns.includes(k),
    )
  const counts = new Map<string, number>()
  if (field)
    for (const r of focus.rows) {
      const k = r[field] || 'Unspecified'
      counts.set(k, (counts.get(k) ?? 0) + 1)
    }
  const groups = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5)
  const requests = state.requests.filter((r) => ['review', 'running'].includes(r.status))
  const title = (t: Source) => label(sidebar.items.find((m) => m.id === route(t))?.label ?? t.label)
  const registry: ComponentRegistry = {
    Board: ({ children }) => <div className={s.board}>{children}</div>,
    Metrics: ({ children }) => <div className={s.metrics}>{children}</div>,
    Metric: ({ element: { props } }) => {
      const t = tables[props.index]
      const Icon = /order/i.test(t.label)
        ? ShoppingBag
        : /customer/i.test(t.label)
          ? Users
          : /ship/i.test(t.label)
            ? Truck
            : /inventory|stock/i.test(t.label)
              ? Boxes
              : Layers
      return (
        <button onClick={() => go(route(t))}>
          <span>
            <Icon />
            {title(t)}
          </span>
          <strong>{t.rows.length.toLocaleString()}</strong>
          <ArrowUpRight />
        </button>
      )
    },
    Breakdown: () => (
      <section className={s.card}>
        <h2>
          {title(focus)}
          {field ? ' by ' + label(field).toLowerCase() : ''}
          <button className="plain link" onClick={() => go(route(focus))}>
            View list <ArrowUpRight />
          </button>
        </h2>
        {groups.length ? (
          <div className={s.bars}>
            {groups.map(([k, n], i) => (
              <div key={k}>
                <span title={k}>{k}</span>
                <div>
                  <i
                    style={{
                      width: (100 * n) / groups[0][1] + '%',
                      background: ['#345eef', '#20a398', '#ffa71c', '#805add', '#f37150'][i],
                    }}
                  />
                </div>
                <b>{n}</b>
              </div>
            ))}
          </div>
        ) : (
          <p>
            {focus.rows.length} records · {focus.columns.map(label).join(' · ')}
          </p>
        )}
      </section>
    ),
    Review: () => (
      <section className={s.card}>
        <h2>Needs attention</h2>
        {risk && risk.rows.length > 0 && (
          <button className={s.line} onClick={() => go(risk.id)}>
            <Boxes />
            <span>
              <b>{risk.rows.length} orders linked to zero stock</b>
              <small>{[...new Set(risk.rows.map((r) => r.sku))].slice(0, 4).join(' · ')}</small>
            </span>
            <ChevronRight />
          </button>
        )}
        {!!sidebar.notes && (
          <button className={s.line} onClick={() => go('ERP')}>
            <Database />
            <span>{sidebar.notes} discovery notes</span>
            <ChevronRight />
          </button>
        )}
        {!sidebar.demo &&
          requests.slice(0, 3).map((r) => (
            <button key={r.id} className={s.line} onClick={() => operation(r.id)}>
              <Clock3 />
              <span>
                <b>{r.status === 'review' ? 'Review proposal' : 'In progress'}</b>
                <small>{r.request}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
        {!sidebar.snapshot &&
          (['overdue', 'inventory', 'shipping'] as const).map(
            (k, i) =>
              state.queues[k].length > 0 && (
                <button key={k} className={s.line} onClick={() => go('Operations')}>
                  {[<Clock3 key="a" />, <Boxes key="b" />, <Truck key="c" />][i]}
                  <span>
                    {state.queues[k].length} {['overdue returns', 'stock holds', 'ready to ship'][i]}
                  </span>
                  <ChevronRight />
                </button>
              ),
          )}
        {!risk?.rows.length &&
          !sidebar.notes &&
          (!requests.length || sidebar.demo) &&
          (sidebar.snapshot || !Object.values(state.queues).some((q) => q.length)) && (
            <p>No open reviews in this view.</p>
          )}
      </section>
    ),
  }
  const metrics = tables.slice(0, 6).map((_, i) => 'metric' + i)
  const spec: Spec = {
    root: 'root',
    elements: {
      root: { type: 'Board', props: {}, children: ['totals', ...(focus ? ['chart'] : []), 'review'] },
      totals: { type: 'Metrics', props: {}, children: metrics },
      ...Object.fromEntries(metrics.map((k, index) => [k, { type: 'Metric', props: { index } }])),
      chart: { type: 'Breakdown', props: {} },
      review: { type: 'Review', props: {} },
    },
  }
  return (
    <JSONUIProvider registry={registry}>
      <Renderer registry={registry} spec={spec} />
    </JSONUIProvider>
  )
}

function Review({ intake: d, busy, call, factory }: Props) {
  const [show, setShow] = useState(false),
    [error, setError] = useState('')
  const [useAI, setAI] = useState(factory)
  if (!d) return null
  const id = d.id
  const twin = d.kind === 'twin'
  async function decide(approve: boolean) {
    try {
      setError('')
      await call({ op: 'intake', id, approve, ai: useAI })
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <section className={s.card}>
      <h2>
        Incoming {twin ? 'ERP snapshot' : 'order batch'} · {d.count} records
        <button onClick={() => setShow(!show)} aria-expanded={show}>
          {show ? 'Hide' : 'Review intake'}
        </button>
      </h2>
      {show && (
        <>
          <p>
            {twin
              ? 'Approval replaces the saved digital twin. The order ledger stays unchanged.'
              : d.skipped + ' duplicates skipped. Approval adds these orders to the ledger.'}
          </p>
          {twin && d.data.warnings.map((w: string) => <p key={w}>{w}</p>)}
          <pre className={s.preview}>
            {twin
              ? JSON.stringify(d.data.tables, null, 2)
              : typeof d.rows === 'string'
                ? d.rows
                : JSON.stringify(d.rows, null, 2)}
          </pre>
          {twin && factory && (
            <label className={s.check}>
              <input type="checkbox" checked={useAI} onChange={(e) => setAI(e.target.checked)} />
              Let Factory design the workspace from fields and counts
            </label>
          )}
          <div className={s.chips}>
            <button onClick={() => decide(false)} disabled={busy}>
              Dismiss
            </button>
            <button className="primary" onClick={() => decide(true)} disabled={busy}>
              <Check />
              {twin ? 'Approve snapshot' : 'Import orders'}
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </section>
  )
}

export default function Platform(props: Props) {
  const { state, scope, sidebar, sources, call, factory, go, upload, operation } = props
  const [text, setText] = useState(''),
    [ai, setAI] = useState(factory && sessionStorage.getItem('twin-mode-' + scope) !== 'local'),
    [error, setError] = useState(''),
    [working, setWorking] = useState(false)
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: '/api/ops',
        headers: { 'x-relay': 'operations' },
        prepareSendMessagesRequest: ({ messages, body }) => {
          const questions = messages
            .filter((m) => m.role === 'user')
            .slice(-2)
            .map((m) => m.parts.find((p) => p.type === 'text')?.text)
          return {
            body: {
              op: 'chat',
              scope,
              snapshot: sidebar.snapshot,
              question: questions.at(-1),
              previous: questions.at(-2),
              ...body,
            },
          }
        },
      }),
    [scope, sidebar.snapshot],
  )
  const chat = useChat({
    transport,
    onFinish: async ({ message, isAbort, isError }) => {
      if (isAbort || isError) return
      const part = message.parts.find((p) => p.type === 'data-route')
      if (!part || !('data' in part)) return
      const action = part.data as { route: string; question: string; ai: boolean }
      if (action.route === 'connect') go('ERP')
      if (action.route === 'intake') upload()
      if (action.route === 'operations') {
        setWorking(true)
        try {
          const data = await call({ op: 'ask', request: action.question, ai: action.ai })
          operation(data.result)
        } catch (e) {
          setError((e as Error).message)
        } finally {
          setWorking(false)
        }
      }
    },
  })
  const pending = working || ['submitted', 'streaming'].includes(chat.status)
  const part = chat.messages.at(-1)?.parts.find((p) => p.type === 'data-records')
  const result = part && 'data' in part ? (part.data as Result) : undefined
  const last = chat.messages
    .filter((m) => m.role === 'user')
    .at(-1)
    ?.parts.find((p) => p.type === 'text')?.text
  const demo = props.northline
  async function demoAction(action: string) {
    setError('')
    try {
      await call({ op: 'northline', action, ai })
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const connected = !!sidebar.snapshot
  const empty = !connected && !state.orders.length
  const risk = sidebar.sources.find((t) => t.label === 'Stock risk')
  const main = sidebar.sources.find((t) => t.id === sidebar.design?.focus) ?? sidebar.sources[0]
  const prompts = connected
    ? [
        risk ? 'Show orders with zero stock' : 'List ' + label(main.label).toLowerCase(),
        main.columns.includes('status')
          ? 'Show ' + label(main.label).toLowerCase() + ' by status'
          : 'Count ' + label(main.label).toLowerCase(),
        ...(sidebar.sources.some((t) => t.label.includes('Orders') && t.columns.includes('customer'))
          ? ['Orders by customer']
          : []),
      ]
    : ['Show overdue returns', 'Orders by customer', 'Review backlog']
  async function submit(q: string) {
    if (!q.trim() || pending) return
    setError('')
    chat.clearError()
    setText('')
    await chat.sendMessage({ text: q.trim() }, { body: { ai } })
  }
  async function save(r: Result) {
    const id = 'view-' + crypto.randomUUID(),
      p = r.plan
    const item = {
      id,
      source: r.source,
      group: 'Digital twin',
      label: (label(r.label) + (p.value || p.search ? ' · ' + (p.value || p.search) : '')).slice(0, 36),
      icon: 'Grid',
      field: p.field,
      value: p.value || p.search,
    }
    try {
      await call({ op: 'sidebar', items: [...sidebar.items, item] })
      go(id)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <div className={s.home}>
      <section className={s.hero}>
        <div className={s.scene} aria-hidden>
          <Station index={1} working={pending} />
          <Station index={2} working={pending} />
        </div>
        <div className={s.intro}>
          <div className={s.eyebrow}>
            <i />
            {sidebar.demo
              ? 'Northline preview'
              : connected
                ? 'ERP snapshot'
                : scope === 'sample'
                  ? 'Sample workspace'
                  : 'Company workspace'}
            {sidebar.at ? ' · ' + when(sidebar.at) : ''}
          </div>
          <h1>{sidebar.demo ? 'Northline 7.4' : empty ? 'Build your digital twin' : state.company}</h1>
          <p>
            {empty
              ? 'Connect a legacy ERP or bring in orders to start.'
              : connected
                ? (sidebar.design?.factory
                    ? 'Workspace built by Factory Droid'
                    : 'Workspace built with local rules') +
                  ' · ' +
                  sidebar.sources.length +
                  ' linked lists'
                : 'Ask about orders, stock and returns. Delegate work to your team.'}
          </p>
        </div>
        <form
          className={s.composer}
          onSubmit={(e) => {
            e.preventDefault()
            void submit(text)
          }}
        >
          <div>
            <Sparkles />
            <input
              id="twin-question"
              aria-label="Ask your twin"
              placeholder={connected ? 'Ask about your ERP records…' : 'Ask your twin or assign work…'}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={1200}
            />
            <button aria-label="Send request" className="primary" disabled={pending || !text.trim()}>
              {pending ? <LoaderCircle className="spin" /> : <ArrowUp />}
            </button>
          </div>
          <div>
            <button
              type="button"
              disabled={!factory || pending}
              onClick={() => {
                chat.setMessages([])
                sessionStorage.setItem('twin-mode-' + scope, ai ? 'local' : 'ai')
                setAI(!ai)
              }}
              aria-pressed={ai}
            >
              {ai ? 'Factory Droid' : 'Local rules'}
            </button>
            <small>
              {ai
                ? 'Sends questions, fields and counts to Factory · Usage may cost money'
                : 'Processed on this device'}
            </small>
          </div>
        </form>
        <div className={s.chips}>
          {empty ? (
            <>
              <button className="primary" onClick={() => go('ERP')}>
                <Cable />
                Connect your ERP
              </button>
              <button onClick={upload}>
                <FileUp />
                Import orders
              </button>
            </>
          ) : (
            prompts.map((q) => (
              <button key={q} disabled={pending} onClick={() => submit(q)}>
                {q}
                <ArrowRight />
              </button>
            ))
          )}
        </div>
      </section>
      {demo && demo.phase !== 'ready' && (
        <div className={s.progress} role="status">
          {!demo.error && <LoaderCircle className="spin" />}
          <span>{demo.error || demo.progress || 'Building the demo…'}</span>
          <button onClick={() => demoAction('stop')}>{demo.error ? 'Dismiss' : 'Stop'}</button>
        </div>
      )}
      {sidebar.design?.fallback && (
        <div role="status" className={s.progress}>
          Factory couldn’t finish the layout. Relay built this view with local rules.
        </div>
      )}
      {(pending || error || chat.error) && (
        <div role="status" className={s.card}>
          {pending ? (
            <>
              <LoaderCircle className="spin" /> Checking records…
            </>
          ) : (
            error || chat.error?.message
          )}
        </div>
      )}
      {result && !pending && (
        <section className={s.card} aria-live="polite">
          <h2>
            {last}
            <button
              className="plain icon"
              aria-label="Clear answer"
              onClick={() => chat.setMessages([])}
            >
              <X />
            </button>
          </h2>
          <p>
            {result.count} matching records · {result.label}
            {result.plan.groupBy ? ' by ' + label(result.plan.groupBy) : ''}
            {result.plan.field ? ' · ' + label(result.plan.field) + ' = ' + result.plan.value : ''}
            {result.plan.search ? ' · Contains “' + result.plan.search + '”' : ''} ·{' '}
            {result.factory ? 'Factory Droid' : 'Local query'} · Board #{result.task}
          </p>
          {result.rows.length > 0 && (
            <div className={s.scroll}>
              <table>
                <thead>
                  <tr>
                    {result.columns.map((k) => (
                      <th key={k}>{label(k)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((r, i) => (
                    <tr key={i}>
                      {result.columns.map((k) => (
                        <td key={k} data-name={label(k)}>
                          {r[k]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className={s.chips}>
            {result.total > 10 && <small>First 10 of {result.total}</small>}
            <button onClick={() => go(routes[result.source] ?? result.source)}>
              Open source <ArrowUpRight />
            </button>
            {!result.plan.groupBy && !(result.plan.search && result.plan.field) && (
              <button disabled={props.busy} onClick={() => save(result)}>
                <Plus />
                Save as module
              </button>
            )}
          </div>
        </section>
      )}
      <Review key={props.intake?.id} {...props} />
      {!empty && (
        <>
          <div className={s.heading}>
            <h2>{connected ? 'ERP overview' : 'Overview'}</h2>
            <span />
            {scope === 'sample' && (!connected || sidebar.demo) ? (
              <button
                className={sidebar.demo ? '' : 'primary'}
                disabled={props.busy || demo?.phase === 'scanning'}
                onClick={() => demoAction(demo ? 'stop' : 'start')}
              >
                <Layers />
                {demo ? 'End demo' : 'Build demo twin'}
              </button>
            ) : (
              <button onClick={() => go('ERP')}>
                <Cable />
                {connected ? 'Manage connection' : 'Connect an ERP'}
              </button>
            )}
            {!sidebar.demo && (
              <button onClick={upload}>
                <FileUp />
                Import orders
              </button>
            )}
          </div>
          <Overview {...props} />
        </>
      )}
    </div>
  )
}
