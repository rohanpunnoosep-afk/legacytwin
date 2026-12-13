import { createUIMessageStream, createUIMessageStreamResponse } from 'ai'
import { contextFor } from './access.mjs'
import { answerTwin } from './twin-agent.mjs'
import { UserError, check } from './store.mjs'

export function chat(ctx, owner, d, signal) {
  check(!d.ai || !!process.env.FACTORY_API_KEY?.trim(), 'Factory is not configured.')
  const { sources, nav } = contextFor(ctx, owner)
  check(nav.snapshot === d.snapshot, 'The snapshot changed. Refresh the workspace.')
  check(!ctx.analyzing, 'An analysis is already running.')
  ctx.analyzing = true
  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      try {
        writer.write({ type: 'start' })
        writer.write({
          type: 'data-progress',
          data: d.ai ? 'Droid is planning a query…' : 'Checking local records…',
          transient: true,
        })
        const result = await answerTwin({
          team: ctx.board.team,
          sources,
          question: d.question,
          previous: typeof d.previous === 'string' ? d.previous.slice(0, 1200) : undefined,
          ai: d.ai === true,
          signal,
        })
        check(contextFor(ctx, owner).nav.snapshot === nav.snapshot, 'The snapshot changed. Ask again.')
        if (result.route) {
          check(
            !nav.demo || result.route === 'connect',
            'The demo is read-only. End the demo before submitting work.',
          )
          writer.write({
            type: 'data-route',
            data: { route: result.route, question: d.question, ai: d.ai === true },
          })
        } else writer.write({ type: 'data-records', data: result })
        writer.write({ type: 'finish' })
      } finally {
        ctx.analyzing = false
      }
    },
    onError: (e) => (e instanceof UserError ? e.message : 'Could not finish this query. Try again.'),
  })
  return createUIMessageStreamResponse({ stream, headers: { 'Cache-Control': 'no-store' } })
}
