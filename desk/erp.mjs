import { designTwin } from './twin-agent.mjs'
import { randomUUID } from 'node:crypto'
import { startDemo } from '../demo-erp/server.mjs'
import { check, UserError } from './store.mjs'
import { assemble } from './twin.mjs'
import { openBrowser, erpURL, explore, factoryPlan } from './erp-browser.mjs'

export function erpConnector({
  db,
  team,
  launch = openBrowser,
  plan = factoryPlan,
  scan = explore,
  design = designTwin,
}) {
  let connection = null
  const idle = 20 * 60 * 1000
  function touch(c) {
    clearTimeout(c.timer)
    c.timer = setTimeout(
      () => void disconnect(c.owner),
      Math.min(idle, Math.max(0, c.until - Date.now())),
    )
    c.timer.unref()
  }
  async function disconnect(owner) {
    const c = connection
    if (!c || owner !== c.owner) return
    connection = null
    clearTimeout(c.timer)
    c.controller.abort()
    await c.browser?.close().catch(() => {})
    await c.server?.close()
  }
  function status(owner) {
    const c = connection?.owner === owner ? connection : null
    if (c?.phase === 'scanning')
      return {
        connected: true,
        demo: c.demo,
        origin: c.origin,
        phase: c.phase,
        progress: c.progress,
        steps: c.steps,
      }
    const twin = c?.demo ? c.snapshot : db.get('erpTwin')
    let preview = null,
      conflict = ''
    if (!c?.demo && twin?.rows.length) {
      try {
        const result = db.preview(twin.rows)
        preview = { count: result.list.length, skipped: result.skipped, revision: db.state().revision }
      } catch (e) {
        conflict = e instanceof UserError ? e.message : 'This snapshot cannot be imported.'
      }
    }
    return {
      connected: !!c,
      demo: !!c?.demo,
      origin: c?.origin,
      phase: c?.phase,
      progress: c?.progress,
      error: c?.error,
      steps: c?.steps || [],
      other: !!connection && !c,
      twin,
      preview,
      conflict,
    }
  }
  async function build(c, ai) {
    const signal = c.controller.signal
    const channel = 'erp/' + randomUUID()
    const update = (text) => {
      c.progress = text
    }
    async function stage(who, title, work) {
      signal.throwIfAborted()
      update(title)
      const prev = c.steps.at(-1)
      const { task } = await team.tasks.create(channel, {
        text: title,
        needs: prev ? [prev.id] : [],
        noSync: true,
        labels: { department: who },
      })
      const step = { id: task.id, title, who, state: 'working' }
      c.steps.push(step)
      const agent = team.as(who)
      const held = await agent.tasks.claim(task.id, { lease: 300 })
      try {
        const [value, text] = await work()
        signal.throwIfAborted()
        await agent.reply(task.id, text)
        await held.complete(text)
        Object.assign(step, { state: 'done', text })
        return value
      } catch (e) {
        step.state = 'stopped'
        await team.tasks.cancel(task.id, 'Discovery stopped').catch(() => {})
        throw e
      }
    }
    try {
      let useFactory = ai
      const choose = async (kind, input) => {
        if (!useFactory) return kind === 'sections' ? input.map((_, i) => i) : []
        update(
          kind === 'sections'
            ? 'Factory is choosing ERP sections'
            : 'Factory is mapping business fields',
        )
        try {
          return await plan(kind, input, signal)
        } catch {
          signal.throwIfAborted()
          if (c.demo) {
            useFactory = false
            update('Factory unavailable · reading Northline with local rules')
            return kind === 'sections' ? input.map((_, i) => i) : []
          }
          throw new UserError(
            'Factory could not complete discovery. Retry or use local column matching.',
          )
        }
      }
      const source = await stage('discovery', 'Inspect signed-in ERP lists', async () => {
        const data = await scan(c.context, c.origin, choose, signal, update)
        return [data, data.pages + ' pages inspected · ' + data.tables.length + ' tables found']
      })
      const result = await stage(useFactory ? 'factory' : 'mapping', 'Map business fields', async () => {
        const columns = source.tables.map(({ name, headers }) => ({ name, headers }))
        const model = await choose('columns', columns)
        const result = assemble(source.tables, model)
        check(
          result.tables.some((t) => t.records.length),
          'No matching records. Open a populated order or inventory list in Chrome and retry.',
        )
        return [
          result,
          result.orderCount +
            ' order rows · ' +
            result.products +
            ' products · ' +
            result.customers +
            ' customers',
        ]
      })
      const designPlan = await stage(
        useFactory ? 'factory' : 'mapping',
        'Build the twin workspace',
        async () => {
          const layout = await design({ ...result, origin: c.origin }, c.demo, useFactory, signal)
          return [
            layout,
            layout.order.length + ' modules · ' + (layout.factory ? 'Factory Droid' : 'local layout'),
          ]
        },
      )
      const twin = await stage('audit', 'Verify the digital twin', async () => {
        const data = {
          ...result,
          design: { ...designPlan, fallback: designPlan.fallback || (ai && !useFactory) },
          warnings: [...source.warnings, ...result.warnings],
          id: randomUUID(),
          at: Date.now(),
          origin: c.origin,
          ai: useFactory,
          pages: source.pages,
        }
        if (!c.demo && data.rows.length) {
          try {
            db.preview(data.rows)
          } catch (e) {
            if (!(e instanceof UserError)) throw e
            data.warnings.push(e.message)
          }
        }
        return [data, data.rows.length + ' candidate orders · ' + data.warnings.length + ' review notes']
      })
      signal.throwIfAborted()
      check(Date.now() < c.until, 'Sign in to Relay again.')
      const snapshot = { ...twin, steps: c.steps }
      if (c.demo) c.snapshot = snapshot
      else db.saveTwin(snapshot)
      c.phase = 'ready'
    } catch (e) {
      c.phase = 'signin'
      c.error =
        e instanceof UserError ? e.message : 'Discovery stopped. Check the ERP tab and try again.'
    } finally {
      c.progress = ''
      if (connection === c) touch(c)
    }
  }
  async function handle(d, owner, until) {
    check(!!owner && until > Date.now(), 'Unlock the company workspace.')
    if (connection && connection.until <= Date.now()) await disconnect(connection.owner)
    if (d.action === 'status') return status(owner)
    check(
      !connection || connection.owner === owner,
      'Another Relay session is using the connector. Close that browser first.',
    )
    if (d.action === 'connect' || d.action === 'demo') {
      check(!connection, 'Disconnect the current browser first.')
      const demo = d.action === 'demo'
      const url = demo ? null : erpURL(d.url)
      const c = {
        owner,
        until,
        demo,
        origin: url?.origin,
        phase: 'opening',
        controller: new AbortController(),
        steps: [],
      }
      connection = c
      try {
        if (demo) {
          c.server = await startDemo()
          if (connection !== c) {
            await c.server.close()
            throw new UserError('Demo closed. Reconnect to start again.')
          }
          c.origin = c.server.url.origin
        }
        const { browser, context } = await launch(demo ? c.server.url : url)
        if (connection !== c || Date.now() >= until) {
          await browser.close()
          throw new UserError('Session closed. Reconnect to start again.')
        }
        Object.assign(c, { browser, context, phase: 'signin' })
        browser.once('disconnected', () => {
          if (connection === c) void disconnect(owner)
        })
        touch(c)
      } catch (e) {
        if (connection === c) await disconnect(owner)
        throw e
      }
    } else if (d.action === 'scan') {
      const c = connection
      check(c && ['signin', 'ready'].includes(c.phase), 'Open the ERP and finish signing in first.')
      check(d.confirm === true, 'Confirm that sign-in is complete.')
      check(
        !d.ai || process.env.FACTORY_API_KEY?.trim(),
        'Set a Factory API key or choose local matching.',
      )
      Object.assign(c, { phase: 'scanning', steps: [], error: '', progress: 'Starting discovery' })
      touch(c)
      void build(c, d.ai === true)
    } else if (d.action === 'disconnect') {
      await disconnect(owner)
    } else if (d.action === 'forget') {
      check(!connection, 'Disconnect Chrome before removing the saved snapshot.')
      check(db.get('erpTwin')?.id === d.id && !!d.id, 'Snapshot changed. Refresh first.')
      db.saveTwin(null)
    } else if (d.action === 'import') {
      check(!connection?.demo, 'Demo scans are preview only.')
      const twin = db.get('erpTwin')
      check(
        connection?.phase !== 'scanning' && !!twin && twin.id === d.id && d.confirm === true,
        'Review the latest snapshot first.',
      )
      check(twin.rows.length > 0, 'No importable orders.')
      const count = db.write({ op: 'import', rows: twin.rows, revision: d.previewRevision })
      return { ...status(owner), count }
    } else throw new UserError('Unknown connector action.')
    return status(owner)
  }
  return {
    handle,
    disconnect,
    connected: () => !!connection,
    progress: (owner) =>
      connection?.owner === owner
        ? {
            phase: connection.phase,
            progress: connection.progress,
            error: connection.error,
            steps: connection.steps,
          }
        : null,
    preview: (owner) =>
      connection?.demo && connection.owner === owner && connection.snapshot
        ? { snapshot: connection.snapshot, layout: connection.layout }
        : undefined,
    customizePreview(owner, layout) {
      check(connection?.demo && connection.owner === owner && connection.snapshot, 'Demo preview ended.')
      connection.layout = layout
    },
  }
}
