import { setResponseStatus } from 'h3'
import { createBusinessInput } from '../../../shared/schemas/business'
import { defineUserHandler, readBody } from '../../lib/http'
import { createBusiness } from '../../modules/business/service'

export default defineUserHandler(async ({ event, ctx, user }) => {
  const business = await createBusiness(ctx, user, await readBody(event, createBusinessInput))
  setResponseStatus(event, 201)
  return business
})
