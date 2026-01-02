import { test } from 'node:test'
import { z } from 'zod'
import { loadTools } from '../../src/tooling/loader/index.js'

test('example.echo tool', async t => {
  let tool

  t.before(async () => {
    const dir = new URL('../../tools', import.meta.url).pathname
    const tools = await loadTools(dir)
    tool = tools.find(t => t.name === 'example.echo')
  })

  await t.test('loads from manifest + code', async t => {
    await t.test('has name', () => {
      t.assert.strictEqual(tool.name, 'example.echo')
    })

    await t.test('has description', () => {
      t.assert.strictEqual(typeof tool.description, 'string')
      t.assert.ok(tool.description.length > 0)
    })

    await t.test('has roles', () => {
      t.assert.deepStrictEqual(tool.roles, ['db.read'])
    })

    await t.test('has inputs', () => {
      t.assert.ok(tool.inputs)
      t.assert.ok(tool.inputs instanceof z.ZodType)
    })

    await t.test('has outputs', () => {
      t.assert.ok(tool.outputs)
      t.assert.ok(tool.outputs instanceof z.ZodType)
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
