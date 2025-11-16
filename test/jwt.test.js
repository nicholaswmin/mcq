import { test } from 'node:test'
import jwt from 'jsonwebtoken'
import { sign, verify } from '../src/jwt/index.js'

const SECRET = 'test-secret-key-min-32-chars-long'

test('jwt', async t => {
  await t.test('#sign', async t => {
    await t.test('creates HS256 token', () => {
      const token = sign({ sub: 'user' }, SECRET)
      const header = JSON.parse(
        Buffer.from(token.split('.')[0], 'base64url').toString()
      )
      t.assert.strictEqual(header.alg, 'HS256')
    })

    await t.test('includes iss, aud, sub, iat, exp, roles', () => {
      const token = sign({
        sub: 'user-1',
        roles: ['db.read'],
        iss: 'https://mcq.local',
        aud: 'mcq'
      }, SECRET, { days: 7 })

      const decoded = jwt.decode(token)
      t.assert.strictEqual(decoded.sub, 'user-1')
      t.assert.strictEqual(decoded.iss, 'https://mcq.local')
      t.assert.strictEqual(decoded.aud, 'mcq')
      t.assert.deepStrictEqual(decoded.roles, ['db.read'])
      t.assert.ok(decoded.iat)
      t.assert.ok(decoded.exp)
    })

    await t.test('exp is iat + days in seconds', () => {
      const token = sign({ sub: 'user' }, SECRET, { days: 1 })
      const decoded = jwt.decode(token)
      const diff = decoded.exp - decoded.iat
      t.assert.strictEqual(diff, 86400)
    })

    await t.test('defaults to 7 days', () => {
      const token = sign({ sub: 'user' }, SECRET)
      const decoded = jwt.decode(token)
      const diff = decoded.exp - decoded.iat
      t.assert.strictEqual(diff, 7 * 86400)
    })
  })

  await t.test('#verify', async t => {
    await t.test('returns decoded claims for valid token', () => {
      const token = sign({ sub: 'user-1', roles: ['db.read'] }, SECRET)
      const claims = verify(token, SECRET)
      t.assert.strictEqual(claims.sub, 'user-1')
      t.assert.deepStrictEqual(claims.roles, ['db.read'])
    })

    await t.test('throws for invalid signature', () => {
      const token = sign({ sub: 'user' }, SECRET)
      t.assert.throws(
        () => verify(token, 'wrong-secret'),
        /signature/i
      )
    })

    await t.test('throws for expired token', () => {
      const token = jwt.sign(
        { sub: 'user', exp: Math.floor(Date.now() / 1000) - 3600 },
        SECRET,
        { algorithm: 'HS256' }
      )
      t.assert.throws(
        () => verify(token, SECRET),
        /expired/i
      )
    })

    await t.test('rejects non-HS256 algorithm', () => {
      const token = jwt.sign({ sub: 'user' }, SECRET, { algorithm: 'HS384' })
      t.assert.throws(
        () => verify(token, SECRET),
        /algorithm/i
      )
    })
  })
})
