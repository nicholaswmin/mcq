import { z } from 'zod'

const inputSchema = z.object({
  message: z.string().describe('Message to echo back')
})

const outputSchema = z.object({
  echo: z.string(),
  timestamp: z.number()
})

export const tool = {
  name: 'example.echo',
  description: 'Echoes the provided message back with a timestamp',
  inputSchema,
  outputSchema,
  handler: async (args, ctx) => {
    ctx.log('example.echo', { sub: ctx.user?.sub })
    return { echo: args.message, timestamp: Date.now() }
  }
}
