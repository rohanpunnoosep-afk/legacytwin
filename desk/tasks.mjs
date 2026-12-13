import { board } from '@vercel/board'
import { local } from '@vercel/board/backend-local'
import { parseRequest, proposed, replay, validate } from '../engine.mjs'
import { compile } from '../droid.mjs'
import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
export function createLab({
  memory = false,
  generator = compile,
  dir = 'local',
  audit,
  live = false,
  watch,
} = {}) {
  if (!memory) mkdirSync(dir, { recursive: true })
  const backend = local({ memory, dir: dir + '/board' }),
    team = board({ backend, watch })
  const runs = new Map(),
    busy = new Set()
  function save(run) {
    runs.set(run.id, run)
    if (!memory) writeFileSync(dir + '/' + run.id + '.json', JSON.stringify(run), { mode: 0o600 })
  }
  function get(id) {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw Error('Unknown change')
    const file = dir + '/' + id + '.json'
    if (!memory && !runs.has(id) && existsSync(file)) runs.set(id, JSON.parse(readFileSync(file)))
    if (!runs.has(id)) throw Error('Unknown change')
    return runs.get(id)
  }
  async function task(r, who, text, needs = []) {
    const { task } = await team.tasks.create('relay/' + r.id, {
      text,
      noSync: true,
      labels: { department: who },
      needs,
    })
    r.tasks.push({ id: task.id, who })
    save(r)
    return task.id
  }
  async function work(r, who, text, result, needs = []) {
    const id = await task(r, who, text, needs)
    const agent = team.as(who),
      held = await agent.tasks.claim(id)
    await agent.reply(id, result)
    await held.complete(result)
    return id
  }
  async function inspect(id) {
    const r = get(id)
    const tasks = await Promise.all(
      r.tasks.map(async (ref) => {
        const { message: m, replies } = await team.thread(ref.id)
        return {
          who: ref.who,
          id: m.id,
          title: m.text,
          state: m.task.state,
          needs: m.task.needs,
          claimed: m.task.epoch > 0,
          result: m.task.result || m.task.blocked?.reason || '',
          notes: replies.map((p) => ({ by: p.author.handle, text: p.text })),
        }
      }),
    )
    return { ...r, tasks }
  }
  async function intake(request) {
    const spec = parseRequest(request)
    const r = { id: randomUUID(), request, spec, stage: 'decision', tasks: [] }
    const estimate = audit?.(spec)
    const a = await work(
      r,
      'support',
      request,
      estimate
        ? 'Reviewed ' +
            estimate.orders +
            ' unused order lines. ' +
            estimate.eligible +
            ' meet the proposed terms.'
        : 'Open a replacement case before the original is received.',
    )
    const b = await work(
      r,
      'inventory',
      'Check stock and protect ordinary orders',
      estimate
        ? estimate.available +
            ' eligible orders could be reserved together. ' +
            (estimate.eligible - estimate.available) +
            ' would wait for stock.'
        : 'Reserve one available unit per eligible case. Block shipment when stock is empty.',
      [a],
    )
    const c = await work(
      r,
      'shipping',
      'Change the dispatch trigger',
      'Ship reserved units before receipt ' +
        (spec.limit === null ? 'at any price' : 'up to $' + spec.limit) +
        '. Other orders require the original first.',
      [b],
    )
    const f = await task(r, 'finance', 'Choose the return deadline', [c])
    await team
      .as('finance')
      .reply(f, 'Confirm the proposed ' + spec.returnDays + '-day window before generation.')
    await team.tasks.block(f, 'Waiting for the owner to set a return window.')
    r.finance = f
    save(r)
    return inspect(r.id)
  }
  async function change(id, op, input = {}) {
    const r = get(id)
    if (busy.has(id)) throw Error('Change in progress')
    busy.add(id)
    try {
      if (op === 'discard' && ['decision', 'review', 'failed'].includes(r.stage)) {
        for (const t of (await inspect(id)).tasks)
          if (!['completed', 'canceled'].includes(t.state))
            await team.tasks.cancel(t.id, 'Discarded by owner')
        r.stage = 'discarded'
      } else if (op === 'build' && ['decision', 'failed'].includes(r.stage)) {
        const expected = proposed(input.days, input.limit ?? null)
        validate(expected, expected)
        if (r.stage === 'decision') {
          await team.tasks.unblock(r.finance)
          const h = await team.as('finance').tasks.claim(r.finance)
          const answer = `Owner chose ${expected.returnDays} days and ${expected.limit === null ? 'no cap' : 'a $' + expected.limit + ' cap'}. Flag late returns for review without charging.`
          await team.as('owner').reply(r.finance, answer)
          await h.complete(answer)
        } else if (JSON.stringify(expected) !== JSON.stringify(r.expected))
          throw Error('Retry with the same terms')
        r.expected = expected
        r.stage = 'building'
        const gen = await task(r, 'factory', 'Generate the replacement module', [r.finance])
        const worker = team.as('factory'),
          held = await worker.tasks.claim(gen, { lease: 180 })
        try {
          const out = await generator(r.request, expected)
          validate(out.rule, expected)
          r.artifact = out
          await worker.reply(gen, out.instruction)
          await held.complete(out.source + ' · ' + JSON.stringify(out.rule))
        } catch {
          await worker.reply(gen, 'Generation failed or the result violated the owner constraints.')
          await team.tasks.cancel(gen, 'No valid module was produced.')
          r.stage = 'failed'
          save(r)
          return inspect(id)
        }
        const qa = await task(r, 'audit', 'Verify policy and calculate eligibility across the order book', [
          gen,
        ])
        const reviewer = team.as('audit'),
          h = await reviewer.tasks.claim(qa)
        const report = audit ? audit(r.artifact.rule) : replay(r.artifact.rule)
        r.report = report
        const result =
          report.summary ||
          `${report.checks.filter((c) => c[1]).length}/${report.checks.length} checks passed. ${report.unchanged} standard orders unchanged. ${report.next.instant} advance replacements.`
        await reviewer.reply(qa, result)
        await h.complete(result)
        r.approval = await task(r, 'owner', 'Approve the new policy for future cases', [qa])
        await team.tasks.block(
          r.approval,
          report.passed ? 'Owner approval required.' : 'Replay failed. Discard and revise the conditions.',
        )
        r.stage = 'review'
      } else if (op === 'approve' && r.stage === 'review' && r.report.passed) {
        await team.tasks.unblock(r.approval)
        const h = await team.as('owner').tasks.claim(r.approval)
        await h.complete('Owner approved the release for new cases.')
        r.stage = 'approved'
      } else if (op === 'rollback' && r.stage === 'approved') {
        await work(
          r,
          'owner',
          'Roll back the replacement module',
          'Restore the previous policy for future cases. Existing cases retain their original terms.',
          [r.approval],
        )
        r.stage = 'rolledback'
      } else throw Error('Invalid transition')
      save(r)
      return inspect(id)
    } finally {
      busy.delete(id)
    }
  }
  return { team, intake, change, inspect, close: () => backend.close() }
}
