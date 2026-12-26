import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

export interface SentEmail { from: string, to: string[], reply_to?: string, subject: string, html: string, text: string }

/**
 * Stands in for the Resend API: `POST /emails` records, `GET /inbox?to=` reads back.
 * Lives in the Playwright main process; test workers read it over HTTP.
 */
export async function startFakeResend() {
  const emails = new Map<string, SentEmail>()
  const server = createServer(async (request, response) => {
    const url = new URL(request.url!, 'http://localhost')
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(JSON.stringify(body))
    }
    if (request.method === 'GET' && url.pathname === '/inbox') {
      const to = url.searchParams.get('to')
      return reply(200, [...emails.values()].filter(email => email.to.includes(to!)))
    }
    if (request.method === 'POST' && url.pathname === '/emails') {
      let raw = ''
      for await (const chunk of request) raw += chunk
      // Like Resend: the same idempotency key is accepted again but delivered once.
      const key = String(request.headers['idempotency-key'])
      if (!emails.has(key)) emails.set(key, JSON.parse(raw))
      return reply(200, { id: `email_${key}` })
    }
    reply(404, { name: 'not_found' })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => new Promise<void>((resolve) => {
      server.close(() => resolve())
      server.closeAllConnections()
    })
  }
}
