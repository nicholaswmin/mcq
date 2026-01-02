import { User } from '../../../core/user/index.js'

export const mcqserver = ({ path = '/mcp', mcp, ready } = {}) => {
  if (!mcp || typeof mcp.http !== 'function')
    throw new Error('mcqserver: mcp is required')

  const handler = mcp.http({
    getUser: req => req.user
      ? req.user instanceof User ? req.user : new User(req.user)
      : undefined
  })

  return async (req, res, next) => {
    const url = new URL(req.url || '/', 'http://x')

    if (req.method !== 'POST' || url.pathname !== path)
      return next()

    if (ready) await ready
    await handler(req, res)
  }
}
