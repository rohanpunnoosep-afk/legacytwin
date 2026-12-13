import { gateway } from '../../../desk/access.mjs'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export function POST(req: Request) {
  return gateway(req, 'mcp')
}
