import { createError, defineEventHandler, getQuery, getRouterParam, readRawBody, type H3Event } from 'h3'
import { z } from 'zod'
import { can, type Permission } from '../../shared/utils/permissions'
import type { Role } from '../../shared/utils/constants'
import { getSession, type SessionUser } from './auth'
import { useAppContext, type AppContext } from './context'
import { AppError, describeError, notFound, toAppError } from './errors'
import { resolveMembership } from './tenancy'

export interface ApiScope { event: H3Event, ctx: AppContext }
export interface UserScope extends ApiScope { user: SessionUser }
export interface BusinessScope extends UserScope { businessId: string, role: Role }

/** Wraps a handler with safe error translation. Use for public and custom routes. */
export function defineApiHandler<T>(handler: (scope: ApiScope) => Promise<T>) {
  return defineEventHandler(async (event): Promise<T> => {
    try {
      return await handler({ event, ctx: useAppContext(event) })
    } catch (error) {
      const known = toAppError(error)
      if (known) {
        throw createError({
          statusCode: known.status,
          message: known.message,
          data: { code: known.code, message: known.message, fields: known.fields }
        })
      }
      if (error && typeof error === 'object' && 'statusCode' in error && Number(error.statusCode) < 500) throw error
      // The route pattern, not the path: paths contain booking tokens.
      console.error('[api]', event.method, event.context.matchedRoute?.path, describeError(error))
      throw createError({ statusCode: 500, message: 'Something went wrong.', data: { code: 'INTERNAL', message: 'Something went wrong.' } })
    }
  })
}

/** Requires a signed-in user. */
export function defineUserHandler<T>(handler: (scope: UserScope) => Promise<T>) {
  return defineApiHandler(async (scope) => {
    const session = await getSession(scope.event, scope.ctx)
    if (!session) throw new AppError('UNAUTHENTICATED', 'Please sign in to continue.')
    return handler({ ...scope, user: session.user })
  })
}

/** The people who run BookFlow, listed in OPERATOR_EMAILS. Everyone else gets the 404 of a route that does not exist. */
export const isOperator = (ctx: AppContext, user: Pick<SessionUser, 'email' | 'emailVerified'>) =>
  user.emailVerified && ctx.env.operatorEmails.includes(user.email.toLowerCase())

export function defineOperatorHandler<T>(handler: (scope: UserScope) => Promise<T>) {
  return defineUserHandler(async (scope) => {
    if (!isOperator(scope.ctx, scope.user)) throw notFound('Page')
    return handler(scope)
  })
}

/**
 * For routes under /api/businesses/[businessId]. The id in the URL is only a selector:
 * membership and permission are checked in the database on every request. Non-members get
 * the same 404 as a business that does not exist.
 */
export function defineBusinessHandler<T>(permission: Permission, handler: (scope: BusinessScope) => Promise<T>) {
  return defineUserHandler(async (scope) => {
    const businessId = uuidParam(scope.event, 'businessId', 'Business')
    const membership = await resolveMembership(scope.ctx.db, businessId, scope.user.id)
    if (!membership) throw notFound('Business')
    if (!can(membership.role, permission)) throw new AppError('FORBIDDEN', 'You do not have permission to do that.')
    return handler({ ...scope, businessId, role: membership.role })
  })
}

const uuidSchema = z.uuid()

/** Reads a UUID path parameter; malformed ids are simply not found. */
export function uuidParam(event: H3Event, name: string, what = 'Resource'): string {
  const parsed = uuidSchema.safeParse(getRouterParam(event, name))
  if (!parsed.success) throw notFound(what)
  return parsed.data
}

export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input)
  if (result.success) return result.data
  const fields: Record<string, string> = {}
  for (const issue of result.error.issues) fields[issue.path.join('.') || '_'] ??= issue.message
  throw new AppError('VALIDATION_FAILED', result.error.issues[0]?.message ?? 'Invalid input.', fields)
}

/** Validated JSON body. Zod objects strip unknown keys, which is what prevents mass assignment. */
export async function readBody<S extends z.ZodType>(event: H3Event, schema: S, maxBytes = 64 * 1024): Promise<z.output<S>> {
  const raw = await readRawBody(event, 'utf8')
  if (raw && raw.length > maxBytes) throw new AppError('PAYLOAD_TOO_LARGE', 'Request is too large.')
  let json: unknown
  try {
    json = raw ? JSON.parse(raw) : {}
  } catch {
    throw new AppError('BAD_REQUEST', 'Malformed JSON.')
  }
  return parse(schema, json)
}

export const readQuery = <S extends z.ZodType>(event: H3Event, schema: S) => parse(schema, getQuery(event))
