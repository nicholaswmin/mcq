import { test } from 'node:test'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import MCP from '../../src/mcp/mcp/index.js'
import { loadTools } from '../../src/tooling/loader/index.js'

const FIXTURES = join(process.cwd(), 'test/mcp/fixtures-mcp')

test('MCP class', async t => {
  t.beforeEach(async () => {
    await rm(FIXTURES, { recursive: true, force: true })
    await mkdir(join(FIXTURES, 'echo'), { recursive: true })
    await writeFile(
      join(FIXTURES, 'echo/index.js'),
      `import { z } from 'zod'
export const tool = {
  inputs: z.object({ msg: z.string().optional() }),
  outputs: z.object({ echoed: z.string().optional(), user: z.string().optional() }),
  handler: async (args, ctx) => ({ echoed: args.msg, user: ctx.user?.sub })
}`
    )
    await writeFile(
      join(FIXTURES, 'echo/package.json'),
      JSON.stringify({
        type: 'module',
        mcq: { name: 'test.echo', description: 'Echo tool' }
      })
    )
  })

  t.afterEach(async () => {
    await rm(FIXTURES, { recursive: true, force: true })
  })

  await t.test('#constructor', async t => {
    await t.test('accepts tools array', async () => {
      const tools = await loadTools(FIXTURES)
      const mcp = new MCP({ tools })
      t.assert.ok(mcp.tools.length > 0)
    })
  })

  await t.test('#http', async t => {
    await t.test('returns async request handler', async () => {
      const tools = await loadTools(FIXTURES)
      const mcp = new MCP({ tools })
      const handler = mcp.http()
      t.assert.strictEqual(typeof handler, 'function')
    })

    await t.test('rejects non-POST with 405', async () => {
      const tools = await loadTools(FIXTURES)
      const mcp = new MCP({ tools, path: '/mcp' })
      const handler = mcp.http()

      const req = {
        method: 'GET',
        url: '/mcp',
        headers: {}
      }
      const res = {
        statusCode: 200,
        headers: {},
        body: null,
        setHeader: (k, v) => { res.headers[k] = v },
        end: data => { res.body = data }
      }

      await handler(req, res)
      t.assert.strictEqual(res.statusCode, 405)
    })

    await t.test('rejects wrong path with 404', async () => {
      const tools = await loadTools(FIXTURES)
      const mcp = new MCP({ tools, path: '/mcp' })
      const handler = mcp.http()

      const req = {
        method: 'POST',
        url: '/wrong',
        headers: {}
      }
      const res = {
        statusCode: 200,
        headers: {},
        body: null,
        setHeader: (k, v) => { res.headers[k] = v },
        end: data => { res.body = data }
      }

      await handler(req, res)
      t.assert.strictEqual(res.statusCode, 404)
    })
  })
})
