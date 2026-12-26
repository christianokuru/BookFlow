import { pagination } from '../../../../shared/schemas/common'
import { defineBusinessHandler, readQuery } from '../../../lib/http'
import { listNotifications } from '../../../modules/notifications/service'

export default defineBusinessHandler('notifications:read', ({ event, ctx, businessId }) =>
  listNotifications(ctx, businessId, readQuery(event, pagination)))
