import { afterAll, describe, expect, it } from 'vitest'
import * as s from '../../server/db/schema'
import {
  createBlockedPeriod, deleteBlockedPeriod, deleteException, getSchedule, listBlockedPeriods, listExceptions, replaceSchedule, saveException
} from '../../server/modules/schedule/service'
import { createTestContext, seedBusiness } from '../helpers/context'

const { ctx, db, close } = createTestContext()
afterAll(close)

const day = (weekday: number, opensAt = 600, closesAt = 900) => ({ weekday, opensAt, closesAt, breaks: [{ startsAt: 720, endsAt: 780 }] })

describe('weekly schedule', () => {
  it('replaces the whole week of one business', async () => {
    const [a, b] = [await seedBusiness(db), await seedBusiness(db)]
    await replaceSchedule(ctx, a.businessId, { days: [day(3), day(1)] })
    expect(await replaceSchedule(ctx, a.businessId, { days: [day(5), day(2)] })).toEqual([day(2), day(5)])
    expect(await getSchedule(db, b.businessId)).toHaveLength(7)
    expect(await replaceSchedule(ctx, a.businessId, { days: [] })).toEqual([])
  })

  it('keeps the previous week when saving fails', async () => {
    const { businessId } = await seedBusiness(db)
    await expect(replaceSchedule(ctx, businessId, { days: [day(1), day(1)] })).rejects.toThrow()
    expect(await getSchedule(db, businessId)).toHaveLength(7)
  })

  it('never mixes simultaneous saves', async () => {
    const { businessId } = await seedBusiness(db)
    const weeks = Array.from({ length: 6 }, (_, i) => [day(1, 540 + i, 900), day(2, 540 + i, 900)])
    await Promise.all(weeks.map(days => replaceSchedule(ctx, businessId, { days })))
    expect(weeks).toContainEqual(await getSchedule(db, businessId))
  })
})

describe('exceptions', () => {
  it('keeps one override per date and hides past dates', async () => {
    const { businessId } = await seedBusiness(db)
    await saveException(ctx, businessId, { kind: 'closed', date: '2020-01-01', reason: null })
    const first = await saveException(ctx, businessId, { kind: 'custom_hours', date: '2090-12-24', opensAt: 600, closesAt: 720, reason: 'Eve' })
    const second = await saveException(ctx, businessId, { kind: 'closed', date: '2090-12-24', reason: null })
    expect(second).toEqual({ id: first.id, date: '2090-12-24', kind: 'closed', opensAt: null, closesAt: null, reason: null })
    expect(await listExceptions(ctx, businessId)).toEqual([second])
  })

  it('cannot be read or deleted by another business', async () => {
    const [a, b] = [await seedBusiness(db), await seedBusiness(db)]
    const exception = await saveException(ctx, b.businessId, { kind: 'closed', date: '2090-01-01', reason: null })
    expect(await listExceptions(ctx, a.businessId)).toEqual([])
    await expect(deleteException(ctx, a.businessId, exception.id)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await deleteException(ctx, b.businessId, exception.id)
    expect(await listExceptions(ctx, b.businessId)).toEqual([])
  })
})

describe('blocked periods', () => {
  it('lists current and future periods with the staff name', async () => {
    const { businessId, staff } = await seedBusiness(db)
    const hour = 3_600_000
    const now = Date.now()
    await db.insert(s.blockedPeriods).values({ businessId, startsAt: new Date(now - 2 * hour), endsAt: new Date(now - hour) })
    const at = (offset: number) => new Date(now + offset).toISOString()
    const future = await createBlockedPeriod(ctx, businessId, { staffId: staff.id, startsAt: at(hour), endsAt: at(2 * hour), reason: 'Dentist' })
    const current = await createBlockedPeriod(ctx, businessId, { staffId: null, startsAt: at(-hour), endsAt: at(hour), reason: null })
    expect(future).toMatchObject({ staffId: staff.id, staffName: 'Ada', reason: 'Dentist' })
    expect(await listBlockedPeriods(ctx, businessId)).toEqual([current, future])
  })

  it('cannot reference or touch another business', async () => {
    const [a, b] = [await seedBusiness(db), await seedBusiness(db)]
    const period = { startsAt: '2090-01-01T09:00:00Z', endsAt: '2090-01-01T10:00:00Z', reason: null }
    await expect(createBlockedPeriod(ctx, a.businessId, { ...period, staffId: b.staff.id })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const theirs = await createBlockedPeriod(ctx, b.businessId, { ...period, staffId: b.staff.id })
    expect(await listBlockedPeriods(ctx, a.businessId)).toEqual([])
    await expect(deleteBlockedPeriod(ctx, a.businessId, theirs.id)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(await listBlockedPeriods(ctx, b.businessId)).toHaveLength(1)
  })
})
