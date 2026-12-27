import { z } from 'zod'
import { ID_TYPES } from '../utils/constants'
import { instant, optionalText } from './common'

export const verificationInput = z.object({
  legalName: z.string().trim().min(3, 'Enter your full name as it is on your ID.').max(150),
  idType: z.enum(ID_TYPES, 'Choose the ID you are sending.'),
  registrationNumber: optionalText(30),
  // The operator opens it, so nothing but a web page.
  profileUrl: z.string().trim().max(300).pipe(z.url({ protocol: /^https?$/, hostname: z.regexes.domain, error: 'Enter the full link, starting with https://' }))
})

export const verificationDecisionInput = z.object({
  decision: z.enum(['approve', 'return', 'refuse']),
  note: optionalText(500),
  submittedAt: instant
}).refine(v => v.decision === 'approve' || !!v.note, { path: ['note'], message: 'Tell the owner why.' })
