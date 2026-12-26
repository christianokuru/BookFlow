import { customerListQuery } from '../../../../../shared/schemas/customer'
import { defineBusinessHandler, readQuery } from '../../../../lib/http'
import { listCustomers } from '../../../../modules/customers/service'

export default defineBusinessHandler('customers:read', ({ event, ctx, businessId }) => listCustomers(ctx, businessId, readQuery(event, customerListQuery)))
