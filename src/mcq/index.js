import server from '../http/server/index.js'
import {
  authorise,
  blocklist,
  mcqserver,
  ratelimit,
  stdoutlog
} from '../http/middlewares/index.js'
import MCP from '../mcp/mcp/index.js'
import { loadTools } from '../tooling/loader/index.js'

export class MCQ {
  constructor(toolsDir, { path = '/mcp', log } = {}) {
    if (!toolsDir || typeof toolsDir !== 'string')
      throw new Error('MCQ: toolsDir (string) is required')

    this.toolsDir = toolsDir
    this.path = path
    this.log = typeof log === 'function' ? log : () => {}

    this.mcp = new MCP({ tools: [], path: this.path, log: this.log })
    this.ready = this.#loadTools()

    this.stack = []
  }

  async #loadTools() {
    const tools = await loadTools(this.toolsDir)
    this.mcp.tools = tools
    return tools
  }

  use(fn) {
    if (typeof fn !== 'function')
      throw new Error('MCQ.use: middleware function required')

    this.stack.push(fn)
    return this
  }

  listen(port, opts = {}, cb) {
    if (typeof opts === 'function') return this.listen(port, {}, opts)

    const {
      path = this.path,
      secret,
      rateLimitPerHour = 0,
      jwtBlocklist = [],
      stderr,
      accessLog
    } = opts || {}

    const app = server()

    app.use(ratelimit({ max: Number(rateLimitPerHour || 0) }))
    app.use(blocklist({ list: jwtBlocklist }))

    if (secret) app.use(authorise({ secret }))

    for (const fn of this.stack) app.use(fn)

    app.use(mcqserver({ path, mcp: this.mcp, ready: this.ready }))

    const write =
      stderr === true
        ? msg => process.stderr.write(msg)
        : typeof stderr === 'function'
          ? stderr === process.stderr.write
            ? msg => process.stderr.write(msg)
            : stderr
          : stderr && typeof stderr.write === 'function'
            ? msg => stderr.write(msg)
            : typeof accessLog === 'function'
              ? accessLog
              : accessLog && typeof accessLog.write === 'function'
                ? msg => accessLog.write(msg)
                : undefined

    if (write)
      app.use(stdoutlog({ log: write }))

    return app.listen(port, cb)
  }
}
