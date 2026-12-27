/**
 * Operator tool: activates a plan after a payment has been confirmed outside BookFlow.
 *
 *   DATABASE_URL=… npm run plan:set -- <slug> <plan> --months 1 --reference <bank reference>
 *   DATABASE_URL=… npm run plan:set -- <slug> free
 */
import { parseArgs } from 'node:util'
import pg from 'pg'
import { planPrice } from '../shared/utils/plans.ts'

const USAGE = 'Usage: npm run plan:set -- <slug> <free|starter|professional|business> [--months 1] --reference <bank reference>'

class UsageError extends Error {}

function readOptions() {
  let parsed
  try {
    parsed = parseArgs({
      // Some package managers forward the `--` that separates arguments.
      args: process.argv.slice(2).filter(arg => arg !== '--'),
      allowPositionals: true,
      options: { months: { type: 'string', default: '1' }, reference: { type: 'string' } }
    })
  } catch (error) {
    throw new UsageError(`${(error as Error).message}\n${USAGE}`)
  }
  const [slug, planId, ...rest] = parsed.positionals
  const months = Number(parsed.values.months)
  const reference = parsed.values.reference?.trim()
  if (!slug || !planId || rest.length) throw new UsageError(USAGE)
  if (!Number.isInteger(months) || months < 1 || months > 24) throw new UsageError('--months must be a whole number from 1 to 24.')
  if (planId !== 'free' && !reference) throw new UsageError('--reference is required for a paid plan: it is printed on the invoice.')
  return { slug, planId, months, reference }
}

async function setPlan(client: pg.Client, { slug, planId, months, reference }: ReturnType<typeof readOptions>): Promise<string> {
  const { rows: [plan] } = await client.query('SELECT id, name, price_minor, currency FROM plans WHERE id = $1', [planId])
  if (!plan) throw new UsageError(`Unknown plan "${planId}".\n${USAGE}`)

  const { rows: [current] } = await client.query(`
    SELECT s.business_id, b.name, s.plan_id = $2 AND s.current_period_end > now() AS extends
    FROM subscriptions s JOIN businesses b ON b.id = s.business_id
    WHERE b.slug = $1
    FOR UPDATE OF s`, [slug, planId])
  if (!current) throw new UsageError(`No business found at /${slug}.`)

  if (planId === 'free') {
    await client.query(`
      UPDATE subscriptions SET plan_id = 'free', status = 'active', current_period_start = now(), current_period_end = NULL,
        requested_plan_id = NULL, requested_at = NULL, updated_at = now()
      WHERE business_id = $1`, [current.business_id])
    return `${current.name} is now on ${plan.name}.`
  }

  const { rowCount: alreadyUsed } = await client.query(
    `SELECT 1 FROM subscription_invoices WHERE business_id = $1 AND reference = $2 AND status = 'paid'`, [current.business_id, reference])
  if (alreadyUsed) throw new UsageError(`Reference "${reference}" was already applied to ${current.name}. Nothing changed.`)

  // Renewing early adds to the time already paid for; anything else starts a new period now.
  const { rows: [period] } = await client.query(`
    UPDATE subscriptions s SET plan_id = $2, status = 'active',
      current_period_start = CASE WHEN $3 THEN s.current_period_start ELSE now() END,
      current_period_end = p.starts_at + make_interval(months => $4),
      requested_plan_id = NULL, requested_at = NULL, updated_at = now()
    FROM (SELECT business_id, CASE WHEN $3 THEN current_period_end ELSE now() END AS starts_at FROM subscriptions) p
    WHERE s.business_id = $1 AND p.business_id = s.business_id
    RETURNING p.starts_at, s.current_period_end AS ends_at`, [current.business_id, planId, current.extends === true, months])

  await client.query(`
    INSERT INTO subscription_invoices (business_id, plan_id, amount_minor, currency, status, reference, period_start, period_end)
    VALUES ($1, $2, $3, $4, 'paid', $5, $6, $7)`,
  [current.business_id, planId, planPrice(Number(plan.price_minor), months), plan.currency, reference, period.starts_at, period.ends_at])
  return `${current.name} is on ${plan.name} until ${period.ends_at.toISOString()}. Invoice recorded with reference ${reference}.`
}

async function main() {
  const options = readOptions()
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new UsageError('DATABASE_URL is required (use the direct, unpooled Neon URL).')
  const client = new pg.Client({ connectionString })
  await client.connect()
  try {
    await client.query('BEGIN')
    const message = await setPlan(client, options)
    await client.query('COMMIT')
    console.info(message)
  } finally {
    // Ending the connection rolls back anything uncommitted.
    await client.end()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof UsageError ? error.message : error)
  process.exitCode = 1
})
