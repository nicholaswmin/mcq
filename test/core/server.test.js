import { test } from 'node:test'
import { AsyncLocalStorage } from 'node:async_hooks'
import { createCoreServer } from '../../src/core/server/index.js'
import { User } from '../../src/core/user/index.js'

test('CoreServer', async t => {
  await t.test('#registerTool', async t => {
    await t.test('calls mcpServer.registerTool with correct args', t => {
      const calls = []
      const mockMcp = {
        registerTool: (name, config) => {
          calls.push({ name, config })
        }
      }
      const store = new AsyncLocalStorage()
      const core = createCoreServer(mockMcp, store)

      core.registerTool({
        name: 'test.echo',
        description: 'Echo test',
        inputSchema: { type: 'object' },
        outputSchema: { type: 'object' },
        handler: async () => ({})
      })

      t.assert.strictEqual(calls.length, 1)
      t.assert.strictEqual(calls[0].name, 'test.echo')
      t.assert.strictEqual(calls[0].config.description, 'Echo test')
    })
  })

  await t.test('RBAC enforcement', async t => {
    const createTestServer = () => {
      let registeredHandler
      const mockMcp = {
        registerTool: (name, config, handler) => {
          registeredHandler = handler
        }
      }
      const store = new AsyncLocalStorage()
      const core = createCoreServer(mockMcp, store)
      return { core, store, getHandler: () => registeredHandler }
    }

    await t.test('allows call when user has required role', async t => {
      const { core, store, getHandler } = createTestServer()
      const user = new User({ roles: ['db.read'] })

      core.registerTool({
        name: 'read.data',
        description: 'Read data',
        roles: ['db.read'],
        inputSchema: { type: 'object' },
        outputSchema: { type: 'object' },
        handler: async () => ({ ok: true })
      })

      const result = await store.run({ user }, () => getHandler()({ extra: {} }))
      t.assert.deepStrictEqual(result, { ok: true })
    })

    await t.test('allows call when user has any required role', async t => {
      const { core, store, getHandler } = createTestServer()
      const user = new User({ roles: ['db.write'] })

      core.registerTool({
        name: 'write.data',
        description: 'Write data',
        roles: ['db.read', 'db.write'],
        inputSchema: { type: 'object' },
        outputSchema: { type: 'object' },
        handler: async () => ({ ok: true })
      })

      const result = await store.run({ user }, () => getHandler()({ extra: {} }))
      t.assert.deepStrictEqual(result, { ok: true })
    })

    await t.test('throws ForbiddenError when user lacks roles', async t => {
      const { core, store, getHandler } = createTestServer()
      const user = new User({ roles: ['db.read'] })

      core.registerTool({
        name: 'admin.op',
        description: 'Admin operation',
        roles: ['db.admin'],
        inputSchema: { type: 'object' },
        outputSchema: { type: 'object' },
        handler: async () => ({ ok: true })
      })

      await t.assert.rejects(
        () => store.run({ user }, () => getHandler()({ extra: {} })),
        { name: 'ForbiddenError' }
      )
    })

    await t.test('allows call when tool has no roles', async t => {
      const { core, store, getHandler } = createTestServer()
      const user = new User({ roles: ['db.read'] })

      core.registerTool({
        name: 'public.op',
        description: 'Public operation',
        inputSchema: { type: 'object' },
        outputSchema: { type: 'object' },
        handler: async () => ({ ok: true })
      })

      const result = await store.run({ user }, () => getHandler()({ extra: {} }))
      t.assert.deepStrictEqual(result, { ok: true })
    })

    await t.test('allows call when tool has empty roles', async t => {
      const { core, store, getHandler } = createTestServer()
      const user = new User({ roles: [] })

      core.registerTool({
        name: 'open.op',
        description: 'Open operation',
        roles: [],
        inputSchema: { type: 'object' },
        outputSchema: { type: 'object' },
        handler: async () => ({ ok: true })
      })

      const result = await store.run({ user }, () => getHandler()({ extra: {} }))
      t.assert.deepStrictEqual(result, { ok: true })
    })

    await t.test('allows call when no user and no roles required', async t => {
      const { core, store, getHandler } = createTestServer()

      core.registerTool({
        name: 'anon.op',
        description: 'Anonymous operation',
        inputSchema: { type: 'object' },
        outputSchema: { type: 'object' },
        handler: async () => ({ ok: true })
      })

      const result = await store.run({}, () => getHandler()({ extra: {} }))
      t.assert.deepStrictEqual(result, { ok: true })
    })

    await t.test('throws when roles required but no user', async t => {
      const { core, store, getHandler } = createTestServer()

      core.registerTool({
        name: 'auth.op',
        description: 'Auth required',
        roles: ['db.read'],
        inputSchema: { type: 'object' },
        outputSchema: { type: 'object' },
        handler: async () => ({ ok: true })
      })

      await t.assert.rejects(
        () => store.run({}, () => getHandler()({ extra: {} })),
        { name: 'ForbiddenError' }
      )
    })
  })

  await t.test('context injection', async t => {
    await t.test('passes context to handler', async t => {
      let receivedCtx
      const mockMcp = {
        registerTool: (name, config, handler) => {
          receivedCtx = null
        }
      }
      const store = new AsyncLocalStorage()
      const core = createCoreServer(mockMcp, store)
      const user = new User({ sub: 'test-user' })

      let handlerCtx
      let capturedHandler
      mockMcp.registerTool = (n, c, h) => { capturedHandler = h }

      core.registerTool({
        name: 'ctx.test',
        description: 'Context test',
        inputSchema: { type: 'object' },
        outputSchema: { type: 'object' },
        handler: async (args, ctx) => {
          handlerCtx = ctx
          return {}
        }
      })

      await store.run({ user }, () => capturedHandler({ extra: {} }))
      t.assert.strictEqual(handlerCtx.user.sub, 'test-user')
    })
  })
})
