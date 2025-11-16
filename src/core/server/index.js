import { ForbiddenError } from '../errors/index.js'

export const createCoreServer = (mcpServer, ctxStore) => ({
  registerTool: def => {
    mcpServer.registerTool(def.name, {
      description: def.description,
      inputSchema: def.inputSchema,
      outputSchema: def.outputSchema
    }, async args => {
      const ctx = ctxStore.getStore() || {}

      if (def.roles?.length) {
        if (!ctx.user) throw new ForbiddenError('authentication required')
        ctx.user.requireAny(def.roles)
      }

      return def.handler(args, ctx)
    })
  }
})
