/**
 * Fills a LOCAL database with a realistic tenant for development. Insert-only: it stops
 * if the demo business already exists.
 * Login: demo@bookflow.test / demo-password-1   Page: /ada-beauty
 */
import { randomUUID } from 'node:crypto'
import { hashPassword } from 'better-auth/crypto'
import pg from 'pg'

const url = process.env.DATABASE_URL ?? ''
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
  console.error('Refusing to seed: DATABASE_URL must point to localhost.')
  process.exit(1)
}

const client = new pg.Client({ connectionString: url })
await client.connect()

async function insert(table: string, row: Record<string, unknown>): Promise<string> {
  const keys = Object.keys(row)
  const columns = keys.map(key => `"${key}"`).join(', ')
  const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ')
  const { rows } = await client.query(`INSERT INTO "${table}" (${columns}) VALUES (${placeholders}) RETURNING *`, Object.values(row))
  return rows[0].id
}

// Deterministic pseudo-random data keeps screenshots and bug reports reproducible.
let state = 7
const random = () => (state = (state * 16807) % 2147483647) / 2147483647
const pick = <T>(items: T[]): T => items[Math.floor(random() * items.length)]!

const DAY = 86_400_000
/** Lagos is UTC+1 all year. */
const lagos = (dayOffset: number, minutes: number) => {
  const today = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10)
  return new Date(Date.parse(`${today}T00:00:00+01:00`) + dayOffset * DAY + minutes * 60_000)
}
const isoWeekday = (date: Date) => new Date(date.getTime() + 3_600_000).getUTCDay() || 7

async function createUser(name: string, email: string, password: string) {
  const id = await insert('user', { name, email, email_verified: true })
  await insert('account', { user_id: id, account_id: id, provider_id: 'credential', password })
  return id
}

const SERVICES = [
  { name: 'Bridal makeup', description: 'Full bridal look with lashes, trial included.', price: 15_000_000, deposit: 5_000_000, minutes: 120, buffer: 0 },
  { name: 'Event glam', description: 'Owambe-ready makeup that lasts all night.', price: 4_500_000, deposit: 1_500_000, minutes: 90, buffer: 15 },
  { name: 'Soft glam', description: 'Light, natural finish for shoots and dinners.', price: 3_000_000, deposit: 0, minutes: 60, buffer: 0 },
  { name: 'Gele tying', description: null, price: 1_000_000, deposit: 0, minutes: 30, buffer: 0 }
]
const CUSTOMERS = [
  'Chioma Eze', 'Funke Adeyemi', 'Halima Yusuf', 'Ngozi Obi', 'Simi Balogun', 'Zainab Musa',
  'Ife Oladipo', 'Kemi Lawal', 'Uche Nnamdi', 'Bisi Cole', 'Amara Udo', 'Teni Ojo'
]

async function seed(): Promise<number> {
  const password = await hashPassword('demo-password-1')
  const ownerId = await createUser('Ada Okafor', 'demo@bookflow.test', password)
  const staffUserId = await createUser('Tolu Bello', 'staff@bookflow.test', password)

  const businessId = await insert('businesses', {
    name: 'Ada Beauty Studio',
    slug: 'ada-beauty',
    category: 'makeup_artist',
    city: 'Lagos',
    address: '14 Admiralty Way, Lekki Phase 1',
    description: 'Bridal, editorial and event makeup in Lekki. Studio sessions and home service across Lagos.',
    email: 'hello@adabeauty.test',
    phone: '0803 555 0142'
  })
  await client.query('INSERT INTO business_settings (business_id, cancellation_policy, booking_instructions) VALUES ($1, $2, $3)', [
    businessId,
    'Deposits are non-refundable for cancellations made less than 24 hours before the appointment.',
    'Please arrive with a clean, moisturised face. Deposits can be paid by bank transfer; we will send details on confirmation.'
  ])
  await insert('subscriptions', { business_id: businessId, plan_id: 'professional', current_period_end: new Date(Date.now() + 25 * DAY) })
  await insert('business_memberships', { business_id: businessId, user_id: ownerId, role: 'owner' })
  await insert('business_memberships', { business_id: businessId, user_id: staffUserId, role: 'staff' })
  for (const weekday of [1, 2, 3, 4, 5, 6]) {
    await client.query('INSERT INTO business_hours VALUES ($1, $2, $3, $4)', [businessId, weekday, 540, weekday === 6 ? 960 : 1080])
    if (weekday < 6) await insert('business_breaks', { business_id: businessId, weekday, starts_at: 780, ends_at: 840 })
  }
  const staffIds = [
    await insert('staff_members', { business_id: businessId, user_id: ownerId, name: 'Ada Okafor', title: 'Lead artist' }),
    await insert('staff_members', { business_id: businessId, user_id: staffUserId, name: 'Tolu Bello', title: 'Makeup artist', sort_order: 1 })
  ]

  const services: (typeof SERVICES[number] & { id: string })[] = []
  for (const [i, service] of SERVICES.entries()) {
    const id = await insert('services', {
      business_id: businessId,
      name: service.name,
      description: service.description,
      price_minor: service.price,
      deposit_minor: service.deposit,
      duration_minutes: service.minutes,
      buffer_minutes: service.buffer,
      sort_order: i
    })
    services.push({ ...service, id })
  }

  const customers: { id: string, name: string, email: string, phone: string }[] = []
  for (const [i, name] of CUSTOMERS.entries()) {
    const email = `${name.split(' ')[0]!.toLowerCase()}@example.test`
    const phone = `0803 555 ${1000 + i * 37}`
    const id = await insert('customers', { business_id: businessId, name, email, phone, created_at: new Date(Date.now() - (70 - i * 5) * DAY) })
    customers.push({ id, name, email, phone })
  }
  await insert('customer_notes', { business_id: businessId, customer_id: customers[0]!.id, author_id: ownerId, body: 'Sensitive skin: use the hypoallergenic primer.' })

  let count = 0
  for (let day = -60; day <= 21; day++) {
    if (isoWeekday(lagos(day, 720)) === 7) continue
    for (const staffId of staffIds) {
      for (const start of [540, 660, 840, 960]) {
        // Demand grows towards today, then thins out into the future.
        if (random() > (day <= 0 ? 0.25 + (60 + day) / 160 : 0.5 - day / 60)) continue
        const service = pick(services)
        const customer = pick(customers)
        const startsAt = lagos(day, start)
        const past = startsAt.getTime() < Date.now()
        const roll = random()
        const status = past
          ? (roll < 0.82 ? 'completed' : roll < 0.92 ? 'cancelled' : 'no_show')
          : (roll < 0.68 ? 'confirmed' : roll < 0.92 ? 'pending' : 'cancelled')
        const createdAt = new Date(Math.min(startsAt.getTime() - 3 * DAY, Date.now() - 3_600_000))
        count += 1
        const bookingId = await insert('bookings', {
          business_id: businessId,
          reference: `BF-DEMO${String(count).padStart(4, '0')}`,
          service_id: service.id,
          staff_id: staffId,
          customer_id: customer.id,
          status,
          source: random() < 0.75 ? 'public' : 'dashboard',
          starts_at: startsAt,
          ends_at: new Date(startsAt.getTime() + service.minutes * 60_000),
          busy_until: new Date(startsAt.getTime() + (service.minutes + service.buffer) * 60_000),
          service_name: service.name,
          duration_minutes: service.minutes,
          buffer_minutes: service.buffer,
          price_minor: service.price,
          deposit_minor: service.deposit,
          currency: 'NGN',
          customer_name: customer.name,
          customer_email: customer.email,
          customer_phone: customer.phone,
          cancelled_at: status === 'cancelled' ? createdAt : null,
          created_at: createdAt
        })
        const history = { business_id: businessId, booking_id: bookingId }
        await insert('booking_status_history', { ...history, event: 'created', to_status: 'pending', actor: 'customer', created_at: createdAt })
        if (status !== 'pending') {
          await insert('booking_status_history', {
            ...history, event: 'status_changed', from_status: 'pending', to_status: status, actor: 'member', actor_user_id: ownerId, created_at: past ? startsAt : createdAt
          })
        }
        const paid = status === 'completed' ? service.price : status === 'confirmed' ? service.deposit : 0
        const paymentId = await insert('payments', {
          ...history,
          currency: 'NGN',
          amount_minor: service.price,
          deposit_minor: service.deposit,
          paid_minor: paid,
          status: paid === 0 ? 'unpaid' : paid === service.price ? 'paid' : 'partially_paid',
          created_at: createdAt
        })
        if (paid) {
          await insert('payment_transactions', {
            business_id: businessId,
            payment_id: paymentId,
            kind: 'payment',
            status: 'succeeded',
            method: pick(['cash', 'bank_transfer', 'pos']),
            amount_minor: paid,
            recorded_by: ownerId,
            occurred_at: past ? startsAt : createdAt,
            idempotency_key: randomUUID()
          })
        }
      }
    }
  }
  return count
}

try {
  const existing = await client.query('SELECT 1 FROM businesses WHERE slug = \'ada-beauty\'')
  if (existing.rowCount) {
    console.info('The demo business already exists; nothing to do.')
  } else {
    await client.query('BEGIN')
    const count = await seed()
    await client.query('COMMIT')
    console.info(`Seeded Ada Beauty Studio with ${count} bookings. Sign in as demo@bookflow.test / demo-password-1`)
  }
} finally {
  // Closing without COMMIT rolls back a partial seed.
  await client.end()
}
