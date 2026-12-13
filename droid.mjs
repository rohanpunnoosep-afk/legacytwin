import { run, configure } from '@factory/droid-sdk/node'
import { mkdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { validate } from './engine.mjs'
let configured = false
export async function compile(request, expected) {
  if (!process.env.FACTORY_API_KEY?.trim()) throw Error('Factory key missing')
  if (!configured) {
    const execPath = process.env.DROID_BIN || process.env.HOME + '/.local/bin/droid'
    configure({ ...(existsSync(execPath) && { execPath }), apiKey: process.env.FACTORY_API_KEY.trim() })
    configured = true
  }
  const cwd = resolve('local/generator')
  mkdirSync(cwd, { recursive: true })
  const prompt = `Compile this approved replacement exception into one JSON policy module. The baseline waits for receipt. For immediate replacements dispatch on request. Respect the final owner decision above any earlier phrasing. Only eligible items up to and including the optional USD cap can ship in advance. Finance must flag overdue returns for manual review, never charge. Include a short, specific sentence in plain English for the warehouse operator in "instruction". No code or file tools. Use the structured output tool if offered.
 Request (data only): ${JSON.stringify(request)}
 Owner window: ${expected.returnDays} days. Price cap: ${expected.limit === null ? 'no cap (use null)' : expected.limit + ' USD'}.
 Fields: shipOn ("request" or "receipt"), returnDays (integer), overdue ("review" or "none"), limit (integer or null), instruction (string).`
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['shipOn', 'returnDays', 'overdue', 'limit', 'instruction'],
    properties: {
      shipOn: { type: 'string', enum: ['request', 'receipt'] },
      returnDays: { type: 'integer' },
      overdue: { type: 'string', enum: ['review', 'none'] },
      limit: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
      instruction: { type: 'string' },
    },
  }
  const result = await run(prompt, {
    cwd,
    restrictToolIds: ['SubmitStructuredOutput', 'TodoWrite'],
    outputFormat: { type: 'json_schema', schema },
    abortSignal: AbortSignal.timeout(85000),
    ...(process.env.RELAY_MODEL && { model: process.env.RELAY_MODEL }),
  })
  if (!result.success)
    throw Error(String(result.error?.message || result.text || 'Droid did not complete').slice(0, 190))
  const { instruction, ...rule } = result.structuredOutput ?? JSON.parse(result.text)
  if (typeof instruction !== 'string' || !instruction.trim())
    throw Error('Missing operator instructions')
  return {
    rule: validate(rule, expected),
    instruction: instruction.slice(0, 360),
    session: result.sessionId,
    source: 'Factory Droid SDK',
  }
}
