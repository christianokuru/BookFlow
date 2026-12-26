import type { AppContext } from '../../lib/context'

export interface AuthEmail {
  template: 'verify_email' | 'reset_password'
  to: string
  name: string
  /** Contains a live secret: never persist or log it outside local development. */
  url: string
}

/** Placeholder until the notifications module lands. */
export async function sendAuthEmail(_ctx: AppContext, _email: AuthEmail): Promise<void> {}
