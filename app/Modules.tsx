'use client'
import { useState, useEffect, useRef, useMemo } from 'react'
import {
  PanelsTopLeft,
  ArrowLeftRight,
  ShoppingBag,
  Boxes,
  Workflow,
  History,
  Cable,
  Table2,
  Truck,
  Clock3,
  Users,
  ChartNoAxesCombined,
  Flag,
  Star,
  Receipt,
  Layers,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Plus,
  Eye,
  EyeOff,
  RotateCcw,
  Trash2,
  Check,
  Search,
  Download,
  ChevronRight,
  ChevronLeft,
  ArrowUpRight,
  Database,
  Settings2,
} from 'lucide-react'
import { type Workspace, type Command, when, download, matches } from './records'
import { ledgerSources } from '../desk/module-fields.mjs'
import s from './Modules.module.css'

const icons = {
  Floor: PanelsTopLeft,
  Swap: ArrowLeftRight,
  Bag: ShoppingBag,
  Boxes,
  Flow: Workflow,
  History,
  Cable,
  Grid: Table2,
  Truck,
  Clock: Clock3,
  Users,
  Chart: ChartNoAxesCombined,
  Flag,
  Star,
  Receipt,
  Layers,
}
const groups = (items: Item[]) => [
  'Workspace',
  'Digital twin',
  ...new Set(
    items.map((m) => m.group).filter((g) => !['Workspace', 'Digital twin', 'Manage'].includes(g)),
  ),
  'Manage',
]
type IconName = keyof typeof icons
type Item = {
  id: string
  label: string
  group: string
  icon: IconName
  hidden?: boolean
  source?: string
  columns?: string[]
  field?: string
  value?: string
}
type Row = Record<string, string>
type Source = { id: string; label: string; columns: string[]; rows: Row[] }
export type Sidebar = {
  defaults: Item[]
  items: Item[]
  snapshot: string
  version: number
  at?: number
  design?: { factory: boolean; focus: string; field: string; fallback?: boolean }
  notes?: number
  ai?: boolean
  demo?: boolean
  sources: Source[]
}
export const ordered = (items: Item[]) =>
  groups(items).flatMap((g) => items.filter((i) => i.group === g))
const title = (k: string) =>
  k === 'sku'
    ? 'SKU'
    : k === 'order_id'
      ? 'Order ID'
      : k.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase())

export function useSources(state: Workspace | null, sidebar: Sidebar | null) {
  return useMemo(() => {
    if (!state || !sidebar) return []
    return [...ledgerSources(state), ...sidebar.sources] as Source[]
  }, [state, sidebar])
}
export function records(source: Source, m: Item) {
  const value = m.value?.trim().toLowerCase()
  if (!value) return source.rows
  return source.rows.filter((r) =>
    m.field ? (r[m.field] ?? '').toLowerCase() === value : matches(value, ...Object.values(r)),
  )
}
function Glyph({ item }: { item: Item }) {
  const Icon = icons[item.icon] ?? Table2
  return <Icon />
}

export function ModuleNav({
  items,
  screen,
  active,
  draft,
  sources,
  go,
  edit,
}: {
  items: Item[]
  screen: string
  active: number
  draft: boolean
  sources: Source[]
  go: (id: string) => void
  edit: () => void
}) {
  const [collapsed, setCollapsed] = useState<string[]>([])
  const selectedGroup = items.find((m) => m.id === screen)?.group
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    setCollapsed((groups) => groups.filter((name) => name !== selectedGroup))
    const frame = requestAnimationFrame(() => {
      const rail = nav.current
      const active = rail?.querySelector<HTMLElement>('[aria-current]')
      if (!rail || !active) return
      const y = active.getBoundingClientRect().top - rail.getBoundingClientRect().top
      if (y < 0 || y + active.offsetHeight > rail.clientHeight)
        rail.scrollTop += y - rail.clientHeight / 2
    })
    return () => cancelAnimationFrame(frame)
  }, [screen, selectedGroup])
  return (
    <nav ref={nav} aria-label="Workspace modules">
      {groups(items).map((group) => {
        const list = items.filter((m) => m.group === group && !m.hidden)
        const twin = group === 'Digital twin'
        if (!list.length && !twin) return null
        return (
          <div className={s.section} key={group}>
            <button
              className={'category ' + s.toggle}
              title={group}
              aria-label={'Toggle ' + group}
              aria-expanded={!collapsed.includes(group)}
              onClick={() =>
                setCollapsed((prev) =>
                  prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group],
                )
              }
            >
              <span>{group}</span>
              <ChevronRight />
            </button>
            {list.map((m) => {
              const src = sources.find((t) => t.id === m.source)
              const count = src ? records(src, m).length : m.id === 'Replacements' ? active : null
              return (
                <button
                  key={m.id}
                  title={m.label}
                  aria-label={m.label}
                  aria-current={m.id === screen ? 'page' : undefined}
                  onClick={() => go(m.id)}
                >
                  <Glyph item={m} />
                  <span>{m.label}</span>
                  {count != null && <small>{count}</small>}
                  {m.id === 'Workflow' && draft && <i />}
                </button>
              )
            })}
            {twin && (
              <button className={s.add} onClick={edit} title="Add module" aria-label="Add module">
                <Plus />
                <span>Add module</span>
              </button>
            )}
          </div>
        )
      })}
    </nav>
  )
}

export function ModuleEditor({
  sidebar,
  sources,
  selected,
  busy,
  save,
  close,
}: {
  sidebar: Sidebar
  sources: Source[]
  selected: string
  busy: boolean
  save: (d: Command, open?: string) => Promise<void>
  close: () => void
}) {
  const create = (): Item => ({
    id: 'view-' + crypto.randomUUID(),
    label: 'New view',
    group: 'Digital twin',
    icon: 'Grid',
    source: sidebar.sources[0]?.id ?? 'cases',
  })
  const [initial] = useState(() => (selected === 'new' ? create() : null))
  const [items, setItems] = useState(() =>
    ordered(initial ? [...sidebar.items, initial] : sidebar.items),
  )
  const [id, select] = useState(initial?.id ?? selected)
  const [reset, setReset] = useState(false)
  const drag = useRef('')
  const list = useRef<HTMLDivElement>(null)
  const current = items.find((m) => m.id === id) ?? items[0]
  const src = sources.find((t) => t.id === current.source)
  const custom = current.id.startsWith('view-')
  const base = sidebar.defaults.find((m) => m.id === current.id)
  const changed = (next: Item[]) => {
    setReset(false)
    setItems(ordered(next))
  }
  const patch = (update: Partial<Item>) =>
    changed(items.map((m) => (m.id === current.id ? { ...m, ...update } : m)))
  function add() {
    const view = create()
    changed([...items, view])
    select(view.id)
  }
  function move(from: string, to: string) {
    const a = items.findIndex((m) => m.id === from),
      b = items.findIndex((m) => m.id === to)
    if (a < 0 || b < 0 || a === b) return
    const next = items.slice()
    next.splice(a, 1)
    next.splice(b, 0, { ...items[a], group: items[b].group })
    changed(next)
    select(from)
  }
  const pos = items.indexOf(current)
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const panel = list.current
      const row = panel?.querySelector<HTMLElement>('[aria-pressed=true]')
      if (panel && row)
        panel.scrollTop +=
          row.getBoundingClientRect().top -
          panel.getBoundingClientRect().top -
          panel.clientHeight / 2 +
          row.offsetHeight / 2
    })
    return () => cancelAnimationFrame(frame)
  }, [id, pos, current.group])
  const values =
    src && current.field
      ? [...new Set(src.rows.map((r) => r[current.field!]).filter(Boolean))].slice(0, 80)
      : []
  const invalid = items.some((i) => !i.label.trim())
    ? 'Name each module.'
    : items.some((i) => !i.group.trim())
      ? 'Name each section.'
      : !items.some((i) => !i.hidden)
        ? 'Keep one module visible.'
        : ''
  const columns = current.columns ?? src?.columns ?? []
  const presets: Partial<Item>[] = [
    { label: 'Overdue returns', icon: 'Clock', value: 'Overdue' },
    { label: 'Ready to ship', icon: 'Truck', value: 'Ready to ship' },
    { label: 'Stock holds', icon: 'Boxes', value: 'Needs stock' },
  ]
  const newlyAdded = custom && !sidebar.items.some((m) => m.id === current.id)
  return (
    <div className={s.editor}>
      <div className={s.split}>
        <div className={s.preview} ref={list}>
          {groups(items).map((group) => (
            <div key={group}>
              <div className={s.group}>{group}</div>
              {items
                .filter((m) => m.group === group)
                .map((m) => (
                  <button
                    key={m.id}
                    draggable
                    onDragStart={(e) => {
                      drag.current = m.id
                      e.dataTransfer.setData('text/plain', m.id)
                    }}
                    onDragEnd={() => (drag.current = '')}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault()
                      move(drag.current, m.id)
                    }}
                    aria-pressed={current.id === m.id}
                    onClick={() => select(m.id)}
                    data-hidden={!!m.hidden}
                  >
                    <GripVertical />
                    <Glyph item={m} />
                    <span>{m.label || 'Untitled'}</span>
                    {m.hidden && <EyeOff />}
                  </button>
                ))}
            </div>
          ))}
          <button onClick={add}>
            <Plus />
            Add module
          </button>
        </div>
        <div className={s.fields} key={current.id}>
          <div className={s.line}>
            <div className={s.tile}>
              <Glyph item={current} />
            </div>
            <div className={s.kind}>
              <strong>{custom ? 'Saved view' : src ? 'ERP table' : 'Built-in module'}</strong>
              <small>{src ? records(src, current).length + ' matching rows' : base?.label}</small>
            </div>
            <button
              className="icon"
              title="Move up"
              aria-label="Move up"
              disabled={!pos}
              onClick={() => move(current.id, items[pos - 1].id)}
            >
              <ArrowUp />
            </button>
            <button
              className="icon"
              title="Move down"
              aria-label="Move down"
              disabled={pos === items.length - 1}
              onClick={() => move(current.id, items[pos + 1].id)}
            >
              <ArrowDown />
            </button>
            <button
              className="icon"
              aria-label={current.hidden ? 'Show module' : 'Hide module'}
              title={current.hidden ? 'Show module' : 'Hide module'}
              onClick={() => patch({ hidden: !current.hidden })}
            >
              {current.hidden ? <EyeOff /> : <Eye />}
            </button>
          </div>
          {newlyAdded && src?.id === 'cases' && (
            <div className={s.chips}>
              {presets.map((preset) => (
                <button
                  key={preset.label}
                  onClick={() =>
                    patch({
                      ...preset,
                      field: 'status',
                      columns: ['case', 'status', 'customer', 'product', 'order_id'],
                    })
                  }
                >
                  <Plus />
                  {preset.label}
                </button>
              ))}
            </div>
          )}
          <div className={s.pair}>
            <label>
              Module name
              <input
                maxLength={36}
                value={current.label}
                onFocus={(e) => e.target.select()}
                onChange={(e) => patch({ label: e.target.value })}
              />
            </label>
            <label>
              Section
              <input
                list="sidebar-sections"
                maxLength={24}
                value={current.group}
                onFocus={(e) => e.target.select()}
                placeholder="Choose or create"
                onChange={(e) => patch({ group: e.target.value })}
              />
              <datalist id="sidebar-sections">
                {groups(items).map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </label>
          </div>
          <div className={s.icons} aria-label="Module icon">
            {Object.entries(icons).map(([key, Icon]) => (
              <button
                key={key}
                title={key}
                aria-label={'Icon ' + key}
                aria-pressed={key === current.icon}
                onClick={() => patch({ icon: key as IconName })}
              >
                <Icon />
              </button>
            ))}
          </div>
          {src ? (
            <>
              {custom && (
                <label>
                  Data source
                  <select
                    value={src.id}
                    onChange={(e) =>
                      patch({ source: e.target.value, columns: undefined, field: undefined, value: '' })
                    }
                  >
                    {sources.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className={s.pair}>
                <label>
                  Filter field
                  <select
                    value={current.field ?? ''}
                    onChange={(e) => patch({ field: e.target.value || undefined, value: '' })}
                  >
                    <option value="">Any field</option>
                    {src.columns.map((k) => (
                      <option key={k} value={k}>
                        {title(k)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {current.field ? 'Equals' : 'Contains'}
                  <input
                    list="module-values"
                    placeholder="All records"
                    maxLength={100}
                    value={current.value ?? ''}
                    onChange={(e) => patch({ value: e.target.value })}
                  />
                </label>
                <datalist id="module-values">
                  {values.map((v) => (
                    <option value={v} key={v} />
                  ))}
                </datalist>
              </div>
              <div>
                <div className={s.caption}>Visible columns</div>
                <div className={s.chips}>
                  {src.columns.map((k) => (
                    <button
                      key={k}
                      aria-pressed={columns.includes(k)}
                      disabled={columns.length === 1 && columns[0] === k}
                      onClick={() =>
                        patch({
                          columns: columns.includes(k)
                            ? columns.filter((c) => c !== k)
                            : [...columns, k],
                        })
                      }
                    >
                      {columns.includes(k) && <Check />}
                      {title(k)}
                    </button>
                  ))}
                </div>
              </div>
              {custom && (
                <button
                  className="plain danger"
                  onClick={() => {
                    const next = items.filter((m) => m.id !== current.id)
                    changed(next)
                    select(next[0].id)
                  }}
                >
                  <Trash2 />
                  Remove view
                </button>
              )}
            </>
          ) : (
            <div className={s.note}>
              <Layers />
              <div>
                <strong>
                  {current.hidden ? 'Hidden from the sidebar' : 'Visible in ' + current.group}
                </strong>
                <p>
                  Drag modules or use the arrows to reorder them. The first visible module opens by
                  default. Hiding a module keeps its data and links intact.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className={s.actions}>
        <button
          className="plain"
          onClick={() => {
            setItems(ordered(sidebar.defaults))
            select('Operations')
            setReset(true)
          }}
        >
          <RotateCcw />
          Restore defaults
        </button>
        <span>
          {invalid ||
            (reset
              ? 'Saving removes custom views.'
              : sidebar.demo
                ? 'Demo changes last until disconnect.'
                : '')}
        </span>
        <button disabled={busy} onClick={close}>
          Cancel
        </button>
        <button
          className="primary"
          disabled={!!invalid || busy}
          onClick={() =>
            void save(
              { op: 'sidebar', items, reset, version: sidebar.version, snapshot: sidebar.snapshot },
              newlyAdded && !current.hidden ? current.id : undefined,
            )
          }
        >
          <Check />
          Save changes
        </button>
      </div>
    </div>
  )
}

export function DataView({
  item,
  source,
  sidebar,
  edit,
  focusCase,
}: {
  item: Item
  source: Source
  sidebar: Sidebar
  edit: () => void
  focusCase: (num: number) => void
}) {
  const [query, setQuery] = useState(''),
    [page, setPage] = useState(0)
  const cols = item.columns ?? source.columns
  const rows = records(source, item).filter((r) => matches(query, ...cols.map((k) => r[k])))
  const offset = Math.max(0, Math.min(page, Math.ceil(rows.length / 25) - 1)) * 25
  const remote = source.id.startsWith('table-')
  return (
    <div className={s.view}>
      <div className={s.title}>
        <span className={s.tile}>
          <Glyph item={item} />
        </span>
        <div>
          <h1>{item.label}</h1>
          <small>
            {remote
              ? (sidebar.demo ? 'Demo preview' : 'ERP snapshot') + ' · ' + when(sidebar.at!)
              : 'Workspace · ' + source.label}
            {item.value
              ? ' · ' + (item.field ? title(item.field) + ' = ' : 'Contains ') + item.value
              : ''}
          </small>
        </div>
        <button onClick={edit}>
          <Settings2 />
          Edit module
        </button>
      </div>
      <section className="panel">
        <div className={s.toolbar}>
          <div className="search">
            <Search />
            <input
              value={query}
              aria-label="Search view"
              placeholder="Search this view…"
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(0)
              }}
            />
          </div>
          <button
            disabled={!rows.length}
            onClick={() => download('Relay-view', [cols, ...rows.map((r) => cols.map((k) => r[k]))])}
          >
            <Download />
            Export
          </button>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {cols.map((k) => (
                  <th key={k}>{title(k)}</th>
                ))}
                {source.id === 'cases' && <th />}
              </tr>
            </thead>
            <tbody>
              {rows.slice(offset, offset + 25).map((r, i) => (
                <tr key={i}>
                  {cols.map((k) => (
                    <td key={k} data-label={title(k)}>
                      {k === 'status' ? (
                        <span className="badge" data-tone={r[k]}>
                          <i />
                          {r[k]}
                        </span>
                      ) : (
                        <span className={['case', 'sku', 'order_id'].includes(k) ? 'mono' : undefined}>
                          {r[k] || '—'}
                        </span>
                      )}
                    </td>
                  ))}
                  {source.id === 'cases' && (
                    <td>
                      <button className="plain link" onClick={() => focusCase(Number(r.case.slice(4)))}>
                        View case
                        <ArrowUpRight />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <div className={s.empty}>
            <Database size={24} />
            <h3>No matching records</h3>
            <button onClick={query ? () => setQuery('') : edit}>
              {query ? 'Clear search' : 'Edit filter'}
            </button>
          </div>
        )}
        <div className={s.toolbar}>
          <small>
            {rows.length ? offset + 1 : 0}–{Math.min(rows.length, offset + 25)} of {rows.length} records
          </small>
          <button
            aria-label="Previous page"
            className="icon"
            disabled={!offset}
            onClick={() => setPage(offset / 25 - 1)}
          >
            <ChevronLeft />
          </button>
          <button
            className="icon"
            aria-label="Next page"
            disabled={offset + 25 >= rows.length}
            onClick={() => setPage(offset / 25 + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      </section>
    </div>
  )
}
