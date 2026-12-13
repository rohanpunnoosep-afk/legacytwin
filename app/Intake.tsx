'use client'

import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import styles from './Intake.module.css'

type Props = {
  mode: 'import' | 'manual'
  call: (data: Record<string, unknown>) => Promise<any>
  close: () => void
}
type Preview = {
  sample: { ref: string; sku: string; name: string; customer: string; cents: number }[]
  count: number
  skipped: number
  skus: number
}
type Rows = string | Record<string, unknown>[]
const header = 'order_id,sku,product,customer,unit_price,stock'
const example = header + '\nSO-6201,LMP-01,Desk lamp,Beacon Studio,89.50,12'
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const blankOrder = { order_id: '', customer: '', sku: '', product: '', unit_price: '', stock: '' }

function readRows(input: string, json: boolean): Rows {
  const raw = input.trim()
  if (!raw) throw new Error('Choose a file or paste the rows first.')
  if (!json && !/^[\[{]/.test(raw)) return raw
  let rows
  try {
    rows = JSON.parse(raw)
  } catch {
    throw new Error('Invalid JSON. Use an array of order records with double-quoted keys.')
  }
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    rows.some((row) => !row || typeof row !== 'object' || Array.isArray(row))
  ) {
    throw new Error('Expected a JSON array of order records.')
  }
  return rows
}

export default function Intake({ mode, call, close }: Props) {
  const manual = mode === 'manual'
  const picker = useRef<HTMLInputElement>(null)
  const [order, setOrder] = useState(blankOrder)
  const [text, setText] = useState('')
  const [filename, setFilename] = useState('')
  const [dragging, setDragging] = useState(false)
  const [review, setReview] = useState<{ preview: Preview; rows: Rows } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function load(file?: File) {
    if (busy || !file) return
    setError('')
    setFilename('')
    setText('')
    if (file.size > 2_500_000) return setError('Choose a file smaller than 2.5 MB.')
    if (!/\.(csv|tsv|json|txt)$/i.test(file.name))
      return setError('Choose a CSV, TSV, JSON or plain text file.')
    setBusy(true)
    try {
      const content = await file.text()
      if (!content.trim()) return setError('This file is empty.')
      setFilename(file.name)
      setText(content)
    } catch {
      setError('Could not read this file. Try pasting the rows instead.')
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (!review) {
        const rows = manual ? [order] : readRows(text, /\.json$/i.test(filename))
        const { preview } = await call({ op: 'preview', rows })
        if (!preview) throw new Error('Preview unavailable. Sign in again and retry.')
        setReview({ preview, rows })
        return
      }
      if (!review.preview.count) return
      const { result } = await call({ op: 'import', rows: review.rows })
      if (typeof result !== 'number')
        throw new Error('Import not confirmed. Check the order list before retrying.')
      if (!result) throw new Error('These orders are already in your workspace.')
      close()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to process orders.')
    } finally {
      setBusy(false)
    }
  }

  function field(key: keyof typeof order, title: string, placeholder: string) {
    const price = key === 'unit_price'
    const stock = key === 'stock'
    return (
      <label>
        {title}
        <input
          name={key}
          placeholder={placeholder}
          value={order[key]}
          autoComplete="off"
          type={stock ? 'number' : 'text'}
          min={stock ? 0 : undefined}
          max={stock ? 100000 : undefined}
          maxLength={['sku', 'order_id'].includes(key) ? 60 : 120}
          required={!stock}
          inputMode={price ? 'decimal' : stock ? 'numeric' : undefined}
          onChange={(e) => {
            setError('')
            setOrder({ ...order, [key]: e.target.value })
          }}
        />
      </label>
    )
  }

  const p = review?.preview
  return (
    <form className={styles.wrap} onSubmit={submit} aria-busy={busy}>
      <fieldset disabled={busy} className={styles.content}>
        {p ? (
          <>
            <div className={styles.counts} role="status">
              <div>
                <b>{p.count.toLocaleString('en-US')}</b>New {p.count === 1 ? 'line' : 'lines'}
              </div>
              <div>
                <b>{p.skus}</b>New {p.skus === 1 ? 'SKU' : 'SKUs'}
              </div>
              <div>
                <b>{p.skipped}</b>Duplicates skipped
              </div>
            </div>
            {p.count ? (
              <>
                <div className={styles.scroll}>
                  <table className={styles.preview}>
                    <thead>
                      <tr>
                        <th>Order ID</th>
                        <th>Customer</th>
                        <th>Product / SKU</th>
                        <th>USD</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p.sample.map((row) => (
                        <tr key={row.ref}>
                          <td>{row.ref}</td>
                          <td>{row.customer}</td>
                          <td>
                            {row.name}
                            <small>{row.sku}</small>
                          </td>
                          <td>{usd.format(row.cents / 100)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className={styles.note}>
                  {p.sample.length < p.count &&
                    `Showing the first ${p.sample.length} of ${p.count} new lines. `}
                  Existing stock stays unchanged.{' '}
                  {manual && !!p.skus && `Opening stock for this SKU is ${order.stock || 0}.`}
                </p>
              </>
            ) : (
              <p className={styles.note}>All rows match existing orders. Nothing to import.</p>
            )}
          </>
        ) : manual ? (
          <>
            <div className={styles.grid}>
              {field('order_id', 'Order ID', 'SO-6201')}
              {field('customer', 'Customer', 'Beacon Studio')}
              {field('sku', 'SKU', 'LMP-01')}
              {field('product', 'Product name', 'Desk lamp')}
              {field('unit_price', 'Unit price (USD)', '89.50')}
              {field('stock', 'Opening stock (optional)', '0')}
            </div>
            <p className={styles.note}>
              Use a unique order ID for each line. Opening stock applies only to new SKUs.
            </p>
          </>
        ) : (
          <>
            <input
              className={styles.file}
              type="file"
              aria-label="Order file"
              ref={picker}
              accept=".csv,.tsv,.txt,.json"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                void load(file)
              }}
            />
            <button
              type="button"
              className={styles.drop}
              data-drag={dragging}
              onClick={() => picker.current?.click()}
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                void load(e.dataTransfer.files[0])
              }}
            >
              <svg
                aria-hidden="true"
                width="22"
                height="22"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              >
                <path d="M12 3v13m-5-8 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
              </svg>
              <span>{filename || 'Choose a file or drop it here'}</span>
              <small>CSV, TSV or JSON · Up to 3,000 lines · 2.5 MB</small>
            </button>
            <div>
              <div className={styles.line}>
                <label htmlFor="intake-rows">{filename ? 'File contents' : 'Or paste rows'}</label>
                <a
                  download="relay-orders.csv"
                  href={'data:text/csv;charset=utf-8,' + encodeURIComponent(header + '\r\n')}
                >
                  Download CSV template
                </a>
              </div>
              <textarea
                id="intake-rows"
                rows={4}
                spellCheck={false}
                className={styles.paste}
                placeholder={example}
                value={text}
                onChange={(e) => {
                  setText(e.target.value)
                  setFilename('')
                  setError('')
                }}
              />
            </div>
            <p className={styles.note}>
              Include column headers or a JSON array of records. Each line needs a unique order ID and a
              USD unit price. Stock is optional and initializes new SKUs only.
            </p>
          </>
        )}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <button
            type="button"
            onClick={() => {
              if (review) {
                setReview(null)
                setError('')
              } else close()
            }}
          >
            {p ? 'Back' : 'Cancel'}
          </button>
          {(!p || p.count > 0) && (
            <button className="primary" type="submit" disabled={busy || (!manual && !p && !text.trim())}>
              {busy
                ? 'Working…'
                : !p
                  ? manual
                    ? 'Review order'
                    : 'Preview import'
                  : manual
                    ? 'Add order'
                    : `Import ${p.count.toLocaleString('en-US')} ${p.count === 1 ? 'line' : 'lines'}`}
            </button>
          )}
        </div>
      </fieldset>
    </form>
  )
}
