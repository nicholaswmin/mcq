import { test } from 'node:test'
import { ratelimit } from '../../src/http/middlewares/rate/index.js'

const mockReq = (headers = {}, ip = '127.0.0.1') => ({
  headers,
  socket: { remoteAddress: ip }
})

const mockRes = () => {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader: (k, v) => { res.headers[k] = v },
    end: data => { res.body = data }
  }
  return res
}

test('rate.limit()', async t => {
  await t.test('passes through when no limit set', async () => {
    const mw = ratelimit({ max: 0 })
    const req = mockReq()
    const res = mockRes()
    let nextCalled = false
    mw(req, res, () => { nextCalled = true })
    t.assert.strictEqual(nextCalled, true)
  })

  await t.test('allows requests under limit', async () => {
    const mw = ratelimit({ max: 5 })
    const req = mockReq()
    const res = mockRes()
    let count = 0

    for (let i = 0; i < 5; i++) {
      mw(req, res, () => { count++ })
    }

    t.assert.strictEqual(count, 5)
  })

  await t.test('returns 429 over limit', async () => {
    const mw = ratelimit({ max: 2 })
    const req = mockReq()
    const res = mockRes()

    mw(req, res, () => {})
    mw(req, res, () => {})
    mw(req, res, () => {})

    t.assert.strictEqual(res.statusCode, 429)
    t.assert.ok(res.body.includes('rate_limited'))
  })

  await t.test('resets after window', async () => {
    const mw = ratelimit({ max: 1, windowMs: 50 })
    const req = mockReq()
    const res = mockRes()

    mw(req, res, () => {})
    mw(req, res, () => {})
    t.assert.strictEqual(res.statusCode, 429)

    await new Promise(r => setTimeout(r, 60))

    const res2 = mockRes()
    let nextCalled = false
    mw(req, res2, () => { nextCalled = true })
    t.assert.strictEqual(nextCalled, true)
  })

  await t.test('keys by authorization header', async () => {
    const mw = ratelimit({ max: 1 })
    const req1 = mockReq({ authorization: 'Bearer token1' })
    const req2 = mockReq({ authorization: 'Bearer token2' })
    const res1 = mockRes()
    const res2 = mockRes()

    mw(req1, res1, () => {})
    mw(req1, res1, () => {})
    t.assert.strictEqual(res1.statusCode, 429)

    let nextCalled = false
    mw(req2, res2, () => { nextCalled = true })
    t.assert.strictEqual(nextCalled, true)
  })

  await t.test('keys by IP when no auth', async () => {
    const mw = ratelimit({ max: 1 })
    const req1 = mockReq({}, '10.0.0.1')
    const req2 = mockReq({}, '10.0.0.2')
    const res1 = mockRes()
    const res2 = mockRes()

    mw(req1, res1, () => {})
    mw(req1, res1, () => {})
    t.assert.strictEqual(res1.statusCode, 429)

    let nextCalled = false
    mw(req2, res2, () => { nextCalled = true })
    t.assert.strictEqual(nextCalled, true)
  })
})
