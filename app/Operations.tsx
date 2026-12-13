'use client'

import { useRef, useState } from 'react'
import {
  ArrowUp,
  ArrowLeft,
  ArrowRight,
  Sparkles,
  ChevronRight,
  ChevronDown,
  Check,
  Clock3,
  Boxes,
  Truck,
  Copy,
  CircleAlert,
  ArrowUpRight,
  LoaderCircle,
  GitBranch,
  ClipboardCheck,
  MessagesSquare,
  Inbox,
  FlaskConical,
  Plus,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react'
import { type Workspace, type Operation, type Command, type QueueName, when, open } from './records'
import s from './Operations.module.css'
import { Station } from './Floor'

type Props = {
  initialRequest?: string
  state: Workspace
  sample: boolean
  factory: boolean
  call: (command: Command) => Promise<any>
  focusCase: (n: number) => void
  go: (screen: 'Workflow' | 'Orders' | 'Replacements' | 'Inventory') => void
  importOrders: () => void
}
const names: Record<string, string> = {
  operations: 'Operations',
  support: 'Support',
  inventory: 'Inventory',
  finance: 'Finance',
  shipping: 'Shipping',
  owner: 'You',
  engineering: 'Engineering',
  audit: 'QA',
}
const queueNames: Record<QueueName, string> = {
  inventory: 'Stock requests',
  overdue: 'Return reminders',
  shipping: 'Pick list',
}
const labels = {
  review: 'Needs approval',
  running: 'Working',
  done: 'Complete',
  dismissed: 'Dismissed',
  approved: 'Approved',
  failed: 'Interrupted',
}
const terms = (rule: Workspace['rule']) =>
  rule.shipOn === 'receipt'
    ? 'Return first'
    : (rule.limit === null ? 'No cap' : '$' + rule.limit + ' cap') + ' · ' + rule.returnDays + ' days'
const plural = (n: number, noun: string) => n + ' ' + noun + (n === 1 ? '' : 's')

const departments = ['support', 'inventory', 'shipping', 'finance']
const prompts: Record<string, string> = {
  inventory: 'Which replacements are blocked by stock? Prepare replenishment requests.',
  overdue: 'Draft reminders for overdue returns.',
  shipping: 'Prepare a pick list for all cases ready to ship.',
  brief: 'What needs attention today?',
  policy: 'Simulate a $250 cap and a 30-day return window.',
}

function Team({ state, choose }: { state: Workspace; choose: (id: string) => void }) {
  const q = state.queues
  const details = [
    plural(state.cases.filter(open).length, 'open case'),
    plural(q.inventory.length, 'stock hold'),
    q.shipping.length + ' ready to ship',
    q.overdue.length + ' overdue',
  ]
  return (
    <div className={s.team}>
      {departments.map((id, i) => {
        const working = state.requests.some(
          (r) =>
            r.status === 'running' &&
            r.steps.some((step) => step.who === id && step.state === 'claimed'),
        )
        return (
          <button
            key={id}
            onClick={() => choose(id)}
            className={s.agent}
            aria-label={'Inspect ' + names[id]}
          >
            <Station index={i} working={working} />
            <span className={s.agentText}>
              <em>0{i + 1}</em>
              <span>
                <strong>{names[id]}</strong>
                <small>{working ? 'Working…' : details[i]}</small>
              </span>
              <ArrowUpRight />
            </span>
          </button>
        )
      })}
    </div>
  )
}
function CopyDraft({ text }: { text: string }) {
  const [label, setLabel] = useState('Copy draft')
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setLabel('Copied')
        } catch {
          setLabel('Select the text to copy')
        }
      }}
    >
      <Copy />
      {label}
    </button>
  )
}
function Simulation({
  run,
  ask,
  draft,
  blocked,
  disabled,
}: {
  run: Operation
  ask: (q: string) => void
  draft: () => void
  blocked: boolean
  disabled: boolean
}) {
  const { baseline, rule, current, next, alternative } = run.simulation!
  return (
    <>
      <div className={s.compare}>
        <div>
          <small>Scenario</small>
          <small>Eligible</small>
          <small>Reservable</small>
        </div>
        <div>
          <span>
            Current <small>{terms(baseline)}</small>
          </span>
          <b>
            {current.eligible} / {current.orders}
          </b>
          <b>{current.available}</b>
        </div>
        <div>
          <span>
            Proposed <small>{terms(rule)}</small>
          </span>
          <b>
            {next.eligible} / {next.orders}
          </b>
          <b>{next.available}</b>
        </div>
      </div>
      <details className={s.checks}>
        <summary>
          {next.checks.filter((c) => c[1]).length} of {next.checks.length} checks passed · No stock
          reserved
        </summary>
        {next.checks.map(([label, ok]) => (
          <p key={label}>
            {ok ? <Check /> : <CircleAlert />}
            {label}
          </p>
        ))}
      </details>
      {alternative && (
        <p className={s.notice}>
          The next price threshold is <b>${alternative.limit}</b>. That would qualify{' '}
          {alternative.eligible} orders with stock for {alternative.available}.
        </p>
      )}
      <div className={s.row}>
        {alternative && (
          <button
            onClick={() => ask('What if the cap were $' + alternative.limit + '?')}
            disabled={disabled}
          >
            <FlaskConical />
            Try ${alternative.limit}
          </button>
        )}
        <button className="primary" disabled={disabled || (!blocked && !next.passed)} onClick={draft}>
          <GitBranch />
          {blocked ? 'View existing workflow' : 'Create policy draft'}
        </button>
      </div>
    </>
  )
}
function Timeline({ run }: { run: Operation }) {
  return (
    <section className={s.panel}>
      <div className={s.panelHead}>
        <h3>Board activity</h3>
        <small>{run.thread ? 'Thread #' + run.thread : 'Connecting…'}</small>
      </div>
      <div className={s.timeline} aria-live="polite">
        {run.steps.map((step) => (
          <details key={step.id} className={s.step}>
            <summary>
              <span className={s.marker} data-state={step.state}>
                {step.state === 'claimed' ? (
                  <LoaderCircle className="spin" />
                ) : step.state === 'completed' ? (
                  <Check />
                ) : step.state === 'blocked' ? (
                  <Clock3 />
                ) : (
                  <X />
                )}
              </span>
              <span>
                <b>{names[step.who]}</b>
                {step.droid && <em>Droid</em>}
                <small>{step.result || step.progress || step.title}</small>
              </span>
              <ChevronDown />
            </summary>
            <small>
              Task #{step.id} · {step.state}
              {step.needs.length
                ? ' · After ' +
                  step.needs
                    .map((id) => names[run.steps.find((t) => t.id === id)?.who || ''])
                    .join(' + ')
                : ''}
            </small>
          </details>
        ))}
      </div>
    </section>
  )
}

export default function Operations({
  initialRequest,
  state,
  call,
  go,
  focusCase,
  factory,
  sample,
  importOrders,
}: Props) {
  const { requests, queues } = state
  const [text, setText] = useState(''),
    [selected, select] = useState(initialRequest ?? ''),
    [agent, setAgent] = useState(''),
    [pending, setPending] = useState(false),
    [error, setError] = useState('')
  const modeKey = 'relay-mode-' + (sample ? 'sample' : 'company')
  const [ai, setAI] = useState(
      factory && (sessionStorage.getItem(modeKey) ?? (sample ? 'ai' : 'local')) === 'ai',
    ),
    [showAll, setAll] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const run = requests.find((r) => r.id === selected)
  const current = run?.status === 'running'
  const parent = requests.find((r) => r.id === run?.parent)
  const attention = requests.filter((r) => r.status === 'review')
  const working = requests.filter((r) => r.status === 'running')
  const taken = new Set(state.cases.filter((c) => !c.cancelled).map((c) => c.ref))
  const order = state.orders.find((o) => !taken.has(o.ref))
  const insight = requests.find(
    (r) => r.automatic && r.status === 'done' && r.revision === state.revision,
  )?.insight
  const example = order
    ? 'My ' + order.name + ' from order ' + order.ref + ' arrived damaged. Could you send a replacement?'
    : 'Replace the damaged item on order '
  const qkeys: QueueName[] = ['inventory', 'overdue', 'shipping']
  const queue = agent === 'finance' ? 'overdue' : agent === 'support' ? 'brief' : agent
  const relevant = agent ? requests.filter((r) => r.steps.some((step) => step.who === agent)) : requests
  const displayed = run?.intent === 'brief' ? qkeys : qkeys.filter((k) => k === run?.intent)
  function view(id = '', who = '') {
    select(id)
    setAgent(who)
    setText('')
    setError('')
    setAll(false)
    window.scrollTo(0, 0)
  }
  async function perform(action: () => Promise<void>) {
    if (pending) return
    setPending(true)
    setError('')
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please retry.')
    } finally {
      setPending(false)
    }
  }
  function ask(request: string, local = false) {
    if (!request.trim()) return
    void perform(async () => {
      const { result } = await call({ op: 'ask', request, parent: run?.id, ai: factory && ai && !local })
      view(result)
    })
  }
  function fill(t: string) {
    setText(t)
    input.current?.focus()
  }
  function decide(approve: boolean) {
    if (!run) return
    void perform(async () => {
      await call({ op: 'decide', id: run.id, approve })
    })
  }
  function draft() {
    if (!run?.simulation) return
    const { rule } = run.simulation
    void perform(async () => {
      if (!state.draft && !state.active)
        await call({
          op: 'fork',
          request:
            'Ship replacements before returns. Allow ' +
            rule.returnDays +
            ' days ' +
            (rule.limit === null ? 'with no cap.' : 'on items up to $' + rule.limit + '.'),
        })
      go('Workflow')
    })
  }
  const stale = run && state.revision !== run.revision
  const composer = (
    <form
      className={s.composer}
      onSubmit={(e) => {
        e.preventDefault()
        ask(text)
      }}
    >
      <div className={s.write}>
        <span className={s.promptIcon} aria-hidden>
          <svg width="22" height="22" viewBox="0 0 22 22">
            <path
              d="M3 4h4v3h3v3h3v3h-3v3H7v3H3v-3h3v-3h3v-3H6V7H3Zm10 12h7v3h-7Z"
              fill="currentColor"
            />
          </svg>
        </span>
        <textarea
          ref={input}
          aria-label="Message the operations team"
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={1600}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              if (!current) ask(text)
            }
          }}
          placeholder={
            run
              ? 'Ask a follow-up or try a different scenario…'
              : 'Paste a customer request, investigate a shortage, or test a policy…'
          }
        />
      </div>
      <div className={s.tools}>
        <button
          type="button"
          className={s.mode}
          disabled={!factory}
          aria-pressed={ai && factory}
          onClick={() => {
            sessionStorage.setItem(modeKey, ai ? 'local' : 'ai')
            setAI(!ai)
          }}
          title={
            factory
              ? 'Toggle Factory Droid for submitted requests'
              : 'Configure FACTORY_API_KEY to enable Droid'
          }
        >
          <Sparkles />
          {factory && ai ? 'Factory Droid' : 'Local rules'}
          {factory && <span />}
        </button>
        <small>
          {factory && ai
            ? 'Sends your request to Factory · Usage may cost money'
            : factory
              ? 'Runs locally'
              : 'Factory key not configured'}
        </small>
        <button
          type="submit"
          className={'primary ' + s.send}
          disabled={current || pending || !text.trim()}
          aria-label="Send request"
        >
          <span>Send</span>
          <ArrowUp />
        </button>
      </div>
    </form>
  )
  const history = (
    <div className={s.stack}>
      <section className={s.panel}>
        <div className={s.panelHead}>
          <h3>{agent ? names[agent] + ' activity' : 'Board activity'}</h3>
          <span className={s.live}>
            <i />
            {working.length ? working.length + ' running' : 'Live'}
          </span>
        </div>
        {relevant.length === 0 && <p className={s.empty}>New requests will appear here.</p>}
        {relevant.slice(0, showAll ? 20 : 4).map((r) => (
          <button className={s.recent} key={r.id} onClick={() => view(r.id)}>
            <span
              className={s.marker}
              data-state={
                r.status === 'done' || r.status === 'approved'
                  ? 'completed'
                  : r.status === 'running'
                    ? 'claimed'
                    : 'blocked'
              }
            >
              {r.status === 'running' ? (
                <LoaderCircle className="spin" />
              ) : r.status === 'done' || r.status === 'approved' ? (
                <Check />
              ) : (
                <Clock3 />
              )}
            </span>
            <span>
              <b>{r.request}</b>
              <small>
                {labels[r.status]} · {when(r.at)}
              </small>
            </span>
            <ChevronRight />
          </button>
        ))}
        {relevant.length === 1 && relevant[0].automatic && (
          <div className={s.digest}>
            {relevant[0].steps
              .filter((t) => t.who !== 'operations' && t.who !== 'audit')
              .map((t) => (
                <button key={t.id} onClick={() => view(relevant[0].id)}>
                  <Check />
                  <b>{names[t.who]}</b> {t.result?.split('.')[0] || t.title}
                </button>
              ))}
          </div>
        )}
        {relevant.length > 4 && (
          <button className={s.more} onClick={() => setAll(!showAll)}>
            {showAll ? 'Show less' : 'Show recent requests'}
          </button>
        )}
      </section>
      {insight && (!agent || agent === 'finance') && (
        <button className={s.insight} onClick={() => ask('Simulate a $' + insight.limit + ' cap', true)}>
          <span>
            <FlaskConical />
            Digital twin
          </span>
          <strong>
            A ${insight.limit} cap would cover {insight.additional} more orders.
          </strong>
          <small>Current stock could support {insight.available} more at once.</small>
          <b>
            See the simulation <ArrowRight />
          </b>
        </button>
      )}
    </div>
  )
  const inbox = [
    {
      key: 'inventory',
      icon: Boxes,
      title: plural(queues.inventory.length, 'case') + ' waiting for stock',
      detail:
        queues.inventory[0]?.title +
        ' · ' +
        (queues.inventory.some((v) => v.canReserve) ? 'Stock available' : 'Review replenishment'),
      action: 'Review stock',
    },
    {
      key: 'overdue',
      icon: Clock3,
      title: plural(queues.overdue.length, 'overdue return'),
      detail: 'Finance · Review follow-up drafts',
      action: 'View drafts',
    },
    {
      key: 'shipping',
      icon: Truck,
      title: plural(queues.shipping.length, 'case') + ' ready to ship',
      detail: 'Shipping · Pick list prepared',
      action: 'View pick list',
    },
  ] as const
  const items = inbox.filter(
    (i) => queues[i.key].length && (!agent || queue === i.key || agent === 'support'),
  )
  return (
    <div className={s.workspace}>
      {(run || agent) && (
        <button className={'plain ' + s.back} onClick={() => view()}>
          <ArrowLeft />
          Operations
        </button>
      )}
      <div className={s.head}>
        <h1>{run ? 'Request details' : agent ? names[agent] : 'Operations floor'}</h1>
        {run ? (
          <button onClick={() => view()}>
            <Plus />
            New request
          </button>
        ) : (
          <button onClick={importOrders}>
            <Upload />
            Import orders
          </button>
        )}
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {run ? (
        <div className={s.columns}>
          <div className={s.stack}>
            <section className={s.panel}>
              <div className={s.request}>
                {parent && (
                  <button className="plain link" onClick={() => view(parent.id)}>
                    <ArrowLeft />
                    Previous request
                  </button>
                )}
                <small>
                  {run.automatic ? 'Scheduled review' : run.ai ? 'Factory Droid' : 'Local rules'} ·{' '}
                  {when(run.at)}
                </small>
                <h2>{run.request}</h2>
              </div>
              <div className={s.body} aria-live="polite">
                <b className={s.status} data-status={run.status}>
                  {current && <LoaderCircle className="spin" />}
                  {labels[run.status]}
                </b>
                {run.fallback && (
                  <p className={s.notice}>
                    Factory couldn’t complete every step. Relay used local checks where needed.
                  </p>
                )}
                {run.syncError && (
                  <p className={s.notice}>
                    The decision was saved. Board could not sync the final status.
                  </p>
                )}
                {run.title && (
                  <div>
                    <strong>{run.customer}</strong>
                    <p>{run.title}</p>
                    <small>
                      {run.terms} · {run.free} available at review
                    </small>
                  </div>
                )}
                {run.action?.reason && run.action.reason !== run.request && (
                  <p className={s.quote}>{run.action.reason}</p>
                )}
                <p className={s.answer}>
                  {run.answer || run.steps.at(-1)?.title || 'Waiting for Board…'}
                </p>
                {run.steps
                  .filter((t) => t.advice)
                  .map((t) => (
                    <p key={t.id} className={s.advice}>
                      <b>{names[t.who]}</b> {t.advice}
                    </p>
                  ))}
                {stale && (run.status === 'review' || run.simulation) && (
                  <p className={s.notice}>
                    Records changed since this review. Run it again for current figures.
                  </p>
                )}
                {run.simulation && !current && (
                  <Simulation
                    run={run}
                    ask={(q) => ask(q, true)}
                    draft={draft}
                    disabled={pending || !!stale}
                    blocked={!!(state.active || state.draft)}
                  />
                )}
                <div className={s.row}>
                  {run.status === 'review' && (
                    <>
                      {!stale && (
                        <button className="primary" disabled={pending} onClick={() => decide(true)}>
                          <Check />
                          {run.action?.op === 'start'
                            ? 'Approve replacement'
                            : run.action?.op === 'reserve'
                              ? 'Reserve unit'
                              : run.action?.op === 'receive'
                                ? 'Confirm receipt'
                                : 'Confirm shipment'}
                        </button>
                      )}
                      <button disabled={pending} onClick={() => decide(false)}>
                        Dismiss
                      </button>
                    </>
                  )}
                  {((stale && (run.simulation || run.status === 'review')) ||
                    run.status === 'failed' ||
                    run.fallback) && (
                    <button disabled={pending} onClick={() => ask(run.request)}>
                      <RotateCcw />
                      Run again
                    </button>
                  )}
                  {run.insight && !stale && (
                    <button onClick={() => ask('Simulate a $' + run.insight!.limit + ' cap', true)}>
                      <FlaskConical />
                      Test ${run.insight.limit} cap
                    </button>
                  )}
                  {run.caseNumber && (
                    <button onClick={() => focusCase(run.caseNumber!)}>
                      View RMA-{run.caseNumber}
                      <ArrowUpRight />
                    </button>
                  )}
                  {run.intent === 'clarify' && (
                    <button onClick={() => go('Orders')}>
                      View orders
                      <ArrowRight />
                    </button>
                  )}
                </div>
              </div>
            </section>
            {displayed.map((k) => (
              <section key={k} className={s.panel}>
                <div className={s.panelHead}>
                  <h3>{queueNames[k]}</h3>
                  <small>Current · {queues[k].length}</small>
                </div>
                {!queues[k].length && <p className={s.empty}>Nothing pending.</p>}
                {queues[k].map((item) => (
                  <div key={item.num} className={s.queue}>
                    <b>
                      RMA-{item.num} · {item.title}
                    </b>
                    <small>{item.detail}</small>
                    {item.draft && <p>{item.draft}</p>}
                    <div className={s.row}>
                      {item.canReserve && (
                        <button onClick={() => ask('Reserve a unit for RMA-' + item.num, true)}>
                          Review reservation
                        </button>
                      )}
                      {item.draft && <CopyDraft text={item.draft} />}
                      <button onClick={() => focusCase(item.num)}>
                        View case
                        <ArrowUpRight />
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            ))}
            {composer}
          </div>
          <Timeline run={run} />
        </div>
      ) : (
        <>
          {!agent ? (
            <Team state={state} choose={(id) => view('', id)} />
          ) : (
            <div className={s.profile}>
              <Station
                index={departments.indexOf(agent)}
                working={relevant.some((r) => r.status === 'running')}
              />
              <div>
                <h2>
                  {
                    (
                      {
                        support: 'Order matching & case intake',
                        inventory: 'Stock & replenishment',
                        shipping: 'Fulfillment & dispatch',
                        finance: 'Returns & policy review',
                      } as Record<string, string>
                    )[agent]
                  }
                </h2>
                <p>
                  {
                    (
                      {
                        support: 'Find an order and prepare a replacement from a customer message.',
                        inventory: 'Identify shortages and reserve newly available items.',
                        shipping: 'Prepare pick lists and confirm shipments with a tracking reference.',
                        finance: 'Review overdue returns and evaluate price caps and return windows.',
                      } as Record<string, string>
                    )[agent]
                  }
                </p>
              </div>
            </div>
          )}
          {composer}
          <div className={s.suggestions}>
            <button onClick={() => fill(example)}>
              <MessagesSquare />
              Replace an item
            </button>
            {agent && agent !== 'support' && (
              <button onClick={() => fill(prompts[queue])}>
                <ClipboardCheck />
                {queueNames[queue as QueueName]}
              </button>
            )}
            <button onClick={() => fill(prompts.brief)}>
              <ClipboardCheck />
              Review backlog
            </button>
            <button onClick={() => fill(prompts.policy)}>
              <FlaskConical />
              Simulate a policy
            </button>
          </div>

          <div className={s.columns}>
            <section className={s.panel}>
              <div className={s.panelHead}>
                <h3>Needs attention</h3>
                <span className={s.count}>
                  {items.length + attention.length + (state.draft ? 1 : 0)}
                </span>
              </div>
              {attention.map((r) => (
                <button className={s.item} key={r.id} onClick={() => view(r.id)}>
                  <span className={s.icon}>
                    <ClipboardCheck />
                  </span>
                  <span>
                    <strong>{r.title}</strong>
                    <small>
                      {r.revision === state.revision ? r.answer : 'Records changed · Refresh proposal'}
                    </small>
                  </span>
                  <b>Review</b>
                  <ChevronRight />
                </button>
              ))}
              {state.draft != null && (
                <button className={s.item} onClick={() => go('Workflow')}>
                  <span className={s.icon}>
                    <GitBranch />
                  </span>
                  <span>
                    <strong>Policy draft</strong>
                    <small>Review the proposed replacement policy</small>
                  </span>
                  <b>Open workflow</b>
                  <ChevronRight />
                </button>
              )}
              {items.map(({ key, icon: Icon, title, detail, action }) => (
                <button
                  key={key}
                  className={s.item}
                  onClick={() => ask(prompts[key], true)}
                  disabled={pending}
                >
                  <span className={s.icon} data-kind={key}>
                    <Icon />
                  </span>
                  <span>
                    <strong>{title}</strong>
                    <small>{detail}</small>
                  </span>
                  <b>{action}</b>
                  <ChevronRight />
                </button>
              ))}
              {!items.length && !attention.length && !state.draft && (
                <div className={s.empty}>
                  <Inbox />
                  {state.orders.length
                    ? 'No outstanding decisions.'
                    : 'Import orders to start monitoring this workspace.'}
                </div>
              )}
            </section>
            {history}
          </div>
          <button className={s.policy} onClick={() => ask(prompts.policy, true)}>
            <GitBranch />
            Active policy · {terms(state.rule)}{' '}
            <b>
              Compare a scenario <ArrowRight />
            </b>
          </button>
        </>
      )}
    </div>
  )
}
