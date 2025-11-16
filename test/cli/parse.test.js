import { test } from 'node:test'
import { parseCommand } from '../../src/cli/index.js'

test('CLI argument parsing', async t => {
  await t.test('start command', async t => {
    await t.test('parses --port', () => {
      const { cmd, opts } = parseCommand(['start', '--port', '8080'])
      t.assert.strictEqual(cmd, 'start')
      t.assert.strictEqual(opts.port, 8080)
    })

    await t.test('parses --path', () => {
      const { cmd, opts } = parseCommand(['start', '--path', '/api'])
      t.assert.strictEqual(opts.path, '/api')
    })

    await t.test('uses defaults', () => {
      const { opts } = parseCommand(['start'])
      t.assert.strictEqual(opts.port, 7357)
      t.assert.strictEqual(opts.path, '/mcp')
    })
  })

  await t.test('mint command', async t => {
    await t.test('parses --roles as CSV', () => {
      const { opts } = parseCommand(['mint', '--roles', 'db.read,db.write'])
      t.assert.deepStrictEqual(opts.roles, ['db.read', 'db.write'])
    })

    await t.test('parses --sub', () => {
      const { opts } = parseCommand(['mint', '--sub', 'test-user'])
      t.assert.strictEqual(opts.sub, 'test-user')
    })

    await t.test('parses --iss', () => {
      const { opts } = parseCommand(['mint', '--iss', 'https://example.com'])
      t.assert.strictEqual(opts.iss, 'https://example.com')
    })

    await t.test('parses --aud', () => {
      const { opts } = parseCommand(['mint', '--aud', 'myapp'])
      t.assert.strictEqual(opts.aud, 'myapp')
    })

    await t.test('parses --days', () => {
      const { opts } = parseCommand(['mint', '--days', '14'])
      t.assert.strictEqual(opts.days, 14)
    })

    await t.test('uses defaults', () => {
      const { opts } = parseCommand(['mint'])
      t.assert.deepStrictEqual(opts.roles, ['db.read'])
      t.assert.strictEqual(opts.sub, 'user-1')
      t.assert.strictEqual(opts.iss, 'https://mcq.local')
      t.assert.strictEqual(opts.aud, 'mcq')
      t.assert.strictEqual(opts.days, 7)
    })
  })

  await t.test('status command', async t => {
    await t.test('parses without options', () => {
      const { cmd } = parseCommand(['status'])
      t.assert.strictEqual(cmd, 'status')
    })
  })

  await t.test('unknown command', async t => {
    await t.test('returns null cmd', () => {
      const { cmd } = parseCommand(['unknown'])
      t.assert.strictEqual(cmd, null)
    })
  })

  await t.test('no command', async t => {
    await t.test('returns null cmd', () => {
      const { cmd } = parseCommand([])
      t.assert.strictEqual(cmd, null)
    })
  })
})
