import jwt from 'jsonwebtoken'
import { json } from '../../util/index.js'
import { User } from '../../../core/user/index.js'

export const authorise = ({ secret }) => (req, res, next) => {
  if (!secret)
    return json(res, 500, { error: 'server_misconfig' })

  try {
    const auth = String(req.headers.authorization || '')
    const bearer = auth.startsWith('Bearer ') ? auth.slice(7) : auth

    if (!bearer)
      return json(res, 401, { error: 'unauthorized' })

    const claims = jwt.verify(bearer, secret, { algorithms: ['HS256'] })
    req.user = new User(typeof claims === 'object' && claims ? claims : {})

    next()
  } catch {
    json(res, 401, { error: 'unauthorized' })
  }
}
