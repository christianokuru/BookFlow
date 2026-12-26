import type { SignInOptionsDto } from '../../shared/types/api'
import { defineApiHandler } from '../lib/http'

/** Tells the sign-in pages what is configured. */
export default defineApiHandler<SignInOptionsDto>(async ({ ctx }) => ({ google: !!ctx.env.google }))
