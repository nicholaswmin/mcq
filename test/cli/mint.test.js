import { test } from 'node:test'
import { spawn } from 'node:child_process'
import jwt from 'jsonwebtoken'

const SECRET = 'test-secret-for-mint-command-32ch'

const run = (args, env = {}) => new Promise((resolve, reject) => {
  const proc = spawn('node', ['src/cli/index.js', ...args], {
    env: { ...process.env, ...env },
    cwd: process.cwd()
  })

  let stdout = ''
  let stderr = ''

  proc.stdout.on('data', d => { stdout += d })
  proc.stderr.on('data', d => { stderr += d })

  proc.on('close', code => resolve({ code, stdout, stderr }))
  proc.on('error', reject)
})

test('mcq mint', async t => {
  await t.test('requires JWT_SECRET env', async () => {
    const { code, stderr } = await run(['mint'], { JWT_SECRET: '' })
    t.assert.strictEqual(code, 1)
    t.assert.ok(stderr.includes('JWT_SECRET'))
  })

  await t.test('outputs valid JWT to stdout', async () => {
    const { code, stdout } = await run(['mint'], { JWT_SECRET: SECRET })
    t.assert.strictEqual(code, 0)
    const token = stdout.trim()
    const decoded = jwt.verify(token, SECRET, { algorithms: ['HS256'] })
    t.assert.ok(decoded.sub)
  })

  await t.test('token contains specified claims', async () => {
    const { stdout } = await run(
      ['mint', '--sub', 'custom-user', '--roles', 'db.admin'],
      { JWT_SECRET: SECRET }
    )
    const decoded = jwt.decode(stdout.trim())
    t.assert.strictEqual(decoded.sub, 'custom-user')
    t.assert.deepStrictEqual(decoded.roles, ['db.admin'])
  })
})
