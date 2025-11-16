import { json } from '../../util/index.js'

export const blocklist = ({ list = [] } = {}) => {
  const normalized = list
    .map(s => String(s).trim().toLowerCase())
    .filter(Boolean)

  if (!normalized.length) return (req, res, next) => next()

  return (req, res, next) => {
    const auth = String(req.headers.authorization || '')
    const bearer = auth.startsWith('Bearer ') ? auth.slice(7) : auth
    const token = bearer.toLowerCase()

    if (normalized.some(b => token === b || token.includes(b)))
      return json(res, 401, { error: 'unauthorized', reason: 'revoked' })

    next()
  }
}
