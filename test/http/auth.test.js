import { test } from 'node:test'
import jwt from 'jsonwebtoken'
import { authorise } from '../../src/http/middlewares/auth/index.js'

const SECRET = 'test-secret-key-min-32-chars-long'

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

const signToken = (payload, secret = SECRET) =>
  jwt.sign(payload, secret, { algorithm: 'HS256' })

test('auth.bearer()', async t => {
  await t.test('returns 500 when no secret', async () => {
    const mw = authorise({ secret: null })
    const req = mockReq('Bearer token')
    const res = mockRes()
    mw(req, res, () => {})
    t.assert.strictEqual(res.statusCode, 500)
    t.assert.ok(res.body.includes('server_misconfig'))
  })

  await t.test('returns 401 for missing token', async () => {
    const mw = authorise({ secret: SECRET })
    const req = mockReq('')
    const res = mockRes()
    mw(req, res, () => {})
    t.assert.strictEqual(res.statusCode, 401)
  })

  await t.test('returns 401 for invalid token', async () => {
    const mw = authorise({ secret: SECRET })
    const req = mockReq('Bearer invalid.token.here')
    const res = mockRes()
    mw(req, res, () => {})
    t.assert.strictEqual(res.statusCode, 401)
  })

  await t.test('returns 401 for expired token', async () => {
    const token = signToken({
      sub: 'user',
      exp: Math.floor(Date.now() / 1000) - 3600
    })
    const mw = authorise({ secret: SECRET })
    const req = mockReq(`Bearer ${token}`)
    const res = mockRes()
    mw(req, res, () => {})
    t.assert.strictEqual(res.statusCode, 401)
  })

  await t.test('returns 401 for wrong secret', async () => {
    const token = jwt.sign({ sub: 'user' }, 'wrong-secret', {
      algorithm: 'HS256'
    })
    const mw = authorise({ secret: SECRET })
    const req = mockReq(`Bearer ${token}`)
    const res = mockRes()
    mw(req, res, () => {})
    t.assert.strictEqual(res.statusCode, 401)
  })

  await t.test('attaches req.user on valid token', async () => {
    const token = signToken({ sub: 'user-1', roles: ['db.read'] })
    const mw = authorise({ secret: SECRET })
    const req = mockReq(`Bearer ${token}`)
    const res = mockRes()
    let nextCalled = false
    mw(req, res, () => { nextCalled = true })
    t.assert.strictEqual(nextCalled, true)
    t.assert.ok(req.user)
  })

  await t.test('extracts sub and roles from claims', async () => {
    const token = signToken({
      sub: 'test-sub',
      roles: ['db.read', 'db.write'],
      email: 'a@b.com'
    })
    const mw = authorise({ secret: SECRET })
    const req = mockReq(`Bearer ${token}`)
    const res = mockRes()
    mw(req, res, () => {})
    t.assert.strictEqual(req.user.sub, 'test-sub')
    t.assert.deepStrictEqual(req.user.roles, ['db.read', 'db.write'])
    t.assert.strictEqual(req.user.email, 'a@b.com')
    t.assert.strictEqual(req.user.claims.email, 'a@b.com')
  })

  await t.test('handles token without Bearer prefix', async () => {
    const token = signToken({ sub: 'user' })
    const mw = authorise({ secret: SECRET })
    const req = mockReq(token)
    const res = mockRes()
    let nextCalled = false
    mw(req, res, () => { nextCalled = true })
    t.assert.strictEqual(nextCalled, true)
  })
})
