import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

export const PAYSTACK_SECRET_KEY = 'sk_test_e2e'

export interface PaystackTransaction {
  reference: string, amount: number, currency: string, email: string, callback_url: string, metadata: string
  subaccount?: string, transaction_charge?: number, bearer?: string
  status: string, channel: string, paid_at: string | null
}

/**
 * Stands in for the Paystack API and its hosted payment page. `GET /test/:reference` reads a
 * transaction back and `POST /test/:reference` changes it, for tests that do not use the page.
 */
export async function startFakePaystack() {
  const transactions = new Map<string, PaystackTransaction>()
  const subaccounts = new Map<string, Record<string, unknown>>()
  let down = false

  const server = createServer(async (request, response) => {
    const url = new URL(request.url!, 'http://localhost')
    const [, first, second, third] = url.pathname.split('/')
    const reply = (status: number, data: unknown, message = 'ok') => {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ status: status < 400, message, data }))
    }
    if (first === 'favicon.ico') {
      response.writeHead(204)
      return response.end()
    }
    let raw = ''
    for await (const chunk of request) raw += chunk
    const body = raw ? JSON.parse(raw) : {}

    if (first === 'pay') {
      const transaction = transactions.get(second!)!
      if (third !== 'complete') {
        response.writeHead(200, { 'content-type': 'text/html' })
        const { cancel_action: cancel } = JSON.parse(transaction.metadata)
        return response.end(`<h1>Pay ${transaction.currency} ${transaction.amount / 100}</h1><a href="/pay/${second}/complete">Pay now</a> <a href="${cancel}">Cancel payment</a>`)
      }
      Object.assign(transaction, { status: 'success', paid_at: new Date().toISOString() })
      response.writeHead(302, { location: `${transaction.callback_url}?trxref=${second}&reference=${second}` })
      return response.end()
    }
    if (first === 'test') {
      if (request.method === 'POST') Object.assign(transactions.get(second!)!, body)
      return reply(200, transactions.get(second!))
    }

    if (down) return reply(503, null, 'down')
    if (request.headers.authorization !== `Bearer ${PAYSTACK_SECRET_KEY}`) return reply(401, null, 'Invalid key')
    const route = `${request.method} /${first}${second && first !== 'subaccount' ? `/${second}` : ''}`
    switch (route) {
      case 'POST /transaction/initialize': {
        if (transactions.has(body.reference)) return reply(400, null, 'Duplicate Transaction Reference')
        transactions.set(body.reference, { ...body, status: 'abandoned', channel: 'card', paid_at: null })
        return reply(200, { authorization_url: `${address}/pay/${body.reference}`, access_code: 'x', reference: body.reference })
      }
      case 'GET /transaction/verify': {
        const transaction = transactions.get(decodeURIComponent(third!))
        return transaction ? reply(200, transaction) : reply(400, null, 'Transaction reference not found.')
      }
      case 'GET /bank':
        return reply(200, [{ code: '058', name: 'Guaranty Trust Bank', active: true }, { code: '044', name: 'Access Bank' }, { code: '044', name: 'Access Bank' }])
      case 'GET /bank/resolve': {
        const number = url.searchParams.get('account_number')!
        return number === '0000000000' ? reply(422, null, 'Could not resolve account name') : reply(200, { account_number: number, account_name: 'ADA BEAUTY LTD', bank_id: 9 })
      }
      case 'POST /subaccount': {
        const code = `ACCT_${subaccounts.size + 1}`
        subaccounts.set(code, body)
        return reply(201, { subaccount_code: code })
      }
      case 'PUT /subaccount':
        subaccounts.set(second!, body)
        return reply(200, { subaccount_code: second })
    }
    reply(404, null, 'not found')
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return {
    url: address,
    transactions,
    subaccounts,
    setDown: (value: boolean) => { down = value },
    close: () => new Promise<void>((resolve) => {
      server.close(() => resolve())
      server.closeAllConnections()
    })
  }
}
