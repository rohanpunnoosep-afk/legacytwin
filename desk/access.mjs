import { randomBytes, randomUUID, createHash } from 'node:crypto'
import { z } from 'zod'
import { check, UserError } from './store.mjs'
import { assemble, heading, sections } from './twin.mjs'
import { query } from './twin-agent.mjs'
import { sidebar } from './sidebar.mjs'
import { ledgerSources } from './module-fields.mjs'

const grants = (globalThis[Symbol.for('relay.grants')] ??= new Map())
const digest = (s) => createHash('sha256').update(s).digest('hex')
export function revoke(scope, owner) {
  for (const [key, g] of grants)
    if ((scope === g.scope && owner === g.owner) || g.expires <= Date.now()) grants.delete(key)
}
export function issue(ctx, scope, owner, until, stage = false) {
  revoke(scope, owner)
  const key = randomBytes(32).toString('hex')
  const expires = Math.min(until ?? Infinity, Date.now() + 3600000)
  const demo = !!ctx.erp?.preview(owner)
  const snapshot = (ctx.erp?.preview(owner)?.snapshot ?? ctx.db.get('erpTwin'))?.id
  grants.set(digest(key), { scope, owner, expires, ctx, stage: stage && !demo, demo, snapshot })
  return { key, expires, stage: stage && !demo }
}
const name = z.string().trim().min(1).max(80)
const scalar = z.union([z.string().max(160), z.number().finite()])
const order = z.strictObject({
  order_id: name,
  sku: name,
  product: name,
  customer: name,
  unit_price: scalar,
  stock: scalar.optional(),
})
const table = z.strictObject({
  name: z.enum(sections),
  headers: z.array(name).min(1).max(40),
  rows: z.array(z.array(scalar).min(1).max(40)).min(1).max(3000),
})
const tool = (description, shape, execute, stage = false) => ({
  description,
  input: z.strictObject(shape),
  execute,
  stage,
})
export function contextFor(ctx, owner) {
  const preview = ctx.erp?.preview(owner)
  const twin = preview?.snapshot ?? ctx.db.get('erpTwin')
  const nav = sidebar(preview?.layout ?? ctx.db.get('sidebar'), twin, !!preview)
  const state = ctx.ops.snapshot()
  const sources = [...nav.sources, ...(preview ? [] : ledgerSources(state))]
  return { ctx, state, sources, twin, nav, preview }
}

function stageInput({ ctx, preview, state, twin }, draft) {
  check(!preview && !ctx.busy, 'Intake is unavailable in a demo preview or during a write.')
  const id = randomUUID()
  ctx.db.stageInput({ id, at: Date.now(), revision: state.revision, snapshot: twin?.id ?? '', ...draft })
  return { id, status: 'pending', count: draft.count, message: 'Review this intake in Digital twin.' }
}
const tools = {
  describe_twin: tool(
    'List sources, fields, modules and snapshot information. ERP sources precede local ledger data.',
    {},
    ({ sources, state, nav, twin, preview }) => ({
      snapshot: nav.snapshot,
      at: nav.at,
      demo: nav.demo,
      revision: preview ? undefined : state.revision,
      sources: sources.map(({ id, label, columns, rows }) => ({
        id,
        label,
        columns,
        count: rows.length,
      })),
      modules: nav.items.filter((m) => !m.hidden && (!preview || m.source?.startsWith('table-'))),
      warnings: twin?.warnings ?? [],
      steps: twin?.steps ?? [],
    }),
  ),
  read_records: tool(
    'Extract a page of records or grouped counts. Use source IDs from describe_twin. field and value select an exact match. search matches a substring.',
    {
      source: name,
      columns: z.array(name).min(1).max(40).optional(),
      search: name.optional(),
      field: name.optional(),
      value: z.string().max(160).optional(),
      groupBy: name.optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(200).optional(),
    },
    ({ sources }, d) => {
      check(!!d.field === (d.value !== undefined), 'Provide both field and value.')
      return query(sources, d)
    },
  ),
  linked_records: tool(
    'Trace an exact SKU, order ID or customer across every matching source.',
    { field: z.enum(['sku', 'order_id', 'customer']), value: name },
    ({ sources }, d) => ({
      matches: sources
        .filter((s) => s.columns.includes(d.field))
        .map((s) => query(sources, { source: s.id, ...d, limit: 10 }))
        .filter((t) => t.count),
    }),
  ),
  inspect_work: tool(
    'Read current queues, policy and recent request outcomes. No decisions can be made here.',
    {},
    ({ state, preview }) => {
      check(!preview, 'Work queues are unavailable during a demo preview.')
      return {
        queues: state.queues,
        policy: state.rule,
        requests: state.requests.map(({ id, status, answer, request, steps }) => ({
          id,
          status,
          answer,
          request,
          steps,
        })),
      }
    },
  ),
  stage_orders: tool(
    'Validate order lines or CSV and submit one batch for human review. Does not import or overwrite records.',
    { rows: z.union([z.string().min(1).max(2000000), z.array(order).min(1).max(3000)]) },
    (c, { rows }) => {
      const { list, skipped, products } = c.ctx.db.preview(rows)
      check(list.length, 'No new orders.')
      return stageInput(c, {
        kind: 'orders',
        rows,
        count: list.length,
        skipped,
        sample: list.slice(0, 6),
        products: products.length,
      })
    },
    true,
  ),
  stage_twin: tool(
    'Propose replacement of the ERP snapshot from labeled lists. Submit headers and matching rows. Requires human review in Relay.',
    { tables: z.array(table).min(1).max(24) },
    (c, { tables }) => {
      const count = tables.reduce((n, t) => n + t.rows.length, 0)
      check(count <= 3000, 'Use up to 3,000 records.')
      const normalized = tables.map((t) => ({
        name: t.name,
        headers: t.headers.map(heading),
        rows: t.rows.map((row) => row.map(String)),
      }))
      const data = assemble(normalized)
      check(
        data.tables.length === tables.length &&
          data.tables.every(
            (t, i) =>
              t.columns.length === tables[i].headers.length &&
              t.records.length === tables[i].rows.length,
          ),
        'Use supported, distinct business fields and matching rows. Check for empty or unmapped cells.',
      )
      return stageInput(c, { kind: 'twin', count, data })
    },
    true,
  ),
  request_work: tool(
    'Submit an operations request for the local Board team. Proposed ledger changes require operator approval.',
    { request: z.string().trim().min(1).max(1200) },
    async ({ ctx, preview }, d) => {
      check(!preview && !ctx.busy, 'Operations are unavailable during a preview or write.')
      return { id: await ctx.ops.start({ ...d, ai: false }) }
    },
    true,
  ),
}
function enabled(stage, demo = false) {
  return Object.entries(tools).filter(
    ([key, v]) => (stage || !v.stage) && !(demo && key === 'inspect_work'),
  )
}
export function catalog(stage, demo = false) {
  return enabled(stage, demo).map(([name, t]) => ({
    name,
    description: t.description,
    inputSchema: z.toJSONSchema(t.input),
    annotations: { readOnlyHint: !t.stage, destructiveHint: false },
  }))
}
export async function executeTool(grant, name, args) {
  const t = enabled(grant.stage, grant.demo).find(([k]) => k === name)?.[1]
  check(t, 'Tool unavailable for this key.')
  const parsed = t.input.safeParse(args)
  check(parsed.success, 'Invalid tool arguments. Check the tool schema.')
  const c = contextFor(grant.ctx, grant.owner)
  check(
    !!c.preview === grant.demo &&
      c.twin?.id === grant.snapshot &&
      grant.expires > Date.now() &&
      [...grants.values()].includes(grant),
    'Snapshot changed. Reconnect your agent.',
  )
  return t.execute(c, parsed.data)
}

const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
async function mcp(req, grant, body) {
  const { McpServer } = await import('@modelcontextprotocol/sdk/server/mcp.js')
  const { WebStandardStreamableHTTPServerTransport } =
    await import('@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js')
  const server = new McpServer({ name: 'relay-digital-twin', version: '1.0.0' })
  for (const [name, t] of enabled(grant.stage, grant.demo)) {
    server.registerTool(
      name,
      {
        description: t.description,
        inputSchema: t.input,
        annotations: { readOnlyHint: !t.stage, destructiveHint: false },
      },
      async (args) => {
        try {
          const data = await executeTool(grant, name, args)
          return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data }
        } catch (e) {
          return {
            isError: true,
            content: [{ type: 'text', text: e instanceof UserError ? e.message : 'Tool failed.' }],
          }
        }
      },
    )
  }
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  try {
    await server.connect(transport)
    const response = await transport.handleRequest(req, { parsedBody: body })
    response.headers.set('Cache-Control', 'no-store')
    return response
  } finally {
    await server.close()
  }
}

export async function gateway(req, protocol = 'api') {
  const host = req.headers.get('host'),
    origin = req.headers.get('origin')
  if (!/^127\.0\.0\.1:\d+$/.test(host) || (origin && origin !== 'http://' + host))
    return json({ error: 'Local Relay only.' }, 403)
  const key = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('authorization') ?? '')?.[1]
  const grant = key && grants.get(digest(key))
  if (
    !grant ||
    grant.expires <= Date.now() ||
    (grant.ctx.erp?.preview(grant.owner)?.snapshot ?? grant.ctx.db.get('erpTwin'))?.id !== grant.snapshot
  )
    return json({ error: 'Create a new key in Agent access.' }, 401)
  try {
    if (req.method === 'GET')
      return json({ scope: grant.scope, tools: catalog(grant.stage, grant.demo) })
    if (!req.headers.get('content-type')?.includes('application/json'))
      return json({ error: 'Use JSON.' }, 415)
    let size = 0,
      parts = []
    for await (const part of req.body ?? []) {
      size += part.length
      if (size > 2500000) return json({ error: 'Maximum payload is 2.5 MB.' }, 413)
      parts.push(part)
    }
    const body = JSON.parse(Buffer.concat(parts).toString())
    if (protocol === 'mcp') return await mcp(req, grant, body)
    return json(await executeTool(grant, body?.tool, body?.arguments ?? {}))
  } catch (e) {
    if (e instanceof SyntaxError) return json({ error: 'Invalid JSON.' }, 400)
    if (e instanceof UserError) return json({ error: e.message }, 422)
    console.error('Agent access failed', e.name, e.code)
    return json({ error: 'Agent request failed.' }, 500)
  }
}
