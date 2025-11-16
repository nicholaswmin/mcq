import { test } from 'node:test'
import { request } from 'node:http'
import server from '../../src/http/server/index.js'

const fetch = (port, opts = {}) => new Promise((resolve, reject) => {
  const req = request({
    hostname: '127.0.0.1',
    port,
    path: opts.path || '/',
    method: opts.method || 'GET',
    headers: opts.headers || {}
  }, res => {
    let body = ''
    res.on('data', chunk => body += chunk)
    res.on('end', () => resolve({ status: res.statusCode, body }))
  })
  req.on('error', reject)
  if (opts.body) req.write(opts.body)
  req.end()
})

test('server factory', async t => {
  await t.test('#use', async t => {
    await t.test('returns api for chaining', () => {
      const app = server()
      const result = app.use(() => {})
      t.assert.strictEqual(result, app)
    })
  })

  await t.test('#listen', async t => {
    await t.test('returns server instance', () => {
      const app = server()
      const srv = app.listen(0)
      t.assert.ok(srv.close)
      srv.close()
    })

    await t.test('accepts callback', async () => {
      const app = server()
      let called = false
      const srv = app.listen(0, () => { called = true })
      await new Promise(r => setTimeout(r, 50))
      t.assert.strictEqual(called, true)
      srv.close()
    })
  })

  await t.test('middleware execution', async t => {
    await t.test('calls middlewares in order', async () => {
      const order = []
      const app = server()
        .use((req, res, next) => { order.push(1); next() })
        .use((req, res, next) => { order.push(2); next() })
        .use((req, res) => {
          order.push(3)
          res.end('done')
        })

      const srv = app.listen(0)
      const port = srv.address().port
      await fetch(port)
      t.assert.deepStrictEqual(order, [1, 2, 3])
      srv.close()
    })

    await t.test('stops chain when res ended', async () => {
      const order = []
      const app = server()
        .use((req, res) => {
          order.push(1)
          res.end('stopped')
        })
        .use((req, res, next) => { order.push(2); next() })

      const srv = app.listen(0)
      const port = srv.address().port
      await fetch(port)
      t.assert.deepStrictEqual(order, [1])
      srv.close()
    })

    await t.test('returns 404 when no middleware handles', async () => {
      const app = server()
        .use((req, res, next) => next())
        .use((req, res, next) => next())

      const srv = app.listen(0)
      const port = srv.address().port
      const { status, body } = await fetch(port)
      t.assert.strictEqual(status, 404)
      t.assert.ok(body.includes('not_found'))
      srv.close()
    })

    await t.test('returns 500 on error', async () => {
      const app = server()
        .use(() => { throw new Error('boom') })

      const srv = app.listen(0)
      const port = srv.address().port
      const { status, body } = await fetch(port)
      t.assert.strictEqual(status, 500)
      t.assert.ok(body.includes('internal'))
      srv.close()
    })

    await t.test('handles async middleware', async () => {
      const app = server()
        .use(async (req, res, next) => {
          await new Promise(r => setTimeout(r, 10))
          next()
        })
        .use((req, res) => res.end('async-done'))

      const srv = app.listen(0)
      const port = srv.address().port
      const { body } = await fetch(port)
      t.assert.strictEqual(body, 'async-done')
      srv.close()
    })

    await t.test('handles async error', async () => {
      const app = server()
        .use(async () => {
          await new Promise(r => setTimeout(r, 10))
          throw new Error('async-boom')
        })

      const srv = app.listen(0)
      const port = srv.address().port
      const { status } = await fetch(port)
      t.assert.strictEqual(status, 500)
      srv.close()
    })
  })
})
