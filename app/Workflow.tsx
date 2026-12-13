'use client'

import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronRight,
  GitBranch,
  Headset,
  Landmark,
  LoaderCircle,
  RotateCcw,
  ShieldCheck,
  TriangleAlert,
  Truck,
  Warehouse,
  X,
} from 'lucide-react'
import s from './Workflow.module.css'

type Props = { state: any; factory: boolean; call: (data: Record<string, unknown>) => Promise<any> }
const names: Record<string, string> = {
  support: 'Support',
  inventory: 'Inventory',
  shipping: 'Shipping',
  finance: 'Finance',
  factory: 'Factory Droid',
  audit: 'Audit',
  owner: 'Owner',
}
const divisions = ['support', 'inventory', 'shipping', 'finance']
const fallback = [Headset, Warehouse, Truck, Landmark]
const sample =
  'Ship replacements before customers return the original item. Allow 30 days for returns on items up to $250.'
const usd = (v: number) =>
  v.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })
const windowLabel = (d: number) => (d === 1 ? '1 day' : d + ' days')
const terms = (p: any) =>
  p?.shipOn === 'request'
    ? 'Ship first · ' + windowLabel(p.returnDays) + ' · ' + (p.limit ? usd(p.limit) + ' cap' : 'No cap')
    : 'Receive the original before shipping'

function Departments({ policy, run }: { policy: any; run: any }) {
  const [models, setModels] = useState(false)
  const [focus, select] = useState(-1)
  useEffect(() => {
    const script = document.createElement('script')
    script.src = '/department-models.js'
    script.onload = () => setModels(!document.body.classList.contains('noGL'))
    document.body.appendChild(script)
    return () => {
      script.onload = null
      script.remove()
    }
  }, [])
  const early = policy.shipOn === 'request'
  const caption = [
    'Open case',
    early ? 'Reserve stock' : 'Check stock',
    early ? 'Ship if eligible' : 'Wait for return',
    early ? 'Review after ' + windowLabel(policy.returnDays) : 'No advance',
  ]
  const detail = [
    'Record the order and reason for replacement. Each order can have only one active case.',
    'Reserve one unit when the case becomes eligible. Dispatch requires a reservation.',
    early
      ? policy.limit
        ? 'Items above ' +
          usd(policy.limit) +
          ' must be returned first. Items up to this price can ship as soon as stock is reserved.'
        : 'All prices qualify for advance shipment when stock is reserved.'
      : 'Record the original item’s receipt before shipping a replacement.',
    early
      ? 'Flag unreturned items for manual review ' +
        windowLabel(policy.returnDays) +
        ' after dispatch. Customers are never charged automatically.'
      : 'The original has already been received when a replacement ships.',
  ]
  const selected = run?.tasks?.find((task: any) => task.who === divisions[focus])
  return (
    <>
      <div className={s.scene}>
        {divisions.map((who, i) => {
          const Icon = fallback[i]
          return (
            <button
              key={who}
              className={s.station}
              aria-expanded={focus === i}
              onClick={() => select(focus === i ? -1 : i)}
            >
              <span className={s.figure}>
                <canvas
                  aria-hidden="true"
                  className={'mini' + i}
                  width={600}
                  height={492}
                  style={{ visibility: models ? 'visible' : 'hidden' }}
                />
                {!models && <Icon size={36} strokeWidth={1.5} />}
              </span>
              <strong>{names[who]}</strong>
              <span>{caption[i]}</span>
              {i < 3 && (
                <span aria-hidden="true" className={s.connector}>
                  <ChevronRight size={15} />
                </span>
              )}
            </button>
          )
        })}
      </div>
      {focus >= 0 && (
        <div className={s.inspector}>
          <div>
            <strong>{names[divisions[focus]]}</strong>
            <p>{detail[focus]}</p>
            {selected && <p>Board · {selected.result || selected.title}</p>}
          </div>
          <button onClick={() => select(-1)} aria-label="Close station details">
            <X size={15} />
          </button>
        </div>
      )}
    </>
  )
}

function Board({ run }: { run: any }) {
  return (
    <section className={s.card}>
      <div className={s.head}>
        <h3>Board handoffs</h3>
        <span className={s.sub}>{run.tasks.length} tasks</span>
      </div>
      <div className={s.thread}>
        {run.tasks.map((task: any, i: number) => {
          const done = task.state === 'completed',
            held = task.state === 'blocked'
          const notes = task.notes || []
          return (
            <details key={task.id} className={s.task}>
              <summary>
                <span className={done ? s.dot : held ? s.blocked : s.open}>
                  {done ? <Check size={13} /> : i + 1}
                </span>
                <span>
                  <strong>{names[task.who] || task.who}</strong>
                  <span>{task.title}</span>
                </span>
                <span className={held ? s.wait : s.sub}>
                  {held ? 'Blocked' : done ? 'Done' : task.state}
                </span>
                <ChevronRight size={15} />
              </summary>
              <div className={s.notes}>
                <div className={s.sub}>
                  {task.claimed ? 'Claimed' : 'Unclaimed'}
                  {task.needs?.length > 0
                    ? ' · Follows ' +
                      task.needs
                        .map((id: string) => names[run.tasks.find((x: any) => x.id === id)?.who])
                        .filter(Boolean)
                        .join(', ')
                    : ''}
                </div>
                {notes.map((n: any, k: number) => (
                  <p key={k}>
                    <b>{n.by}</b> {n.text}
                  </p>
                ))}
                {task.result && !notes.some((n: any) => n.text === task.result) && <p>{task.result}</p>}
              </div>
            </details>
          )
        })}
      </div>
    </section>
  )
}

function Report({ run, stale }: { run: any; stale: boolean }) {
  const r = run.report
  return (
    <div className={s.stack}>
      <h3>{run.artifact?.source || 'Generated policy'}</h3>
      <p>{run.artifact?.instruction}</p>
      {r && (
        <>
          <div className={s.stats}>
            <div>
              Eligible lines
              <b>
                {r.eligible} / {r.orders}
              </b>
            </div>
            <div>
              Reservable<b>{r.available}</b>
            </div>
            <div>
              Eligible value<b>{usd(r.cents / 100)}</b>
            </div>
          </div>
          <details className={s.checks} open={!r.passed}>
            <summary>
              <ShieldCheck size={16} />
              {r.checks.filter((v: any) => v[1]).length} of {r.checks.length} checks passed
              <ChevronRight size={16} />
            </summary>
            <p>
              Based on unused order lines and available stock at the time of the check. No stock was
              reserved.
            </p>
            {r.checks.map(([label, ok]: [string, boolean]) => (
              <div key={label}>
                {ok ? <Check size={15} /> : <X size={15} color="#b54221" />}
                {label}
              </div>
            ))}
          </details>
          {(stale || !r.passed) && (
            <div className={s.warning}>
              {stale
                ? 'Records changed since verification. Discard this draft and rebuild it against the latest orders.'
                : 'Checks failed. Discard the draft and review the terms and available orders.'}
            </div>
          )}
        </>
      )}
      <details className={s.checks}>
        <summary>
          Policy JSON
          <ChevronRight size={16} />
        </summary>
        <pre>{JSON.stringify(run.artifact?.rule, null, 2)}</pre>
      </details>
    </div>
  )
}

export default function Workflow({ state, factory, call }: Props) {
  const run = state.draft || state.active
  const [showCurrent, setCurrent] = useState(false)
  const [request, setRequest] = useState(sample)
  const [days, setDays] = useState('30')
  const [limit, setLimit] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState('')
  const [success, setSuccess] = useState('')
  const stage = run?.stage || 'idle'
  const draft = !!state.draft
  const stale = draft && run.report && run.report.rev !== state.revision
  const decision = stage === 'decision',
    retry = stage === 'failed'
  const spec = run?.artifact?.rule || run?.expected || run?.spec
  useEffect(() => {
    setDays(String(spec?.returnDays || 30))
    setLimit(spec?.limit == null ? '' : String(spec.limit))
    setConfirm('')
    setCurrent(false)
  }, [run?.id, stage, spec?.returnDays, spec?.limit])
  const proposed =
    decision && spec
      ? { ...spec, returnDays: Number(days) || spec.returnDays, limit: limit ? Number(limit) : null }
      : spec
  const disabled = !!busy
  const preview = draft && !showCurrent && proposed
  const policy = preview || state.rule
  const busyLabel: Record<string, string> = {
    fork: 'Creating Board tasks…',
    build: 'Generating and checking the policy…',
    rollback: 'Restoring the previous policy…',
    discard: 'Discarding draft…',
    approve: 'Activating policy…',
    state: 'Refreshing…',
  }
  async function act(op: string) {
    if (busy) return
    setBusy(op)
    setError('')
    setSuccess('')
    try {
      const res = await call({
        op,
        revision: state.revision,
        ...(run ? { id: run.id } : {}),
        ...(op === 'fork'
          ? { request: request.trim() }
          : op === 'build'
            ? { days: Number(days), limit: limit === '' ? null : Number(limit) }
            : {}),
      })
      if (res?.error) throw new Error(res.error)
      setConfirm('')
      setCurrent(false)
      if (op === 'discard') setSuccess('Draft discarded. The active policy is unchanged.')
      if (op === 'rollback') setSuccess('Previous policy restored. Open cases keep their terms.')
      if (op === 'approve') setSuccess('Policy activated for new cases.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save this change. Please retry.')
    } finally {
      setBusy('')
    }
  }
  const review = stage === 'review',
    active = !!state.active && !draft
  const actions: Record<string, string> = {
    discard: 'Discard draft',
    rollback: 'Roll back policy',
    approve: 'Approve & activate',
  }
  return (
    <div className={s.wrap}>
      <div className={s.map}>
        <div className={s.mapHead}>
          <div>
            <h3>Replacement policy</h3>
            <p>{terms(policy)}</p>
          </div>
          {draft ? (
            <div className={s.toggle}>
              {['Current', 'Draft'].map((item, i) => (
                <button
                  key={item}
                  aria-pressed={i === 0 ? showCurrent : !showCurrent}
                  onClick={() => setCurrent(i === 0)}
                >
                  {item}
                </button>
              ))}
            </div>
          ) : (
            <span className={s.live}>Active</span>
          )}
        </div>
        <Departments policy={policy} run={run} />
        <div className={s.systems}>
          <span>
            <i />
            Vercel Board · Local
          </span>
          <span>
            <i className={!factory ? s.off : undefined} />
            Factory · {factory ? 'Key configured' : 'Key required'}
          </span>
        </div>
      </div>
      <div className={s.lower}>
        <section className={s.card}>
          <div className={s.stack}>
            {error && (
              <div role="alert" className={s.warning}>
                {error}
                <button disabled={disabled} onClick={() => act('state')}>
                  Refresh
                </button>
              </div>
            )}
            {success && (
              <div role="status" className={s.success}>
                {success}
              </div>
            )}
            {busy && (
              <div role="status" className={s.busy}>
                <LoaderCircle size={16} />
                {busyLabel[busy]}
              </div>
            )}
            {!run && (
              <form
                className={s.stack}
                onSubmit={(e) => {
                  e.preventDefault()
                  act('fork')
                }}
              >
                <h3>Propose a change</h3>
                <p>
                  Describe when to ship a replacement before a return. Set an optional price cap and
                  return window.
                </p>
                <textarea
                  rows={4}
                  maxLength={400}
                  value={request}
                  required
                  disabled={disabled}
                  aria-label="Policy change request"
                  onChange={(e) => setRequest(e.target.value)}
                />
                <div className={s.actions}>
                  <button type="submit" className="primary" disabled={disabled || !request.trim()}>
                    <GitBranch size={16} />
                    Create draft
                  </button>
                  <span className={s.sub}>{request.length} / 400</span>
                </div>
              </form>
            )}
            {draft && (
              <>
                <h3>
                  {decision
                    ? 'Finance needs your decision'
                    : retry
                      ? 'Generation failed'
                      : review
                        ? 'Review draft'
                        : 'Draft in progress'}
                </h3>
                <blockquote>{run.request}</blockquote>
              </>
            )}
            {(decision || retry) && (
              <form
                className={s.stack}
                onSubmit={(e) => {
                  e.preventDefault()
                  act('build')
                }}
              >
                {retry && (
                  <p>
                    Factory did not produce a verified module. Retry with these terms or discard the
                    draft to change them.
                  </p>
                )}
                <div className={s.fields}>
                  <label>
                    Return window (days)
                    <input
                      value={days}
                      type="number"
                      min={1}
                      max={90}
                      required
                      step={1}
                      onChange={(e) => setDays(e.target.value)}
                      disabled={disabled || retry}
                    />
                  </label>
                  <label>
                    Price cap (USD)
                    <input
                      value={limit}
                      type="number"
                      placeholder="No cap"
                      min={1}
                      max={100000}
                      step={1}
                      onChange={(e) => setLimit(e.target.value)}
                      disabled={disabled || retry}
                    />
                  </label>
                </div>
                <p>
                  Late returns go to manual review. Factory receives your request and terms. Order
                  records stay local.
                </p>
                {!confirm && (
                  <div className={s.actions}>
                    <button type="submit" className="primary" disabled={disabled || !factory}>
                      {retry ? 'Retry build' : 'Build & verify'}
                      <ArrowRight size={16} />
                    </button>
                  </div>
                )}
              </form>
            )}
            {!factory && (!run || decision || retry) && (
              <div className={s.warning}>
                To build a policy, configure FACTORY_API_KEY on the server and refresh.
              </div>
            )}
            {stage === 'building' && (
              <button disabled={disabled} onClick={() => act('state')}>
                Refresh status
              </button>
            )}
            {active && (
              <p>This policy applies to new cases. Existing cases keep their original terms.</p>
            )}
            {(active || review) && <Report run={run} stale={!!stale} />}
            {confirm ? (
              <div className={s.confirm}>
                <strong>{actions[confirm]}?</strong>
                <p>
                  {confirm === 'discard'
                    ? 'This closes the Board tasks and removes this draft. The active policy stays in place.'
                    : confirm === 'rollback'
                      ? 'Restore the previous policy for new cases. Existing cases keep their terms.'
                      : 'Use this policy for new cases. Existing cases keep their terms. This does not dispatch any shipments.'}
                </p>
                <div className={s.actions}>
                  <button
                    disabled={disabled || (confirm === 'approve' && !!stale)}
                    className={confirm === 'approve' ? 'primary' : s.danger}
                    onClick={() => act(confirm)}
                  >
                    Confirm
                  </button>
                  <button disabled={disabled} onClick={() => setConfirm('')}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              run &&
              stage !== 'building' && (
                <div className={s.actions}>
                  {review && (
                    <button
                      className="primary"
                      disabled={disabled || !run.report?.passed || !!stale}
                      onClick={() => setConfirm('approve')}
                    >
                      <Check size={16} />
                      Approve & activate
                    </button>
                  )}
                  {draft && (
                    <button disabled={disabled} onClick={() => setConfirm('discard')}>
                      Discard draft
                    </button>
                  )}
                  {active && (
                    <button disabled={disabled} onClick={() => setConfirm('rollback')}>
                      <RotateCcw size={15} />
                      Roll back policy
                    </button>
                  )}
                </div>
              )
            )}
          </div>
        </section>
        {run ? (
          <Board run={run} />
        ) : (
          <section className={s.card}>
            <h3>How approval works</h3>
            <div className={s.steps}>
              {[
                [GitBranch, 'Draft', 'Board routes the request through four departments.'],
                [TriangleAlert, 'Decide', 'Confirm the deadline and cap with Finance.'],
                [
                  ShieldCheck,
                  'Verify',
                  'Factory generates the policy. Relay tests it against unused order lines.',
                ],
                [Check, 'Activate', 'Review the impact and approve the policy for future cases.'],
              ].map(([I, title, body]: any) => (
                <div key={title}>
                  <I size={17} />
                  <div>
                    <strong>{title}</strong>
                    <p>{body}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
