import { vendorNoteInput } from '../../../../../shared/schemas/admin'
import { defineOperatorHandler, readBody, uuidParam } from '../../../../lib/http'
import { addNote } from '../../../../modules/admin/actions'

export default defineOperatorHandler(async ({ event, ctx, user }) => {
  const target = { businessId: uuidParam(event, 'businessId', 'Vendor'), operatorId: user.id }
  return addNote(ctx, target, (await readBody(event, vendorNoteInput)).body)
})
