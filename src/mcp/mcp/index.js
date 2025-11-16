import { AsyncLocalStorage } from 'node:async_hooks'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import {
  StreamableHTTPServerTransport
} from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { loadTools } from '../loader/index.js'
import { createCoreServer } from '../../core/server/index.js'
import { json, readJson } from '../../http/util/index.js'

export default class MCP {
  constructor({ toolsDir, path = '/mcp', log } = {}) {
    this.path = path
    this.log = typeof log === 'function' ? log : () => {}
    this.tools = []
    this.ctxStore = new AsyncLocalStorage()

    this.ready = this.#init(toolsDir)
  }

  async #init(toolsDir) {
    this.tools = await loadTools(toolsDir)
  }

  http = ({ getUser } = {}) => async (req, res) => {
    const url = new URL(req.url || '/', 'http://x')

    if (url.pathname !== this.path) {
      json(res, 404, { error: 'not_found' })
      return
    }

    if (req.method !== 'POST') {
      json(res, 405, { error: 'method_not_allowed' })
      return
    }

    const body = await readJson(req, res)
    if (!body) return

    const user = getUser ? getUser(req) : undefined
    const ctx = { user, log: this.log }

    await this.ready

    const mcpServer = new McpServer({ name: 'mcq', version: '1.0.0' })
    const coreServer = createCoreServer(mcpServer, this.ctxStore)
    for (const tool of this.tools)
      coreServer.registerTool(tool)

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true
    })

    let cleanedUp = false
    const cleanup = () => {
      if (cleanedUp) return
      cleanedUp = true
      Promise.resolve(transport.close()).catch(() => {})
      Promise.resolve(mcpServer.close()).catch(() => {})
    }

    res.once('close', cleanup)
    res.once('finish', cleanup)

    try {
      await this.ctxStore.run(ctx, async () => {
        await mcpServer.connect(transport)
        await transport.handleRequest(req, res, body)
      })
    } catch (err) {
      this.log('mcp.http_error', { message: err?.message })
      if (!res.headersSent)
        json(res, 500, { error: 'internal' })
    }
  }
}
