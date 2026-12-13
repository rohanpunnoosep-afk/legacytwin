import { openStore, check, UserError } from './store.mjs'
import { createLab } from './tasks.mjs'
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseRequest } from '../engine.mjs'
const root = resolve(process.env.RELAY_HOME || 'desk-store')
const shared = (globalThis[Symbol.for('relay.local')] ??= { scopes: {}, sessions: new Map(), fails: [] })
function workspace(name) {
  if (shared.scopes[name]) return shared.scopes[name]
  const dir = root + '/' + name
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const db = openStore(dir + '/workspace.sqlite', name === 'sample')
  const board = createLab({ dir, audit: db.audit })
  return (shared.scopes[name] = { db, board, busy: false })
}
const response = (data, status = 200, more = {}) =>
  Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...more },
  })
export async function handle(req) {
  try {
    const host = req.headers.get('host')
    if (
      !/^127\.0\.0\.1:\d+$/.test(host) ||
      req.headers.get('origin') !== 'http://' + host ||
      req.headers.get('x-relay') !== 'operations'
    )
      return response({ error: 'Use the local Relay window.' }, 403)
    if (Number(req.headers.get('content-length')) > 2500000)
      return response({ error: 'Import files must be smaller than 2.5 MB.' }, 413)
    const body = await req.text()
    check(Buffer.byteLength(body) <= 2500000, 'Import files must be smaller than 2.5 MB.')
    let d
    try {
      d = JSON.parse(body)
    } catch {
      throw new UserError('Invalid request.')
    }

    check(d && ['sample', 'company'].includes(d.scope), 'Select a workspace.')
    const ctx = workspace(d.scope),
      { db, board } = ctx
    const token = req.headers.get('cookie')?.match(/(?:^|; )relay_session=([a-z0-9]+)/)?.[1]
    let extra = {}
    if (d.scope === 'company') {
      if (d.op === 'logout') {
        shared.sessions.delete(token)
        return response({ locked: true, setup: false }, 200, {
          'Set-Cookie': 'relay_session=; Path=/api/ops; Max-Age=0; HttpOnly; SameSite=Strict',
        })
      }
      if (['setup', 'login'].includes(d.op)) {
        shared.fails = shared.fails.filter((t) => Date.now() - t < 60000)
        check(shared.fails.length < 6, 'Try again in one minute.')
        if (d.op === 'setup') db.setup(d.name, d.operator, d.pass)
        else if (!db.login(d.pass)) {
          shared.fails.push(Date.now())
          throw new UserError('Incorrect passphrase.')
        }
        for (const [key, expires] of shared.sessions)
          if (expires <= Date.now() || key === token) shared.sessions.delete(key)
        const session = randomBytes(32).toString('hex')
        shared.sessions.set(session, Date.now() + 28800000)
        extra = {
          'Set-Cookie': `relay_session=${session}; Path=/api/ops; Max-Age=28800; HttpOnly; SameSite=Strict`,
        }
      } else if (!(shared.sessions.get(token) > Date.now()))
        return response({ locked: true, setup: !db.get('workspace') })
    }
    let result = null
    if (d.op === 'preview') {
      const p = db.preview(d.rows)
      return response({
        preview: {
          sample: p.list.slice(0, 6),
          count: p.list.length,
          skipped: p.skipped,
          skus: p.products.length,
        },
      })
    }
    if (!['state', 'setup', 'login'].includes(d.op)) {
      check(!ctx.busy, 'A write is in progress. Refresh in a moment.')
      ctx.busy = true
      try {
        if (['fork', 'build', 'approve', 'discard', 'rollback'].includes(d.op)) {
          const draft = db.get('draft'),
            active = db.get('active')
          check(db.state().revision === d.revision, 'Records changed. Refresh this page.')
          if (d.op === 'fork') {
            check(!draft && !active, 'Close the previous change before starting another.')
            check(typeof d.request === 'string' && d.request.length <= 400, 'Request too long.')
            try {
              parseRequest(d.request)
            } catch (e) {
              throw new UserError(e.message)
            }
            db.saveDraft(await board.intake(d.request))
          } else if (d.op === 'rollback') {
            check(active && active.id === d.id, 'Refresh the current policy first.')
            await board.change(active.id, 'rollback')
            db.restore()
          } else {
            check(draft && draft.id === d.id, 'Draft changed. Refresh this page.')
            if (d.op === 'approve')
              check(
                draft.report?.passed && draft.report.rev === d.revision,
                'Records changed or checks failed. Discard and rebuild the draft.',
              )
            if (d.op === 'build') {
              check(
                !!process.env.FACTORY_API_KEY,
                'Configure the Factory key on the server before generating a policy.',
              )
              check(
                Number.isInteger(d.days) &&
                  d.days >= 1 &&
                  d.days <= 90 &&
                  (d.limit === null || (Number.isInteger(d.limit) && d.limit > 0 && d.limit <= 100000)),
                'Use 1–90 days and a positive whole dollar cap.',
              )
            }
            const r = await board.change(draft.id, d.op, { days: d.days, limit: d.limit })
            if (d.op === 'approve') db.activate(r)
            else db.saveDraft(d.op === 'discard' ? null : r)
          }
        } else result = db.write(d)
      } finally {
        ctx.busy = false
      }
    }
    return response({ state: db.state(), factory: !!process.env.FACTORY_API_KEY, result }, 200, extra)
  } catch (e) {
    if (e instanceof UserError) return response({ error: e.message }, 422)
    console.error('Relay request failed', e.name, e.code || '')
    return response(
      { error: 'The request could not be completed. Refresh and check the record before retrying.' },
      500,
    )
  }
}
