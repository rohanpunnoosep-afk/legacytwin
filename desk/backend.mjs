import { issue, revoke } from './access.mjs'
import { designTwin } from './twin-agent.mjs'
import { chat } from './assistant.mjs'
import { openStore, check, UserError } from './store.mjs'
import { sidebar, validateLayout } from './sidebar.mjs'
import { createOperations } from './operations.mjs'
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
  let ops
  const run = ({ event }) => ops.dispatch(event)
  const board = createLab({
    dir,
    audit: db.audit,
    watch: {
      dispatch: { tail: 'operations', run },
      deadlines: { tail: 'reminders', run },
    },
  })
  ops = createOperations({ db, team: board.team })
  return (shared.scopes[name] = { db, board, ops, busy: false })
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
      { db, board, ops } = ctx
    const token =
      d.scope === 'sample'
        ? 'sample'
        : req.headers.get('cookie')?.match(/(?:^|; )relay_session=([a-z0-9]+)/)?.[1]
    let extra = {}
    if (d.scope === 'company') {
      if (d.op === 'logout') {
        revoke(d.scope, token)
        shared.sessions.delete(token)
        await ctx.erp?.disconnect(token)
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
          if (expires <= Date.now() || key === token) {
            revoke(d.scope, key)
            shared.sessions.delete(key)
          }
        await ctx.erp?.disconnect(token)
        const session = randomBytes(32).toString('hex')
        shared.sessions.set(session, Date.now() + 28800000)
        extra = {
          'Set-Cookie': `relay_session=${session}; Path=/api/ops; Max-Age=28800; HttpOnly; SameSite=Strict`,
        }
      } else if (!(shared.sessions.get(token) > Date.now()))
        return response({ locked: true, setup: !db.get('workspace') })
    }
    function navigation(force = false) {
      const preview = ctx.erp?.preview(token)
      const twin = preview?.snapshot ?? db.get('erpTwin')
      const saved = preview?.layout ?? db.get('sidebar')
      if (!force && d.snapshot === (twin?.id ?? '') && d.version === (saved?.version ?? 0)) return
      return sidebar(saved, twin, !!preview)
    }
    if (d.op === 'access') {
      if (d.action === 'revoke') {
        revoke(d.scope, token)
        return response({ ok: true })
      }
      check(d.action === 'create', 'Unknown access action.')
      return response(issue(ctx, d.scope, token, shared.sessions.get(token), d.stage === true))
    }
    if (d.op === 'chat') return chat(ctx, token, d, req.signal)
    if (d.op === 'erp') {
      check(d.scope === 'company', 'Connect an ERP from the company workspace.')
      const { erpConnector } = await import('./erp.mjs')
      ctx.erp ??= erpConnector({ db, team: board.team })
      if (['import', 'scan', 'forget'].includes(d.action))
        check(!ctx.busy, 'Wait for the current write to finish.')
      const result = await ctx.erp.handle(d, token, shared.sessions.get(token))
      return response({
        result,
        sidebar: navigation(),
        ...(d.action === 'import'
          ? {
              state: ctx.ops ? ctx.ops.snapshot() : db.state(),
              factory: !!process.env.FACTORY_API_KEY?.trim(),
            }
          : {}),
      })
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
        if (d.op === 'northline') {
          check(d.scope === 'sample', 'Use the sample workspace.')
          if (d.action === 'stop') await ctx.erp?.disconnect(token)
          else {
            check(d.action === 'start' && !ctx.erp?.connected(), 'Close the demo before restarting.')
            const { erpConnector } = await import('./erp.mjs')
            const { openNorthline } = await import('./erp-browser.mjs')
            ctx.erp ??= erpConnector({ db, team: board.team, launch: openNorthline })
            const until = Date.now() + 1200000
            try {
              await ctx.erp.handle({ action: 'demo' }, token, until)
              await ctx.erp.handle({ action: 'scan', confirm: true, ai: d.ai === true }, token, until)
            } catch (e) {
              await ctx.erp.disconnect(token)
              throw e
            }
          }
        } else if (d.op === 'intake') {
          const input = db.get('intake')
          check(
            !ctx.erp?.preview(token) && input && input.id === d.id && typeof d.approve === 'boolean',
            'Review the current intake first.',
          )
          let design
          if (d.approve && input.kind === 'twin') {
            check(!ctx.erp?.connected(), 'Disconnect the ERP browser before replacing the snapshot.')
            const { task } = await board.team.tasks.create('intake/' + input.id, {
              text: 'Design reviewed ERP workspace',
              noSync: true,
              labels: { department: 'mapping' },
            })
            const held = await board.team.as('mapping').tasks.claim(task.id, { lease: 120 })
            try {
              design = await designTwin(
                { ...input.data, origin: 'Agent intake' },
                false,
                d.ai === true && !!process.env.FACTORY_API_KEY?.trim(),
                req.signal,
              )
              await held.complete(design.order.length + ' modules')
            } catch (e) {
              await board.team.tasks.cancel(task.id, 'Intake stopped').catch(() => {})
              throw e
            }
            check(d.scope === 'sample' || shared.sessions.get(token) > Date.now(), 'Sign in again.')
            check(!ctx.erp?.connected(), 'Disconnect the ERP first.')
          }
          db.reviewInput(d.id, d.approve, design)
        } else if (d.op === 'sidebar') {
          const current = navigation(true)
          const items = validateLayout(d, current)
          if (current.demo) ctx.erp.customizePreview(token, { version: d.version + 1, items })
          else db.saveSidebar(d.version, items)
        } else if (['fork', 'build', 'approve', 'discard', 'rollback'].includes(d.op)) {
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
        } else if (d.op === 'ask') {
          check(!d.ai || !!process.env.FACTORY_API_KEY?.trim(), 'Factory is not configured.')
          result = await ops.start({ request: d.request, parent: d.parent, ai: d.ai === true })
        } else if (d.op === 'decide') {
          check(typeof d.approve === 'boolean', 'Approve or dismiss this request.')
          result = await ops.decide(d.id, d.approve)
        } else {
          if (d.op === 'reset') {
            check(!ops.active.size, 'Wait for the team to finish before resetting.')
            if (d.scope === 'sample') {
              await ctx.erp?.disconnect(token)
              revoke(d.scope, token)
            }
          }
          result = db.write(d)
        }
      } finally {
        ctx.busy = false
      }
    }
    if (d.desk && !ctx.busy)
      await ops.monitor().catch((e) => console.error('Board monitoring', e.name, e.code))
    return response(
      {
        state: ops.snapshot(),
        northline: d.scope === 'sample' ? (ctx.erp?.progress(token) ?? null) : null,
        intake: ctx.erp?.preview(token) ? null : db.get('intake'),
        sidebar: navigation(),
        factory: !!process.env.FACTORY_API_KEY?.trim(),
        result,
      },
      200,
      extra,
    )
  } catch (e) {
    if (e instanceof UserError) return response({ error: e.message }, 422)
    console.error('Relay request failed', e.name, e.code || '')
    return response(
      { error: 'The request could not be completed. Refresh and check the record before retrying.' },
      500,
    )
  }
}
