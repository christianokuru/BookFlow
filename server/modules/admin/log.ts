import { desc, eq } from 'drizzle-orm'
import type { OperatorActionDto } from '../../../shared/types/api'
import type { OperatorAction } from '../../../shared/utils/constants'
import type { Executor, Tx } from '../../db/client'
import { operatorActions, user } from '../../db/schema'

const HISTORY = 50

/** Call inside the transaction that makes the change, so nothing is ever done without a trace. */
export async function logAction(tx: Tx, entry: { businessId: string, operatorId: string, action: OperatorAction, note: string | null }) {
  await tx.insert(operatorActions).values(entry)
}

export async function listActions(db: Executor, businessId: string): Promise<OperatorActionDto[]> {
  const rows = await db
    .select({ id: operatorActions.id, action: operatorActions.action, note: operatorActions.note, by: user.name, createdAt: operatorActions.createdAt })
    .from(operatorActions).leftJoin(user, eq(user.id, operatorActions.operatorId))
    .where(eq(operatorActions.businessId, businessId)).orderBy(desc(operatorActions.createdAt)).limit(HISTORY)
  return rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString() }))
}
