import { test } from 'node:test'
import { blocklist } from '../../src/http/middlewares/block/index.js'

const mockReq = auth => ({
  headers: { authorization: auth }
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

test('block.blocklist()', async t => {
  await t.test('passes through when no blocklist', async () => {
    const mw = blocklist({ list: [] })
    const req = mockReq('Bearer sometoken')
    const res = mockRes()
    let nextCalled = false
    mw(req, res, () => { nextCalled = true })
    t.assert.strictEqual(nextCalled, true)
  })

  await t.test('blocks exact match', async () => {
    const mw = blocklist({ list: ['revokedtoken'] })
    const req = mockReq('Bearer revokedtoken')
    const res = mockRes()
    let nextCalled = false
    mw(req, res, () => { nextCalled = true })
    t.assert.strictEqual(nextCalled, false)
    t.assert.strictEqual(res.statusCode, 401)
  })

  await t.test('blocks case insensitive', async () => {
    const mw = blocklist({ list: ['REVOKEDTOKEN'] })
    const req = mockReq('Bearer revokedtoken')
    const res = mockRes()
    mw(req, res, () => {})
    t.assert.strictEqual(res.statusCode, 401)
  })

  await t.test('blocks substring match', async () => {
    const mw = blocklist({ list: ['abc'] })
    const req = mockReq('Bearer xxxabcxxx')
    const res = mockRes()
    mw(req, res, () => {})
    t.assert.strictEqual(res.statusCode, 401)
  })

  await t.test('returns 401 with reason revoked', async () => {
    const mw = blocklist({ list: ['badtoken'] })
    const req = mockReq('Bearer badtoken')
    const res = mockRes()
    mw(req, res, () => {})
    t.assert.ok(res.body.includes('revoked'))
  })

  await t.test('passes through non-matching token', async () => {
    const mw = blocklist({ list: ['blocked'] })
    const req = mockReq('Bearer goodtoken')
    const res = mockRes()
    let nextCalled = false
    mw(req, res, () => { nextCalled = true })
    t.assert.strictEqual(nextCalled, true)
  })
})
