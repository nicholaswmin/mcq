import { test } from 'node:test'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { request } from 'node:http'
import { mcqserver } from '../../src/http/middlewares/mcqserver/index.js'
import { authorise } from '../../src/http/middlewares/auth/index.js'
import server from '../../src/http/server/index.js'
import { sign } from '../../src/jwt/index.js'
import MCP from '../../src/mcp/mcp/index.js'
import { loadTools } from '../../src/tooling/loader/index.js'

const BASE = join(process.cwd(), 'test/http/fixtures-mcq')
const SECRET = 'mcqserver-test-secret-32chars-long'

test('mcqserver middleware', async t => {
  t.beforeEach(async () => {
    await rm(BASE, { recursive: true, force: true })
    await mkdir(join(BASE, 'whoami'), { recursive: true })
    await writeFile(
      join(BASE, 'whoami/index.js'),
      `import { z } from 'zod'
export const tool = {
  inputs: z.object({}),
  outputs: z.object({ sub: z.string() }),
  handler: async (args, ctx) => ({ sub: ctx.user?.sub || '' })
}`
    )
    await writeFile(
      join(BASE, 'whoami/package.json'),
      JSON.stringify({
        type: 'module',
        mcq: {
          name: 'test.whoami',
          description: 'Returns the current user sub'
        }
      })
    )

    const token = sign({ sub: 'test-user', roles: ['db.read'] }, SECRET)
    const tools = await loadTools(BASE)
    const mcp = new MCP({ tools, path: '/mcp' })

    const app = server()
      .use(authorise({ secret: SECRET }))
      .use(mcqserver({ path: '/mcp', mcp }))
      .use((req, res) => { res.statusCode = 204; res.end() })

    const srv = await new Promise(resolve => {
      const s = app.listen(0, () => resolve(s))
    })

    t.token = token
    t.srv = srv
    t.port = srv.address().port
  })

  t.afterEach(async () => {
    if (t.srv) {
      await new Promise((resolve, reject) => {
        t.srv.close(err => err ? reject(err) : resolve())
      })
    }
    await rm(BASE, { recursive: true, force: true })
  })

  await t.test('passes through non-matching path', async () => {
    const { status } = await new Promise((resolve, reject) => {
      const req = request({
        hostname: '127.0.0.1',
        port: t.port,
        path: '/other',
        method: 'POST',
        headers: { authorization: `Bearer ${t.token}` }
      }, res => {
        res.resume()
        res.on('end', () => resolve({ status: res.statusCode }))
      })
      req.on('error', reject)
      req.end()
    })

    t.assert.strictEqual(status, 204)
  })

  await t.test('passes through non-POST', async () => {
    const { status } = await new Promise((resolve, reject) => {
      const req = request({
        hostname: '127.0.0.1',
        port: t.port,
        path: '/mcp',
        method: 'GET',
        headers: { authorization: `Bearer ${t.token}` }
      }, res => {
        res.resume()
        res.on('end', () => resolve({ status: res.statusCode }))
      })
      req.on('error', reject)
      req.end()
    })

    t.assert.strictEqual(status, 204)
  })

  await t.test('handles POST to configured path', async () => {
    const { status, body } = await new Promise((resolve, reject) => {
      const req = request({
        hostname: '127.0.0.1',
        port: t.port,
        path: '/mcp',
        method: 'POST',
        headers: {
          authorization: `Bearer ${t.token}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream'
        }
      }, res => {
        let data = ''
        res.on('data', c => { data += c })
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(data) })
          } catch {
            resolve({ status: res.statusCode, body: data })
          }
        })
      })
      req.on('error', reject)
      req.write(JSON.stringify({
        jsonrpc: '2.0',
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          clientInfo: { name: 'test', version: '1.0' },
          capabilities: {}
        },
        id: 1
      }))
      req.end()
    })

    t.assert.ok([200, 202].includes(status))
    t.assert.strictEqual(body.result.serverInfo.name, 'mcq')
  })

  await t.test('reads req.user and passes to MCP context', async () => {
    await new Promise((resolve, reject) => {
      const req = request({
        hostname: '127.0.0.1',
        port: t.port,
        path: '/mcp',
        method: 'POST',
        headers: {
          authorization: `Bearer ${t.token}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream'
        }
      }, res => {
        res.resume()
        res.on('end', resolve)
      })
      req.on('error', reject)
      req.write(JSON.stringify({
        jsonrpc: '2.0',
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          clientInfo: { name: 'test', version: '1.0' },
          capabilities: {}
        },
        id: 1
      }))
      req.end()
    })

    const body = await new Promise((resolve, reject) => {
      const req = request({
        hostname: '127.0.0.1',
        port: t.port,
        path: '/mcp',
        method: 'POST',
        headers: {
          authorization: `Bearer ${t.token}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream'
        }
      }, res => {
        let data = ''
        res.on('data', c => { data += c })
        res.on('end', () => resolve(JSON.parse(data)))
      })
      req.on('error', reject)
      req.write(JSON.stringify({
        jsonrpc: '2.0',
        method: 'tools/call',
        params: { name: 'test.whoami', arguments: {} },
        id: 2
      }))
      req.end()
    })

    t.assert.strictEqual(body.result.sub, 'test-user')
  })
})
