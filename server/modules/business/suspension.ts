import { AppError } from '../../lib/errors'

/** The page of a suspended business is simply not found. Its members are told, and can still see their records. */
export function assertNotSuspended({ suspendedAt }: { suspendedAt: Date | null }): void {
  if (suspendedAt) throw new AppError('FORBIDDEN', 'BookFlow has suspended this business, so this is not possible right now.')
}
