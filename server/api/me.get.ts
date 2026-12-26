import { defineUserHandler } from '../lib/http'
import { getMe } from '../modules/business/service'

export default defineUserHandler(({ ctx, user }) => getMe(ctx, user))
