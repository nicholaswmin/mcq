#!/usr/bin/env -S node --env-file-if-exists=.env

import { sign } from '../jwt/index.js'
import { parseArgs } from 'node:util'
import { realpathSync } from 'node:fs'
import { mkdir, writeFile, access } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const COMMANDS = ['start', 'mint', 'status', 'tool']

const DEFAULTS = {
  start: { port: 7357, path: '/mcp' },
  mint: {
    roles: ['db.read'],
    sub: 'user-1',
    iss: 'https://mcq.local',
    aud: 'mcq',
    days: 7
  }
}

export const parseCommand = (args = []) => {
  const cmd = COMMANDS.includes(args[0]) ? args[0] : null
  if (!cmd) return { cmd: null, opts: {} }

  const defaults = DEFAULTS[cmd] || {}

  const rest = args.slice(1)

  if (cmd === 'start') {
    let parsed
    try {
      parsed = parseArgs({
        args: rest,
        options: {
          port: { type: 'string', default: process.env.PORT || String(defaults.port) },
          path: { type: 'string', default: defaults.path }
        },
        strict: true,
        allowPositionals: false
      })
    } catch (err) {
      throw Object.assign(new Error(err.message), { code: 2 })
    }

    const port = Number(parsed.values.port)
    const path = String(parsed.values.path)

    if (!Number.isFinite(port) || port <= 0)
      throw Object.assign(new Error('invalid --port'), { code: 2 })

    if (!path.startsWith('/'))
      throw Object.assign(new Error('invalid --path'), { code: 2 })

    return { cmd, opts: { port, path } }
  }

  if (cmd === 'mint') {
    let parsed
    try {
      parsed = parseArgs({
        args: rest,
        options: {
          roles: { type: 'string', default: defaults.roles.join(',') },
          sub: { type: 'string', default: defaults.sub },
          iss: { type: 'string', default: defaults.iss },
          aud: { type: 'string', default: defaults.aud },
          days: { type: 'string', default: String(defaults.days) }
        },
        strict: true,
        allowPositionals: false
      })
    } catch (err) {
      throw Object.assign(new Error(err.message), { code: 2 })
    }

    const roles = String(parsed.values.roles)
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)

    const days = Number(parsed.values.days)

    if (!roles.length)
      throw Object.assign(new Error('invalid --roles'), { code: 2 })

    if (!Number.isFinite(days) || days <= 0)
      throw Object.assign(new Error('invalid --days'), { code: 2 })

    return {
      cmd,
      opts: {
        roles,
        sub: String(parsed.values.sub),
        iss: String(parsed.values.iss),
        aud: String(parsed.values.aud),
        days
      }
    }
  }

  if (cmd === 'status') {
    if (rest.length)
      throw Object.assign(new Error('status takes no flags'), { code: 2 })

    return { cmd, opts: {} }
  }

  if (cmd === 'tool') {
    const name = rest[0]
    if (!name)
      throw Object.assign(new Error('usage: mcq tool <name>'), { code: 2 })

    if (!/^[a-z][a-z0-9-]*$/.test(name))
      throw Object.assign(
        new Error('name must be lowercase alphanumeric with hyphens'),
        { code: 2 }
      )

    return { cmd, opts: { name } }
  }

  return { cmd, opts: {} }

}

const env = key => {
  const v = process.env[key]
  if (!v) throw Object.assign(new Error(`${key} environment variable required`), { code: 1 })
  return v
}

const parseCsv = val => String(val || '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean)

const mint = opts => {
  const secret = env('JWT_SECRET')

  const token = sign({
    sub: opts.sub,
    roles: opts.roles,
    iss: opts.iss,
    aud: opts.aud
  }, secret, { days: opts.days })

  process.stdout.write(token + '\n')
}

const start = async opts => {
  const secret = env('JWT_SECRET')

  const toolsDir = process.env.TOOLS_DIR || './tools'
  const max = Number(process.env.RATE_LIMIT_PER_HOUR || 0)
  const list = parseCsv(process.env.JWT_BLOCKLIST).map(s => s.toLowerCase())

  const { MCQ } = await import('../mcq/index.js')
  const app = new MCQ(toolsDir, { path: opts.path })

  app.listen(opts.port, {
    secret,
    rateLimitPerHour: max,
    jwtBlocklist: list,
    stderr: process.stderr
  }, () => {
    process.stdout.write(`http://127.0.0.1:${opts.port}${opts.path}\n`)
  })
}

const status = () => {
  process.stdout.write('mcq: no managed daemon; use your process manager\n')
}

const exists = path => access(path).then(() => true).catch(() => false)

const tool = async opts => {
  const dir = join(process.cwd(), 'tools', opts.name)

  if (await exists(dir))
    throw Object.assign(new Error(`tools/${opts.name} already exists`), { code: 1 })

  await mkdir(dir, { recursive: true })

  const pkg = {
    type: 'module',
    mcq: {
      name: `${opts.name}.pong`,
      description: 'Responds to a ping with pong',
      roles: []
    }
  }

  const index = `import { z } from 'zod'

const inputs = z.object({
  ping: z.string().describe('Send a ping')
})

const outputs = z.object({
  pong: z.string(),
  ts: z.number()
})

export const tool = {
  inputs,
  outputs,
  handler: async (args, ctx) => {
    ctx.log('${opts.name}.pong', { sub: ctx.user?.sub })
    return { pong: args.ping, ts: Date.now() }
  }
}
`

  await writeFile(join(dir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n')
  await writeFile(join(dir, 'index.js'), index)

  process.stdout.write(`tools/${opts.name}/\n`)
}

const main = async () => {
  const args = process.argv.slice(2)
  const { cmd, opts } = parseCommand(args)

  if (!cmd) {
    process.stderr.write('Usage: mcq <start|mint|status|tool>\n')
    process.exit(2)
  }

  if (cmd === 'mint') mint(opts)
  else if (cmd === 'start') await start(opts)
  else if (cmd === 'status') status()
  else if (cmd === 'tool') await tool(opts)
}

const isMain = (() => {
  const argv1 = process.argv[1]
  if (!argv1) return false
  const self = fileURLToPath(import.meta.url)
  try {
    return realpathSync(argv1) === realpathSync(self)
  } catch {
    return resolve(argv1) === self
  }
})()
if (isMain) main().catch(err => {
  process.stderr.write((err?.message || String(err)) + '\n')
  process.exit(err?.code === 2 ? 2 : 1)
})
