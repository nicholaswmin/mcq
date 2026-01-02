import { z } from 'zod'

const inputs = z.object({
  message: z.string().describe('Message to echo back')
})

const outputs = z.object({
  echo: z.string(),
  timestamp: z.number()
})

export const tool = {
  inputs,
  outputs,
  handler: async (args, ctx) => {
    ctx.log('example.echo', { sub: ctx.user?.sub })
    return { echo: args.message, timestamp: Date.now() }
  }
}
