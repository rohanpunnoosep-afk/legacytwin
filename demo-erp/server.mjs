import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { login, workspace, demoUser, demoPassword } from './screens.mjs'

export async function startDemo(port = 0) {
  // No ERP API. The only way to read the fixture over HTTP is through its HTML.
  const sessions = new Map()
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    )
    const fail = (code) => res.writeHead(code).end('Request rejected')
    const redirect = () => res.writeHead(303, { location: '/' }).end()
    if (req.headers.host !== url.host || !req.url.startsWith('/')) return fail(403)
    const target = new URL(url.origin + req.url)
    const token = req.headers.cookie?.match(/(?:^|; *)northline=([a-f0-9-]+)/)?.[1]
    if (req.method === 'POST') {
      if (req.headers.origin !== url.origin) return fail(403)
      if (target.pathname === '/logout') {
        sessions.delete(token)
        res.setHeader('Set-Cookie', 'northline=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0')
        return redirect()
      }
      if (target.pathname !== '/login') return fail(404)
      let body = ''
      try {
        for await (const chunk of req) {
          body += chunk
          if (body.length > 512) return fail(413)
        }
      } catch {
        return fail(400)
      }
      const input = new URLSearchParams(body)
      if (input.get('user') !== demoUser || input.get('password') !== demoPassword)
        return res.writeHead(401).end(login(true))
      for (const [key, expiry] of sessions) if (expiry <= Date.now()) sessions.delete(key)
      sessions.delete(token)
      const id = randomUUID()
      sessions.set(id, Date.now() + 3600000)
      res.setHeader(
        'Set-Cookie',
        'northline=' + id + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600',
      )
      return redirect()
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405)
    if (!(sessions.get(token) > Date.now()))
      return target.pathname === '/' ? res.end(login()) : redirect()
    const html = workspace(target)
    return html ? res.end(html) : fail(404)
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  const url = new URL('http://127.0.0.1:' + server.address().port + '/')
  return {
    url,
    close: () =>
      new Promise((resolve) => {
        server.close(resolve)
        server.closeAllConnections()
      }),
  }
}
