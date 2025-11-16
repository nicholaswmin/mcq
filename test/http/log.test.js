import { test } from 'node:test'
import { stdoutlog } from '../../src/http/middlewares/log/index.js'

test('log.stdout()', async t => {
  await t.test('calls next immediately', async () => {
    const mw = stdoutlog()
    const req = { method: 'GET', url: '/test' }
    const listeners = {}
    const res = {
      on: (ev, fn) => { listeners[ev] = fn }
    }
    let nextCalled = false
    mw(req, res, () => { nextCalled = true })
    t.assert.strictEqual(nextCalled, true)
  })

  await t.test('registers finish listener', async () => {
    const mw = stdoutlog()
    const req = { method: 'GET', url: '/test' }
    const listeners = {}
    const res = {
      on: (ev, fn) => { listeners[ev] = fn }
    }
    mw(req, res, () => {})
    t.assert.ok(listeners.finish)
  })

  await t.test('logs on finish', async () => {
    const logs = []
    const mw = stdoutlog({
      log: msg => logs.push(msg)
    })
    const req = { method: 'POST', url: '/mcp' }
    const listeners = {}
    const res = {
      statusCode: 200,
      on: (ev, fn) => { listeners[ev] = fn }
    }
    mw(req, res, () => {})
    listeners.finish()
    t.assert.strictEqual(logs.length, 1)
    t.assert.ok(logs[0].includes('POST'))
    t.assert.ok(logs[0].includes('/mcp'))
    t.assert.ok(logs[0].includes('200'))
  })
})
