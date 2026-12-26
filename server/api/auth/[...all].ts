import { createAuth } from '../../lib/auth'
import { useAppContext } from '../../lib/context'

export default defineEventHandler(event => createAuth(useAppContext(event)).handler(toWebRequest(event)))
