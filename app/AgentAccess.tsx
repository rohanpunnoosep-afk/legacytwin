'use client'
import { useEffect, useRef, useState } from 'react'
import { Check, Copy, KeyRound, ShieldCheck, Unplug } from 'lucide-react'
import { type Command, when } from './records'
import s from './Platform.module.css'

type Tool = { name: string; description: string; inputSchema: object; annotations: object }
type Bridge = {
  registerTool: (
    tool: Tool & { execute: (args: unknown) => Promise<unknown> },
    opts: { signal: AbortSignal },
  ) => void | Promise<void>
  unregisterTool?: (name: string) => void
}
type Grant = { key: string; expires: number; stage: boolean; tools: Tool[] }
type Call = (data: Command) => Promise<any>
export function useAccess(active: boolean, snapshot: string | undefined, call: Call) {
  const [grant, set] = useState<Grant | null>(null)
  const [web, setWeb] = useState(''),
    [error, setError] = useState('')
  const latest = useRef(call)
  latest.current = call
  useEffect(() => {
    if (!active) set(null)
  }, [active])
  useEffect(() => {
    if (!grant) return
    const abort = new AbortController()
    const bridge =
      (document as Document & { modelContext?: Bridge }).modelContext ??
      (navigator as Navigator & { modelContext?: Bridge }).modelContext
    const headers = { Authorization: 'Bearer ' + grant.key, 'Content-Type': 'application/json' }
    const timer = setTimeout(() => set(null), Math.max(0, grant.expires - Date.now()))
    const registered: string[] = []
    async function register() {
      if (!bridge?.registerTool) {
        setWeb('WebMCP unavailable in this browser')
        return
      }
      try {
        for (const tool of grant!.tools) {
          if (abort.signal.aborted) return
          const name = 'relay_' + tool.name
          await bridge.registerTool(
            {
              ...tool,
              name,
              execute: async (args = {}) => {
                const res = await fetch('/api/twin', {
                  method: 'POST',
                  headers,
                  body: JSON.stringify({ tool: tool.name, arguments: args }),
                  signal: abort.signal,
                })
                const data = await res.json()
                if (!res.ok) throw Error(data.error)
                if (!('readOnlyHint' in tool.annotations && tool.annotations.readOnlyHint))
                  void latest.current({ op: 'state' }).catch(() => {})
                return 'modelContext' in document
                  ? data
                  : { content: [{ type: 'text', text: JSON.stringify(data) }] }
              },
            },
            { signal: abort.signal },
          )
          registered.push(name)
        }
        if (!abort.signal.aborted) setWeb(registered.length + ' WebMCP tools active in this tab')
      } catch {
        if (!abort.signal.aborted) setWeb('WebMCP registration incomplete. Use HTTP MCP.')
      }
    }
    void register()
    return () => {
      clearTimeout(timer)
      abort.abort()
      for (const name of registered) {
        try {
          bridge?.unregisterTool?.(name)
        } catch {}
      }
    }
  }, [grant])
  const last = useRef(snapshot)
  useEffect(() => {
    if (last.current !== snapshot && grant) {
      set(null)
      void latest.current({ op: 'access', action: 'revoke' }).catch(() => {})
    }
    last.current = snapshot
  }, [snapshot, grant])
  async function change(stage?: boolean) {
    setError('')
    try {
      const created = await call({ op: 'access', action: stage == null ? 'revoke' : 'create', stage })
      set(null)
      if (stage == null) return
      const res = await fetch('/api/twin', { headers: { Authorization: 'Bearer ' + created.key } })
      if (!res.ok) throw Error('Could not load the tool catalog.')
      set({ ...created, tools: (await res.json()).tools })
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return { grant, web, error, change }
}
function CopyValue({
  label,
  value,
  secret = false,
}: {
  label: string
  value: string
  secret?: boolean
}) {
  const [copied, set] = useState(false)
  return (
    <label>
      {label}
      <span className={s.copy}>
        <input
          type={secret ? 'password' : 'text'}
          value={value}
          readOnly
          onFocus={(e) => e.target.select()}
        />
        <button
          type="button"
          aria-label={'Copy ' + label}
          onClick={async () => {
            await navigator.clipboard.writeText(value)
            set(true)
            setTimeout(() => set(false), 1800)
          }}
        >
          {copied ? <Check /> : <Copy />}
        </button>
      </span>
    </label>
  )
}
export function AgentAccess({
  access,
  demo,
  busy,
}: {
  access: ReturnType<typeof useAccess>
  demo: boolean
  busy: boolean
}) {
  const [stage, setStage] = useState(false)
  const { grant, web, error, change } = access
  return (
    <div className="stack">
      <p>
        Connect a trusted agent to {demo ? 'this demo snapshot' : 'this workspace'}. The same tools work
        over MCP, JSON and WebMCP in supported browsers.
      </p>
      {grant ? (
        <>
          <div role="status" className={s.active}>
            <ShieldCheck />
            {web}
          </div>
          <p>
            {grant.stage ? 'Read and propose' : 'Read only'} · Expires {when(grant.expires)}
          </p>
          <CopyValue label="Bearer token" value={grant.key} secret />
          <CopyValue label="MCP endpoint" value={location.origin + '/api/mcp'} />
          <CopyValue label="JSON API" value={location.origin + '/api/twin'} />
          <details>
            <summary>Available tools ({grant.tools.length})</summary>
            {grant.tools.map((t) => (
              <p key={t.name}>
                <b>{t.name}</b> · {t.description}
              </p>
            ))}
          </details>
          <button disabled={busy} onClick={() => change()}>
            <Unplug />
            Revoke access
          </button>
        </>
      ) : (
        <>
          <p>
            Access lasts up to one hour. Anyone with the key can read records, including customer
            details. Creating a key replaces your previous key.
          </p>
          {!demo && (
            <label className={s.check}>
              <input type="checkbox" checked={stage} onChange={(e) => setStage(e.target.checked)} />{' '}
              Allow intake and work proposals for your review
            </label>
          )}
          <button disabled={busy} className="primary" onClick={() => change(stage)}>
            <KeyRound />
            Enable agent access
          </button>
          <button disabled={busy} onClick={() => change()}>
            Revoke previous key
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
