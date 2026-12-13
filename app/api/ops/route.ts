import { handle } from '../../../desk/backend.mjs'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export async function POST(req: Request) {
  return handle(req)
}
