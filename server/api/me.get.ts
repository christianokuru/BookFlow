import { defineUserHandler, isOperator } from '../lib/http'
import { getMe } from '../modules/business/service'

export default defineUserHandler(({ ctx, user }) => getMe(ctx, user, isOperator(ctx, user)))
