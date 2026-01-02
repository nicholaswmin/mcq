import { test } from 'node:test'
import { request } from 'node:http'
import { join } from 'node:path'
import { sign } from '../../src/jwt/index.js'
import server from '../../src/http/server/index.js'
import { authorise, mcqserver, blocklist } from '../../src/http/middlewares/index.js'
import MCP from '../../src/mcp/mcp/index.js'
import { loadTools } from '../../src/tooling/loader/index.js'

const SECRET = 'integration-test-secret-32chars!'

const start = app => new Promise(resolve => {
  const srv = app.listen(0, () => resolve(srv))
})

const stop = srv => new Promise((resolve, reject) => {
  srv.close(err => err ? reject(err) : resolve())
})

const fetch = (port, path, { method = 'POST', headers = {}, body } = {}) =>
  new Promise((resolve, reject) => {
    const req = request({
      hostname: 'localhost',
      port,
      path,
      method,
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...headers
      }
    }, res => {
      let data = ''
      res.on('data', chunk => { data += chunk })
      res.on('end', () => resolve({ status: res.statusCode, data }))
    })
    req.on('error', reject)
    if (body) req.write(JSON.stringify(body))
    req.end()
  })

test('full HTTP stack', async t => {
  let srv
  let port
  const toolsDir = new URL('../fixtures/integration-tools', import.meta.url)
    .pathname

  t.before(async () => {
    const { mkdir, writeFile } = await import('node:fs/promises')
    await mkdir(join(toolsDir, 'ping'), { recursive: true })
    await writeFile(`${toolsDir}/ping/package.json`, JSON.stringify({
      type: 'module',
      mcq: {
        name: 'test.ping',
        description: 'Test ping',
        roles: ['tester']
      }
    }))
    await writeFile(`${toolsDir}/ping/index.js`, `
import { z } from 'zod'
export const tool = {
  inputs: z.object({ msg: z.string().optional() }),
  outputs: z.object({ pong: z.boolean() }),
  handler: async () => ({ pong: true })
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

  await t.test('unauthorized request returns 401', async () => {
    const { status } = await fetch(port, '/mcp')
    t.assert.strictEqual(status, 401)
  })

  await t.test('authorized request with wrong path returns 404', async () => {
    const token = sign({ sub: 'user', roles: ['tester'] }, SECRET)
    const { status } = await fetch(port, '/wrong', {
      headers: { authorization: `Bearer ${token}` }
    })
    t.assert.strictEqual(status, 404)
  })

  await t.test('authorized POST can call tool', async () => {
    const token = sign({ sub: 'user', roles: ['tester'] }, SECRET)

    await fetch(port, '/mcp', {
      headers: { authorization: `Bearer ${token}` },
      body: {
        jsonrpc: '2.0',
        method: 'initialize',
        id: 1,
        params: {
          protocolVersion: '2024-11-05',
          clientInfo: { name: 'test', version: '1.0' },
          capabilities: {}
        }
      }
    })

    const { status, data } = await fetch(port, '/mcp', {
      headers: { authorization: `Bearer ${token}` },
      body: {
        jsonrpc: '2.0',
        method: 'tools/call',
        id: 2,
        params: { name: 'test.ping', arguments: {} }
      }
    })

    t.assert.ok([200, 202].includes(status))
    const body = JSON.parse(data)
    t.assert.strictEqual(body.result.pong, true)
  })
})

test('RBAC integration', async t => {
  let srv
  let port
  const toolsDir = new URL('../fixtures/rbac-tools', import.meta.url).pathname

  t.before(async () => {
    const { mkdir, writeFile } = await import('node:fs/promises')
    await mkdir(join(toolsDir, 'admin-action'), { recursive: true })
    await writeFile(`${toolsDir}/admin-action/package.json`, JSON.stringify({
      type: 'module',
      mcq: {
        name: 'admin.action',
        description: 'Admin only',
        roles: ['admin']
      }
    }))
    await writeFile(`${toolsDir}/admin-action/index.js`, `
import { z } from 'zod'
export const tool = {
  inputs: z.object({}),
  outputs: z.object({ ok: z.boolean() }),
  handler: async () => ({ ok: true })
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

  await t.test('non-admin user cannot call admin tool', async () => {
    const token = sign({ sub: 'user', roles: ['reader'] }, SECRET)

    await fetch(port, '/mcp', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: {
        jsonrpc: '2.0',
        method: 'initialize',
        id: 1,
        params: {
          protocolVersion: '2024-11-05',
          clientInfo: { name: 'test', version: '1.0' },
          capabilities: {}
        }
      }
    })

    const { data } = await fetch(port, '/mcp', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: {
        jsonrpc: '2.0',
        method: 'tools/call',
        id: 2,
        params: { name: 'admin.action', arguments: {} }
      }
    })

    const body = JSON.parse(data)
    t.assert.strictEqual(body.result.isError, true)
    t.assert.ok(body.result.content?.[0]?.text?.includes('missing roles'))
  })

  await t.test('admin user can call admin tool', async () => {
    const token = sign({ sub: 'admin', roles: ['admin'] }, SECRET)

    await fetch(port, '/mcp', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: {
        jsonrpc: '2.0',
        method: 'initialize',
        id: 1,
        params: {
          protocolVersion: '2024-11-05',
          clientInfo: { name: 'test', version: '1.0' },
          capabilities: {}
        }
      }
    })

    const { status, data } = await fetch(port, '/mcp', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: {
        jsonrpc: '2.0',
        method: 'tools/call',
        id: 2,
        params: { name: 'admin.action', arguments: {} }
      }
    })

    t.assert.ok([200, 202].includes(status))
    const body = JSON.parse(data)
    t.assert.strictEqual(body.result.ok, true)
  })
})

test('blocklist integration', async t => {
  let srv
  let port
  const toolsDir = new URL('../fixtures/block-tools', import.meta.url).pathname
  const blockedToken = sign({ sub: 'blocked' }, SECRET)

  t.before(async () => {
    const { mkdir, writeFile } = await import('node:fs/promises')
    await mkdir(join(toolsDir, 'open'), { recursive: true })
    await writeFile(`${toolsDir}/open/package.json`, JSON.stringify({
      type: 'module',
      mcq: {
        name: 'test.open',
        description: 'Open tool'
      }
    }))
    await writeFile(`${toolsDir}/open/index.js`, `
import { z } from 'zod'
export const tool = {
  inputs: z.object({}),
  outputs: z.object({}),
  handler: async () => ({})
}
`)
    const tools = await loadTools(toolsDir)
    const mcp = new MCP({ tools, path: '/mcp' })
    srv = await start(server()
      .use(blocklist({ list: [blockedToken.slice(0, 20)] }))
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

  await t.test('blocklisted token returns 401', async () => {
    const { status } = await fetch(port, '/mcp', {
      method: 'POST',
      headers: { authorization: `Bearer ${blockedToken}` },
      body: { any: 'thing' }
    })
    t.assert.strictEqual(status, 401)
  })
})
