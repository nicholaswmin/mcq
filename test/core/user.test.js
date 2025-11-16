import { test } from 'node:test'
import { User } from '../../src/core/user/index.js'

test('User', async t => {
  await t.test('#constructor', async t => {
    await t.test('extracts sub from claims', () => {
      const u = new User({ sub: 'user-1' })
      t.assert.strictEqual(u.sub, 'user-1')
    })

    await t.test('defaults sub to empty string', () => {
      const u = new User({})
      t.assert.strictEqual(u.sub, '')
    })

    await t.test('extracts roles array', () => {
      const u = new User({ roles: ['a', 'b'] })
      t.assert.deepStrictEqual(u.roles, ['a', 'b'])
    })

    await t.test('defaults roles to empty array', () => {
      const u = new User({})
      t.assert.deepStrictEqual(u.roles, [])
    })

    await t.test('coerces non-array roles to empty', () => {
      const u = new User({ roles: 'admin' })
      t.assert.deepStrictEqual(u.roles, [])
    })

    await t.test('extracts email from claims', () => {
      const u = new User({ email: 'a@b.com' })
      t.assert.strictEqual(u.email, 'a@b.com')
    })

    await t.test('stores raw claims', () => {
      const claims = { sub: 'x', foo: 'bar' }
      const u = new User(claims)
      t.assert.strictEqual(u.claims.foo, 'bar')
    })
  })

  await t.test('#hasAny', async t => {
    t.beforeEach(t => {
      t.user = new User({ roles: ['db.read', 'db.write'] })
    })

    await t.test('returns true when user has one of roles', t => {
      t.assert.strictEqual(t.user.hasAny(['db.read']), true)
    })

    await t.test('returns true when user has any of multiple', t => {
      t.assert.strictEqual(t.user.hasAny(['db.admin', 'db.read']), true)
    })

    await t.test('returns false when user has none', t => {
      t.assert.strictEqual(t.user.hasAny(['db.admin']), false)
    })

    await t.test('returns false for empty required array', t => {
      t.assert.strictEqual(t.user.hasAny([]), false)
    })
  })

  await t.test('#requireAny', async t => {
    t.beforeEach(t => {
      t.user = new User({ roles: ['db.read'] })
    })

    await t.test('does not throw when user has role', t => {
      t.assert.doesNotThrow(() => t.user.requireAny(['db.read']))
    })

    await t.test('throws ForbiddenError when user lacks roles', t => {
      t.assert.throws(
        () => t.user.requireAny(['db.admin']),
        { name: 'ForbiddenError' }
      )
    })

    await t.test('does not throw for empty required array', t => {
      t.assert.doesNotThrow(() => t.user.requireAny([]))
    })

    await t.test('does not throw for undefined required', t => {
      t.assert.doesNotThrow(() => t.user.requireAny(undefined))
    })
  })
})
