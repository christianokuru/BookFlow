import type { Role } from './constants'

/** Single source of truth for RBAC. The server enforces it; the UI only uses it to hide controls. */
export const PERMISSIONS = {
  'business:read': ['owner', 'admin', 'staff'],
  'business:update': ['owner', 'admin'],
  'services:read': ['owner', 'admin', 'staff'],
  'services:write': ['owner', 'admin'],
  'schedule:read': ['owner', 'admin', 'staff'],
  'schedule:write': ['owner', 'admin'],
  'staff:read': ['owner', 'admin', 'staff'],
  'staff:write': ['owner', 'admin'],
  'members:read': ['owner', 'admin'],
  'members:write': ['owner', 'admin'],
  'bookings:read': ['owner', 'admin', 'staff'],
  'bookings:write': ['owner', 'admin', 'staff'],
  'customers:read': ['owner', 'admin', 'staff'],
  'customers:write': ['owner', 'admin', 'staff'],
  'payments:read': ['owner', 'admin'],
  'payments:write': ['owner', 'admin'],
  'payouts:read': ['owner', 'admin'],
  // Decides where customers' money goes, so only the owner.
  'payouts:write': ['owner'],
  'analytics:read': ['owner', 'admin'],
  'notifications:read': ['owner', 'admin'],
  'billing:read': ['owner', 'admin'],
  'billing:write': ['owner'],
  // Holds the owner's identity details.
  'verification:manage': ['owner']
} as const satisfies Record<string, readonly Role[]>

export type Permission = keyof typeof PERMISSIONS

export function can(role: Role | null | undefined, permission: Permission): boolean {
  return !!role && (PERMISSIONS[permission] as readonly Role[]).includes(role)
}

const RANK: Record<Role, number> = { staff: 1, admin: 2, owner: 3 }

/**
 * Whether `actor` may grant `role` or act on a member holding it.
 * Admins manage staff only; owners manage everyone. Prevents privilege escalation.
 */
export function canManageRole(actor: Role, role: Role): boolean {
  return actor === 'owner' || (actor === 'admin' && RANK[role] < RANK.admin)
}
