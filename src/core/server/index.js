import { ForbiddenError } from '../errors/index.js'
import { Tool } from '../tool/index.js'

export const createCoreServer = (mcpServer, ctxStore) => ({
  registerTool: def => {
    const tool = Tool.make(def)

    mcpServer.registerTool(tool.name, {
      description: tool.description,
      inputSchema: tool.inputs,
      outputSchema: tool.outputs
    }, async args => {
      const ctx = ctxStore.getStore() || {}

      if (tool.roles?.length) {
        if (!ctx.user) throw new ForbiddenError('authentication required')
        if (!tool.allows(ctx.user)) throw new ForbiddenError('missing roles')
      }

      return tool.handler(args, ctx)
    })
  }
})
