# MCQ: Minimal MCP HTTP Server Wrapper (Spec)

This file describes the **current implemented contract** of this repo.

---

## Goals

- Small MCP-over-HTTP server you can run via CLI or embed in Node.
- Keep layers separated:
  - tools: pure domain logic (no HTTP/JWT/MCP SDK imports)
  - core: RBAC + adapter to the MCP SDK
  - HTTP: Node server + JWT auth + plumbing
- Tool metadata lives in a **manifest** (not in tool code).

---

## Runtime

- Node.js >= 22
- ESM only (`"type": "module"`)

---

## Layout (as implemented)

```text
.
  src/
    cli/
    core/
      errors/
      server/
      tool/
      user/
    http/
      middlewares/
        auth/
        block/
        log/
        mcqserver/
        rate/
      server/
      util/
    jwt/
    mcp/
      mcp/
    mcq/
    tooling/
      loader/
  tools/
    example/
      package.json
      index.js
  test/
  package.json
  README.md
  SPEC.md
```

---

## Tool Authoring (`tools/**`)

Each tool is a folder with:

- `package.json` (metadata)
- `index.js` (schemas + handler)

```text
tools/
  gin/
    package.json
    index.js
```

### Tool Manifest (`tools/<tool>/package.json`)

All metadata comes from `package.json` under `mcq`:

- `mcq.name` (string, required) tool name (`namespace.operation`)
- `mcq.description` (string, required)
- `mcq.roles` (optional) string[] or CSV string of roles

Example:

```json
{
  "type": "module",
  "mcq": {
    "name": "gin.ping",
    "description": "Ping tool",
    "roles": ["tester"]
  }
}
```

### Tool Code (`tools/<tool>/index.js`)

Tool code exports a **named export** called `tool`. It contains **no metadata**.

- `inputs` (zod schema)
- `outputs` (zod schema)
- `handler(args, ctx)` (async)

Example:

```js
import { z } from 'zod'

export const tool = {
  inputs: z.object({ message: z.string().optional() }),
  outputs: z.object({ pong: z.boolean() }),
  handler: async (args, ctx) => {
    ctx.log('gin.ping', { sub: ctx.user?.sub })
    return { pong: true }
  }
}
```

Handler context (`ctx`):

- `user` (a `User` instance, or `undefined`)
- `log` (function)

Rules:

- Tools MUST NOT import HTTP modules, JWT modules, or the MCP SDK.
- Tool metadata MUST NOT appear in tool code (`name`, `description`, `roles`).

---

## Tool Loading (`src/tooling/loader/**`)

`loadTools(dir)` scans `dir` for subdirectories and loads each tool:

- reads `tools/<tool>/package.json` and requires `mcq.name` + `mcq.description`
- imports `tools/<tool>/index.js` and requires a `tool` export
- rejects inline `name/description/roles` in `index.js`
- validates:
  - `tool.inputs` is a zod schema
  - `tool.outputs` is a zod schema
  - `tool.handler` is a function
- returns a list of ToolDefinitions used by core:

```ts
{
  name: string
  description: string
  roles: string[]
  inputs: ZodType
  outputs: ZodType
  handler: (args, ctx) => Promise<any>
}
```

Optional override (implemented):

- repo root `package.json` may define `{ "mcq": { "roles": { "<toolName>": ["role"] } } }`
- if present, that overrides `mcq.roles` from the tool manifest for that tool name

---

## Core (`src/core/**`)

### User (`src/core/user/**`)

`User` wraps decoded JWT claims:

- `sub` (string, default `''`)
- `email` (optional)
- `roles` (string[])
- `claims` (raw decoded claims object)

Methods:

- `hasAny(roles: string[])`
- `requireAny(roles: string[])` (throws `ForbiddenError('missing roles')`)

### ForbiddenError (`src/core/errors/**`)

- `name === 'ForbiddenError'`
- default message is `'forbidden'`

### CoreServer (`src/core/server/**`)

`createCoreServer(mcpServer, ctxStore)` adapts the MCP SDK and enforces RBAC.

When registering a tool:

- calls `mcpServer.registerTool(tool.name, { description, inputSchema, outputSchema }, handler)`
- maps:
  - `inputSchema` = tool.inputs
  - `outputSchema` = tool.outputs
- wraps the handler to:
  - read `{ user, log }` from `AsyncLocalStorage`
  - if tool has roles, require a user and check roles (any-match)

---

## MCP HTTP Handler (`src/mcp/mcp/**`)

`new MCP({ tools, path, log })`:

- `tools`: array of loaded ToolDefinitions
- `path`: HTTP path (default `/mcp`)
- `log`: function (default noop)

`mcp.http({ getUser })` returns an async `(req, res)` handler that:

- returns JSON `404` for wrong path
- returns JSON `405` for non-POST
- reads JSON body (rejects unsupported media type / large / malformed)
- builds `ctx = { user: getUser(req), log }` and runs the request inside AsyncLocalStorage
- uses the official MCP SDK `StreamableHTTPServerTransport` to handle the request

---

## HTTP Shell (`src/http/**`)

`src/http/server/**` is a tiny middleware server:

- `.use(mw)` adds middleware
- `.listen(port, cb)` starts Node `http.createServer`
- default 404 when no middleware handles
- default 500 on error

Middlewares (`src/http/middlewares/**`):

- `authorise({ secret })`: verifies `Authorization: Bearer <token>` and sets `req.user`
- `mcqserver({ path, mcp, ready })`: routes matching requests to `mcp.http({ getUser })`
- `blocklist({ list })`: blocks revoked tokens
- `ratelimit({ max })`: in-memory rate limiter
- `stdoutlog({ log })`: writes access logs on `res.finish`

---

## MCQ Convenience Wrapper (`src/mcq/**`)

`new MCQ(toolsDir, { path, log })` loads tools from `toolsDir` and wires the HTTP stack.

API:

- `.use(mw)` to add custom middleware
- `.listen(port, { secret, rateLimitPerHour, jwtBlocklist, stderr, path }, cb)`

---

## CLI (`src/cli/**`)

- `mcq start --port <n> --path /mcp`
  - requires `JWT_SECRET`
  - uses env:
    - `TOOLS_DIR` (default `./tools`)
    - `RATE_LIMIT_PER_HOUR` (default `0`)
    - `JWT_BLOCKLIST` (default empty)
- `mcq mint --roles a,b --sub user --iss ... --aud ... --days 7`
  - requires `JWT_SECRET`
  - prints the token to stdout
- `mcq status`
  - prints a message (no managed daemon)
