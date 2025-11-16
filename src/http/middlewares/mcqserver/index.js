import MCP from '../../../mcp/mcp/index.js'
import { User } from '../../../core/user/index.js'

export const mcqserver = async ({ path = '/mcp', toolsDir }) => {
  const mcp = new MCP({ toolsDir, path })
  await mcp.ready

  const handler = mcp.http({
    getUser: req => req.user
      ? req.user instanceof User ? req.user : new User(req.user)
      : undefined
  })

  return async (req, res, next) => {
    const url = new URL(req.url || '/', 'http://x')

    if (req.method !== 'POST' || url.pathname !== path)
      return next()

    await handler(req, res)
  }
}
