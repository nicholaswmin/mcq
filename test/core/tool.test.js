import { test } from 'node:test'
import { Tool } from '../../src/core/tool/index.js'
import { User } from '../../src/core/user/index.js'

test('Tool', async t => {
  await t.test('make() wraps a plain definition', () => {
    const tool = Tool.make({
      name: 'test.t',
      description: 'x',
      inputs: {},
      outputs: {},
      handler: async () => ({})
    })
    t.assert.strictEqual(tool.name, 'test.t')
    t.assert.strictEqual(typeof tool.allows, 'function')
  })

  await t.test('allows() returns true when no roles required', () => {
    const tool = Tool.make({
      name: 'test.public',
      description: 'x',
      inputs: {},
      outputs: {},
      handler: async () => ({})
    })
    t.assert.strictEqual(tool.allows(undefined), true)
  })

  await t.test('allows() returns false when roles required and no user', () => {
    const tool = Tool.make({
      name: 'test.private',
      description: 'x',
      roles: ['admin'],
      inputs: {},
      outputs: {},
      handler: async () => ({})
    })
    t.assert.strictEqual(tool.allows(undefined), false)
  })

  await t.test('allows() checks user roles', () => {
    const tool = Tool.make({
      name: 'test.private',
      description: 'x',
      roles: ['admin'],
      inputs: {},
      outputs: {},
      handler: async () => ({})
    })
    const okUser = new User({ roles: ['admin'] })
    const badUser = new User({ roles: ['reader'] })
    t.assert.strictEqual(tool.allows(okUser), true)
    t.assert.strictEqual(tool.allows(badUser), false)
  })
})
