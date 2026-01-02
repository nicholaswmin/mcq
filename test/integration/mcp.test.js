import { test } from 'node:test'
import { request } from 'node:http'
import { join } from 'node:path'
import { sign } from '../../src/jwt/index.js'
import server from '../../src/http/server/index.js'
import { authorise, mcqserver } from '../../src/http/middlewares/index.js'
import MCP from '../../src/mcp/mcp/index.js'
import { loadTools } from '../../src/tooling/loader/index.js'

const SECRET = 'mcp-integration-test-secret-32ch'

const start = app => new Promise(resolve => {
  const srv = app.listen(0, () => resolve(srv))
})

const stop = srv => new Promise((resolve, reject) => {
  srv.close(err => err ? reject(err) : resolve())
})

const rpc = (port, token, method, params = {}, id = 1) =>
  new Promise((resolve, reject) => {
    const body = JSON.stringify({ jsonrpc: '2.0', method, params, id })
    const req = request({
      hostname: 'localhost',
      port,
      path: '/mcp',
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
        accept: 'application/json, text/event-stream'
      }
    }, res => {
      let data = ''
      res.on('data', chunk => { data += chunk })
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) })
        } catch {
          resolve({ status: res.statusCode, body: data })
        }
      })
    })
    req.on('error', reject)
    req.write(body)
    req.end()
  })

test('MCP protocol', async t => {
  let srv
  let port
  const toolsDir = new URL('../fixtures/mcp-tools', import.meta.url).pathname
  const token = sign({ sub: 'user', roles: ['reader'] }, SECRET)

  t.before(async () => {
    const { mkdir, writeFile } = await import('node:fs/promises')
    await mkdir(join(toolsDir, 'data-read'), { recursive: true })
    await writeFile(`${toolsDir}/data-read/package.json`, JSON.stringify({
      type: 'module',
      mcq: {
        name: 'data.read',
        description: 'Read data',
        roles: ['reader']
      }
    }))
    await writeFile(`${toolsDir}/data-read/index.js`, `
import { z } from 'zod'
export const tool = {
  inputs: z.object({ id: z.string() }),
  outputs: z.object({ found: z.boolean() }),
  handler: async args => ({ found: args.id === 'exists' })
}
`)
    const tools = await loadTools(toolsDir)
    const mcp = new MCP({ tools, path: '/mcp' })
    srv = await start(server()
      .use(authorise({ secret: SECRET }))
      .use(mcqserver({ path: '/mcp', mcp }))
    )
    port = srv.address().port
  })

  t.after(async () => {
    if (srv) await stop(srv)
    const { rm } = await import('node:fs/promises')
    await rm(toolsDir, { recursive: true, force: true })
  })

  await t.test('initialize returns server info', async () => {
    const { status, body } = await rpc(port, token, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0' }
    })
    t.assert.ok([200, 202].includes(status))
    t.assert.ok(body.result || body.id)
  })

  await t.test('tools/list returns registered tools', async () => {
    await rpc(port, token, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0' }
    })

    const { body } = await rpc(port, token, 'tools/list', {})
    const names = body.result.tools.map(t => t.name)
    t.assert.ok(names.includes('data.read'))
  })
})

test('MCP RBAC', async t => {
  let srv
  let port
  const toolsDir = new URL('../fixtures/mcp-rbac-tools', import.meta.url)
    .pathname

  t.before(async () => {
    const { mkdir, writeFile } = await import('node:fs/promises')
    await mkdir(join(toolsDir, 'admin-delete'), { recursive: true })
    await writeFile(`${toolsDir}/admin-delete/package.json`, JSON.stringify({
      type: 'module',
      mcq: {
        name: 'admin.delete',
        description: 'Delete resource',
        roles: ['admin']
      }
    }))
    await writeFile(`${toolsDir}/admin-delete/index.js`, `
import { z } from 'zod'
export const tool = {
  inputs: z.object({ id: z.string() }),
  outputs: z.object({ deleted: z.boolean() }),
  handler: async () => ({ deleted: true })
}
`)
    const tools = await loadTools(toolsDir)
    const mcp = new MCP({ tools, path: '/mcp' })
    srv = await start(server()
      .use(authorise({ secret: SECRET }))
      .use(mcqserver({ path: '/mcp', mcp }))
    )
    port = srv.address().port
  })

  t.after(async () => {
    if (srv) await stop(srv)
    const { rm } = await import('node:fs/promises')
    await rm(toolsDir, { recursive: true, force: true })
  })

  await t.test('user with admin role can call tool', async () => {
    const adminToken = sign({ sub: 'admin', roles: ['admin'] }, SECRET)

    await rpc(port, adminToken, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0' }
    })

    const { body } = await rpc(port, adminToken, 'tools/call', {
      name: 'admin.delete',
      arguments: { id: 'res-1' }
    })

    t.assert.strictEqual(body.result.deleted, true)
  })

  await t.test('user without admin role gets error', async () => {
    const userToken = sign({ sub: 'user', roles: ['reader'] }, SECRET)

    await rpc(port, userToken, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0' }
    })

    const { body } = await rpc(port, userToken, 'tools/call', {
      name: 'admin.delete',
      arguments: { id: 'res-1' }
    })

    t.assert.strictEqual(body.result.isError, true)
    t.assert.ok(body.result.content?.[0]?.text?.includes('missing roles'))
  })
})
