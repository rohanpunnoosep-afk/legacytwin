'use client'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Boxes,
  Cable,
  Check,
  CircleAlert,
  Database,
  ExternalLink,
  Globe,
  LoaderCircle,
  LockKeyhole,
  ScanSearch,
  ShieldCheck,
  Unplug,
} from 'lucide-react'
import { when, type Command } from './records'
import s from './Twin.module.css'

type Step = { id: string; title: string; who: string; state: string; text?: string }
type RecordRow = Record<string, string>
type Snapshot = {
  id: string
  origin: string
  at: number
  ai: boolean
  pages: number
  steps: Step[]
  orderCount: number
  products: number
  customers: number
  stages: { name: string; count: number }[]
  tables: { name: string; columns: string[]; records: RecordRow[] }[]
  rows: RecordRow[]
  relationships: RecordRow[]
  warnings: string[]
}
type Connection = {
  connected: boolean
  demo?: boolean
  other: boolean
  phase?: string
  origin?: string
  progress?: string
  error?: string
  steps: Step[]
  twin?: Snapshot
  conflict?: string
  count?: number
  preview?: { count: number; skipped: number; revision: number }
}
type Props = {
  home: () => void
  sample: boolean
  factory: boolean
  call: (cmd: Command) => Promise<any>
  switchCompany: () => void
  orders: () => void
}

const countLabel = (count: number, unit: string) => count + ' ' + unit + (count === 1 ? '' : 's')

function Grid({ columns, rows }: { columns: string[]; rows: RecordRow[] }) {
  const [page, setPage] = useState(0)
  const offset = page * 12
  return (
    <>
      <div className={s.scroll}>
        <table>
          <thead>
            <tr>
              {columns.map((k) => (
                <th key={k}>{k.replaceAll('_', ' ')}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(offset, offset + 12).map((row, i) => (
              <tr key={i}>
                {columns.map((k) => (
                  <td key={k}>{row[k] || '—'}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 12 && (
        <div className={s.actions}>
          <small>
            {offset + 1}–{Math.min(rows.length, offset + 12)} of {rows.length}
          </small>
          <button disabled={!page} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <button disabled={offset + 12 >= rows.length} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </div>
      )}
    </>
  )
}
function Steps({ steps }: { steps: Step[] }) {
  return (
    <div className={s.steps}>
      {steps.map((t) => (
        <div key={t.id}>
          {t.state === 'working' ? (
            <LoaderCircle className="spin" />
          ) : t.state === 'done' ? (
            <Check />
          ) : (
            <CircleAlert />
          )}
          <div>
            <strong>{t.title}</strong>
            <small>{t.text || t.state}</small>
          </div>
          <small>
            {t.who} · #{t.id}
          </small>
        </div>
      ))}
    </div>
  )
}

export default function Twin({ home, sample, factory, call, switchCompany, orders }: Props) {
  const [info, setInfo] = useState<Connection | null>(null)
  const [url, setUrl] = useState(''),
    [ai, setAI] = useState(factory)
  const [busy, setBusy] = useState(''),
    [error, setError] = useState(''),
    [forget, setForget] = useState(false)
  const [review, setReview] = useState(false)
  const lock = useRef(false)
  const scan = info?.phase === 'scanning',
    twin = info?.twin
  const actionRef = useRef(action)
  actionRef.current = action
  async function action(name: string, params: Command = {}) {
    if (lock.current) return
    lock.current = true
    setBusy(name)
    setError('')
    try {
      const { result } = await call({ op: 'erp', action: name, ...params })
      setInfo(result)
      if (name === 'status' && scan && result.phase === 'ready' && result.twin) home()
      setForget(false)
      setReview(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check your connection.')
    } finally {
      lock.current = false
      setBusy('')
    }
  }
  useEffect(() => {
    if (sample) return
    const t = setTimeout(() => void actionRef.current('status'), 10)
    return () => clearTimeout(t)
  }, [sample])
  useEffect(() => {
    if (!scan) return
    const t = setInterval(() => void actionRef.current('status'), 950)
    return () => clearInterval(t)
  }, [scan])
  const busyAction = !!busy && busy !== 'status'
  return (
    <div className={s.wrap}>
      <div className={s.grid}>
        <section className={s.panel}>
          <div className={s.head}>
            <span>
              <Cable />
            </span>
            <div>
              <h2>{info?.connected ? 'ERP connection' : 'Connect your ERP'}</h2>
              <small>{info?.origin || 'Use a read-only ERP account on this computer.'}</small>
            </div>
          </div>
          {sample ? (
            <>
              <p>
                Connect through your company workspace to keep ERP records separate from sample orders.
                You can also try a local demo ERP there without importing any records.
              </p>
              <button className="primary" onClick={switchCompany}>
                Open company workspace
                <ArrowRight />
              </button>
            </>
          ) : !info ? (
            <button onClick={() => action('status')} disabled={!!busy}>
              {busy ? 'Checking connection…' : 'Check connection'}
            </button>
          ) : info.other ? (
            <>
              <p>Another operator has a browser open. Close that window before connecting here.</p>
              <button onClick={() => action('status')}>Refresh</button>
            </>
          ) : !info.connected ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void action('connect', { url })
              }}
            >
              <label>
                ERP sign-in address
                <input
                  type="url"
                  autoComplete="off"
                  value={url}
                  required
                  maxLength={500}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://erp.example.com"
                />
              </label>
              <p>
                Enter a trusted HTTPS address without login tokens. Sign in and complete MFA in Chrome.
                Return here when your dashboard or orders list is visible.
              </p>
              <div className={s.actions}>
                <button className="primary" disabled={!!busy}>
                  {busy === 'connect' ? 'Opening Chrome…' : 'Open secure sign-in'}
                  <ExternalLink />
                </button>
                <button type="button" disabled={!!busy} onClick={() => action('demo')}>
                  {busy === 'demo' ? 'Opening demo…' : 'Try demo ERP'}
                </button>
              </div>
              <small>
                The demo opens Northline with fictional records. Your saved twin stays unchanged.
              </small>
            </form>
          ) : (
            <>
              {scan ? (
                <div role="status" className={s.progress}>
                  <LoaderCircle className="spin" />
                  {info.progress}
                </div>
              ) : (
                <>
                  {info.demo ? (
                    <p>
                      In Northline, click Sign in with the prefilled account. Leave Control desk open and
                      build the twin here. The demo preview disappears when you disconnect.
                    </p>
                  ) : (
                    <p>
                      Keep one signed-in ERP tab open on this site. Relay can read the visible list and
                      follow recognized links to other sections. A successful scan replaces your last
                      snapshot.
                    </p>
                  )}
                  <label className={s.toggle}>
                    <input
                      type="checkbox"
                      disabled={!factory || busyAction}
                      checked={ai && factory}
                      onChange={(e) => setAI(e.target.checked)}
                    />
                    Use Factory Droid for discovery
                  </label>
                  <small>
                    {ai && factory
                      ? 'Factory receives menu labels, field names and counts. Usage may incur charges.'
                      : factory
                        ? 'Local matching only. No model calls.'
                        : 'Local matching only. Set FACTORY_API_KEY and restart to enable Factory.'}
                  </small>
                </>
              )}
              <div className={s.actions}>
                {!scan && (
                  <button
                    className="primary"
                    disabled={!!busy}
                    onClick={() => action('scan', { ai: ai && factory, confirm: true })}
                  >
                    <ScanSearch />
                    {info.phase === 'ready' ? 'Refresh twin' : 'I’m signed in · Build twin'}
                  </button>
                )}
                <button disabled={!!busy} onClick={() => action('disconnect')}>
                  <Unplug />
                  {scan ? 'Stop and disconnect' : 'Disconnect'}
                </button>
              </div>
              {info.error && (
                <p className={s.alert} role="alert">
                  {info.error}
                </p>
              )}
            </>
          )}
          {error && (
            <p role="alert" className={s.alert}>
              {error}
            </p>
          )}
        </section>
        <section className={s.panel}>
          {info?.steps.length ? (
            <>
              <h3>Vercel Board activity</h3>
              <Steps steps={info.steps} />
            </>
          ) : (
            <>
              <h3>What Relay can see</h3>
              <div className={s.steps}>
                <div>
                  <LockKeyhole />
                  <div>
                    <strong>Private sign-in</strong>
                    <small>
                      Chrome keeps your cookies for this connection. Disconnect, lock Relay or wait 20
                      minutes for it to close.
                    </small>
                  </div>
                </div>
                <div>
                  <Globe />
                  <div>
                    <strong>Read-only discovery</strong>
                    <small>
                      Up to 12 pages on this site. Relay reads visible tables and never submits ERP
                      forms.
                    </small>
                  </div>
                </div>
                <div>
                  <ShieldCheck />
                  <div>
                    <strong>{info?.demo ? 'Demo preview' : 'Review before import'}</strong>
                    <small>
                      {info?.demo
                        ? 'Look for 16 orders, 8 products and 6 customers. Demo orders stay out of your ledger.'
                        : 'Relay saves the latest snapshot locally. You choose whether to add its orders to the ledger.'}
                    </small>
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
      {twin && (
        <section className={s.panel}>
          <div className={s.head}>
            <span>
              <Database />
            </span>
            <button className="primary" onClick={home}>
              Open twin
              <ArrowRight />
            </button>
            <div>
              <h2>
                {info?.demo ? 'Northline demo twin' : scan ? 'Previous snapshot' : 'Saved digital twin'}
              </h2>
              <small>
                {twin.origin} · {when(twin.at)} · {twin.ai ? 'Factory Droid' : 'Local rules'} ·{' '}
                {countLabel(twin.pages, 'page')}
              </small>
            </div>
          </div>
          <div className={s.stats}>
            {[
              ['Order rows', twin.orderCount],
              ['Products', twin.products],
              ['Customers', twin.customers],
              ['Tables', twin.tables.length],
            ].map(([label, n]) => (
              <div key={label}>
                <small>{label}</small>
                <b>{n}</b>
              </div>
            ))}
          </div>
          {twin.stages.length > 0 && (
            <div className={s.tags}>
              {twin.stages.slice(0, 16).map((t) => (
                <span key={t.name}>
                  {t.name} · {t.count}
                </span>
              ))}
            </div>
          )}
          <p>
            Counts reflect the visible records captured. Hidden rows, virtual scrolling and unsupported
            sections can leave gaps.
          </p>
          {twin.relationships?.length > 0 && (
            <details open>
              <summary>
                Products linked to orders · {countLabel(twin.relationships.length, 'SKU')}
              </summary>
              <Grid
                key={'links' + twin.id}
                columns={['sku', 'product', 'orders', 'customers', 'stock']}
                rows={twin.relationships}
              />
            </details>
          )}
          {twin.tables.map((t, i) => (
            <details key={twin.id + i}>
              <summary>
                {t.name} · {countLabel(t.records.length, 'row')} ·{' '}
                {countLabel(t.columns.length, 'field')}
              </summary>
              <Grid columns={t.columns} rows={t.records} />
            </details>
          ))}
          <details>
            <summary>Discovery history</summary>
            <Steps steps={twin.steps} />
          </details>
          {twin.warnings.map((w) => (
            <small key={w} className={s.alert}>
              {w}
            </small>
          ))}
          {info?.conflict && <p className={s.alert}>Import blocked · {info.conflict}</p>}
          {info?.preview && !!info.preview.count && !scan && (
            <>
              <h3>
                <Boxes /> {countLabel(info.preview.count, 'new order line')} ·{' '}
                {countLabel(info.preview.skipped, 'duplicate')}
                skipped
              </h3>
              <p>
                Verify single-unit USD prices, order IDs and opening stock. Existing stock stays
                unchanged. This adds verified rows to Relay without updating the ERP.
              </p>
              {review && (
                <Grid
                  key={twin.id}
                  columns={['order_id', 'customer', 'sku', 'product', 'unit_price', 'stock']}
                  rows={twin.rows}
                />
              )}
              <div className={s.actions}>
                {review ? (
                  <>
                    <button
                      disabled={!!busy}
                      className="primary"
                      onClick={() =>
                        action('import', {
                          confirm: true,
                          id: twin.id,
                          previewRevision: info.preview?.revision,
                        })
                      }
                    >
                      Confirm import
                    </button>
                    <button onClick={() => setReview(false)}>Cancel</button>
                  </>
                ) : (
                  <button className="primary" onClick={() => setReview(true)}>
                    Review import
                    <ArrowRight />
                  </button>
                )}
              </div>
            </>
          )}
          {info?.preview?.count === 0 && (
            <div className={s.actions}>
              <span>{info.count ? info.count + ' imported' : 'Orders already present'}</span>
              <button onClick={orders}>
                View orders
                <ArrowRight />
              </button>
            </div>
          )}
          {!info?.connected && !info?.other && (
            <div className={s.actions}>
              {forget && <small>This erases the saved snapshot only. Imported orders remain.</small>}
              <button
                className="plain danger"
                disabled={!!busy}
                onClick={() => (forget ? action('forget', { id: twin.id }) : setForget(true))}
              >
                {forget ? 'Confirm removal' : 'Remove snapshot'}
              </button>
              {forget && <button onClick={() => setForget(false)}>Cancel</button>}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
