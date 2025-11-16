import { test } from 'node:test'
import { z } from 'zod'

test('example.echo tool', async t => {
  let tool

  t.before(async () => {
    tool = (await import('../../tools/example/index.js')).tool
  })

  await t.test('exports valid ToolDefinition', async t => {
    await t.test('has name', () => {
      t.assert.strictEqual(tool.name, 'example.echo')
    })

    await t.test('has description', () => {
      t.assert.strictEqual(typeof tool.description, 'string')
      t.assert.ok(tool.description.length > 0)
    })

    await t.test('has inputSchema', () => {
      t.assert.ok(tool.inputSchema)
      t.assert.ok(tool.inputSchema instanceof z.ZodType)
    })

    await t.test('has outputSchema', () => {
      t.assert.ok(tool.outputSchema)
      t.assert.ok(tool.outputSchema instanceof z.ZodType)
    })

    await t.test('has handler function', () => {
      t.assert.strictEqual(typeof tool.handler, 'function')
    })
  })

  await t.test('handler', async t => {
    await t.test('echoes message back', async () => {
      const ctx = { user: null, log: () => {} }
      const result = await tool.handler({ message: 'hello' }, ctx)
      t.assert.strictEqual(result.echo, 'hello')
    })

    await t.test('includes timestamp', async () => {
      const ctx = { user: null, log: () => {} }
      const before = Date.now()
      const result = await tool.handler({ message: 'test' }, ctx)
      const after = Date.now()
      t.assert.ok(result.timestamp >= before)
      t.assert.ok(result.timestamp <= after)
    })
  })
})
