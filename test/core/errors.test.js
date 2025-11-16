import { test } from 'node:test'
import { ForbiddenError } from '../../src/core/errors/index.js'

test('ForbiddenError', async t => {
  await t.test('has name ForbiddenError', () => {
    const err = new ForbiddenError()
    t.assert.strictEqual(err.name, 'ForbiddenError')
  })

  await t.test('default message is forbidden', () => {
    const err = new ForbiddenError()
    t.assert.strictEqual(err.message, 'forbidden')
  })

  await t.test('accepts custom message', () => {
    const err = new ForbiddenError('denied')
    t.assert.strictEqual(err.message, 'denied')
  })

  await t.test('is instance of Error', () => {
    const err = new ForbiddenError()
    t.assert.ok(err instanceof Error)
  })
})
