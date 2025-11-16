#!/usr/bin/env node

import { sign } from '../jwt/index.js'
import { parseArgs } from 'node:util'
import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const COMMANDS = ['start', 'mint', 'status']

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
          port: { type: 'string', default: String(defaults.port) },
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
  const server = (await import('../http/server/index.js')).default
  const { ratelimit, blocklist, stdoutlog, authorise, mcqserver } =
    await import('../http/middlewares/index.js')

  const secret = env('JWT_SECRET')

  const toolsDir = process.env.TOOLS_DIR || './tools'
  const max = Number(process.env.RATE_LIMIT_PER_HOUR || 0)
  const list = parseCsv(process.env.JWT_BLOCKLIST).map(s => s.toLowerCase())

  server()
    .use(ratelimit({ max }))
    .use(blocklist({ list }))
    .use(authorise({ secret }))
    .use(await mcqserver({ toolsDir, path: opts.path }))
    .use(stdoutlog({ log: msg => process.stderr.write(msg) }))
    .listen(opts.port, () => {
      process.stdout.write(`http://127.0.0.1:${opts.port}${opts.path}\n`)
    })
}

const status = () => {
  process.stdout.write('mcq: no managed daemon; use your process manager\n')
}

const main = async () => {
  const args = process.argv.slice(2)
  const { cmd, opts } = parseCommand(args)

  if (!cmd) {
    process.stderr.write('Usage: mcq <start|mint|status>\n')
    process.exit(2)
  }

  if (cmd === 'mint') mint(opts)
  else if (cmd === 'start') await start(opts)
  else if (cmd === 'status') status()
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
