import { getQuery } from 'h3'
import { defineUserHandler } from '../lib/http'
import { checkSlug } from '../modules/business/service'

export default defineUserHandler(({ event, ctx }) => checkSlug(ctx, getQuery(event).slug))
