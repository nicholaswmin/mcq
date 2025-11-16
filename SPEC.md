# MCQ: Minimal MCP HTTP Server Wrapper

Model Context Quickly ("mcq") is a small, opinionated wrapper around the
Model Context Protocol (MCP) TypeScript SDK.

It provides:

- a runtime‑agnostic **core** for tools and RBAC,
- a Node‑only **HTTP shell** built on `http.createServer`,
- a simple **CLI** to start the server and mint JWTs.

This file defines the contract a senior engineer can implement without prior
knowledge of MCP or this codebase.

---

## 1. Goals

- Provide a **small, readable** MCP-based HTTP server that:
  - can be embedded into other Node apps,
  - can be run standalone via a CLI.
- Keep the **core** independent of any HTTP framework or runtime.
- Let tools be **pure definitions**:
  - no server imports,
  - no HTTP or JWT code,
  - just schema + handler + metadata.
- Implement **simple RBAC**:
  - roles embedded in JWTs,
  - roles declared in tool metadata,
  - enforced centrally in core.
- Keep dependencies minimal and familiar:
  - `@modelcontextprotocol/sdk` for MCP,
  - `zod` for schemas,
  - `jsonwebtoken` for JWT.

---

## 2. Non‑Goals

- No support for non‑HTTP transports (no stdio, no SSE, no WebSockets).
- No per-request database access for auth (JWT is the source of truth).
- No UI, web console, or docs site.
- No plugin system beyond `tools/<name>/index.ts` exports.
- No edge/runtime abstraction in v1 (Node only).

---

## 3. Runtime & Dependencies

### Runtime

- Node.js ≥ 20 (≥ 22 preferred).
- ESM only:
  - `package.json` MUST contain `"type": "module"`.

### Dependencies

Required runtime deps:

- `@modelcontextprotocol/sdk`
- `zod`
- `jsonwebtoken`

Dev deps (examples, not strict):

- `typescript`
- `@types/node`
- test runner of choice (or none, if out of scope here).

No HTTP frameworks (`express`, `hono`, etc.) are required or used by core.
They MAY be used in separate examples but not in the core implementation.

---

## 4. Top‑Level Layout

A minimal mcq repo SHOULD look like:

```txt
.
├── package.json
├── SPEC.md             # this file
├── AGENTS.md           # philosophy and practices
├── src/
│   ├── core/
│   │   ├── User.ts
│   │   ├── types.ts
│   │   ├── errors.ts
│   │   └── server.ts
│   ├── http/
│   │   ├── middleware.ts
│   │   ├── Server.ts
│   │   └── mcpMiddleware.ts
│   ├── jwt.ts
│   ├── MCP.ts
│   └── cli.ts
└── tools/
    └── example/
        └── index.ts
```

This is a reference layout; engineers may adjust as long as contracts stay
identical.

---

## 5. Core Types & Contracts (`src/core/**`)

### 5.1 `User`

`User` is a value object built from decoded JWT claims. It lives entirely in
the core layer and is injected into tool handlers via context.

```ts
// src/core/User.ts
export class User {
  readonly sub: string
  readonly email?: string
  readonly roles: string[]
  readonly claims: Record<string, unknown>

  constructor(claims: Record<string, unknown>)
  hasRole(role: string): boolean
  hasAny(roles: string[]): boolean
  requireAny(roles: string[]): void    // throws ForbiddenError on failure
}
```

Rules:

- `claims` is the raw decoded payload.
- `sub` must always be a string (empty string if absent).
- `roles` is normalized to `string[]` (empty if absent).
- `requireAny` throws `ForbiddenError` (see below) if the requirement fails.

### 5.2 Errors

Core defines at least one auth error:

```ts
// src/core/errors.ts
export class ForbiddenError extends Error {
  constructor(message?: string)
}
```

Implementation detail:

- `name` MUST be `"ForbiddenError"`.
- `message` defaults to `"forbidden"`.

Core and HTTP mapping logic recognize this type and turn it into the right
MCP/HTTP error envelopes.

### 5.3 Tool Types

```ts
// src/core/types.ts
import type { User } from './User.js'

export interface ToolContext {
  user?: User
  log: (...args: any[]) => void
}

export type ToolHandler<A = any, R = any> = (
  args: A,
  ctx: ToolContext
) => Promise<R>

export interface ToolDefinition<A = any, R = any> {
  name: string              // e.g. "db_ro.list_users"
  description: string
  roles?: string[]          // required user roles
  inputSchema: any          // zod schema
  outputSchema: any         // zod schema
  handler: ToolHandler<A, R>
}
```

Constraints:

- `name` MUST be globally unique.
- `roles`:
  - if omitted or empty, tool is not role‑restricted by core.
  - if present, the user MUST have at least one of these roles to call it.

### 5.4 CoreServer

`CoreServer` is the interface the registry uses to register tools. It wraps
`McpServer` from the MCP TS SDK but does not expose it.

```ts
// src/core/server.ts
import type { ToolDefinition } from './types.js'

export interface CoreServer {
  registerTool(def: ToolDefinition): void
}

export function createCoreServer(
  mcpServer: unknown,          // McpServer from SDK
  ctxStore: AsyncLocalStorage<import('./types.js').ToolContext>
): CoreServer
```

Behavior of `registerTool`:

- Calls underlying MCP SDK (`mcpServer.registerTool(...)`) with:
  - `name` = `def.name`
  - `description` = `def.description`
  - `inputSchema` = `def.inputSchema`
  - `outputSchema` = `def.outputSchema`
- Wraps the handler to:
  1. Retrieve `ToolContext` from `ctxStore`.
  2. Enforce `def.roles`:
     - If `def.roles` is set and `ctx.user.hasAny(def.roles)` is false:
       - Throw `ForbiddenError`.
  3. Call `def.handler(args, ctx)`.
  4. Let errors bubble up; upper layers map them to MCP/HTTP responses.

Core MUST NOT:

- Know anything about JWT secrets.
- Parse HTTP objects.
- Talk to databases.

---

## 6. Tool Modules (`tools/**`)

Each tool directory exports exactly one `ToolDefinition` named `tool` from
`index.ts`.

Example:

```ts
// tools/example/index.ts
import { z } from 'zod'
import type { ToolDefinition } from '../../src/core/types.js'

const inputSchema = z.object({
  message: z.string()
})

const outputSchema = z.object({
  echo: z.string()
})

export const tool: ToolDefinition = {
  name: 'example.echo',
  description: 'Echo a message back to the caller',
  roles: [],      // optional; empty means no role restriction
  inputSchema,
  outputSchema,
  async handler(args, ctx) {
    ctx.log('example.echo', { sub: ctx.user?.sub })
    return { echo: args.message }
  }
}
```

Rules:

- Tools MUST NOT import HTTP modules, JWT modules, or MCP SDK directly.
- Tools MUST NOT mutate global state.
- Tools MAY throw domain errors; core/HTTP layers decide how to render them.

---

## 7. MCP Wrapper (`src/MCP.ts`)

`MCP` orchestrates:

- MCP TS SDK (`McpServer`, `StreamableHTTPServerTransport`).
- Core server (via `createCoreServer`).
- Tool discovery.
- Injection of contextual `user`/`log` via `AsyncLocalStorage`.

### 7.1 Public API

```ts
// src/MCP.ts
import type { IncomingMessage, ServerResponse } from 'node:http'
import { AsyncLocalStorage } from 'node:async_hooks'
import { User } from './core/User.js'
import { createCoreServer } from './core/server.js'
import type { ToolContext } from './core/types.js'

interface MCPOptions {
  toolsDir: string               // e.g. path to ./tools
  path?: string                  // HTTP path, default "/mcp"
  log?: (...args: any[]) => void // default console.log
}

export default class MCP {
  constructor(opts: MCPOptions)

  // Node-style HTTP handler
  http(
    opts?: { getUser?: (req: IncomingMessage) => User | undefined }
  ): (req: IncomingMessage, res: ServerResponse) => Promise<void>
}
```

### 7.2 Behavior

Constructor:

- Creates an internal `McpServer` instance (from SDK).
- Creates an `AsyncLocalStorage<ToolContext>`.
- Calls `createCoreServer(mcpServer, ctxStore)` to get a `CoreServer`.
- Loads tools from `opts.toolsDir`:
  - For each `tools/*/index.ts`, import `{ tool }` and call `coreServer.registerTool(tool)`.

`http({ getUser })`:

- Returns an async `(req, res)` function.
- Rejects any request whose URL/method does not match:
  - `path` (default `/mcp`)
  - method `POST`
  - by setting `404` and ending the response.
- For matching requests:
  - Builds a `ToolContext` with:
    - `user` from `getUser(req)` (if provided).
    - `log` from `opts.log` or `console.log`.
  - Uses `ctxStore.run(ctx, async () => { ... })` to:
    - Create a new `StreamableHTTPServerTransport` from SDK.
    - Wire response `close` event to `transport.close()`.
    - Call `mcpServer.connect(transport)`.
    - Call `transport.handleRequest(req, res, body)` where `body` is parsed JSON.
  - Errors thrown in this stack are mapped at the HTTP boundary:
    - `ForbiddenError` → auth/forbidden envelope.
    - Other errors → internal error envelope.

Exact MCP error envelope shape can follow either:

- JSON-RPC style, or
- A minimal custom `{ error: { code, message } }`;

choice is left to the implementer as long as it is **consistent**.

---

## 8. HTTP Server Shell (`src/http/**`)

`src/http/Server.ts` provides a tiny Node HTTP server with Express-like
`.use` chaining.

### 8.1 Middleware Type

```ts
// src/http/middleware.ts
import type { IncomingMessage, ServerResponse } from 'node:http'

export type Middleware = (
  req: IncomingMessage & { user?: any },
  res: ServerResponse,
  next: (err?: unknown) => void
) => void | Promise<void>
```

### 8.2 Server Class

```ts
// src/http/Server.ts
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { Middleware } from './middleware.js'

export class Server {
  use(fn: Middleware): this
  listen(port: number, cb?: () => void): import('node:http').Server

  // internal request handler is composed from registered middlewares
}
```

Behavior:

- `use` appends middleware to an internal array, returns `this`.
- `listen` creates a Node HTTP server with a composed handler that:
  - Calls each middleware in order with a `next` function.
  - If `next(err)` is called or a middleware throws:
    - On the last middleware, if `res` not sent yet, respond `500`.

This design intentionally mirrors Express’s chaining to reduce cognitive load.

---

## 9. JWT (`src/jwt.ts`)

JWT handling is confined to the HTTP layer.

```ts
// src/jwt.ts
import jwt from 'jsonwebtoken'

export function verifyJwt(
  token: string,
  secret: string
): Promise<Record<string, unknown>>
```

Behavior:

- Uses `jsonwebtoken.verify` with algorithm `HS256` only.
- Rejects invalid or expired tokens.
- Returns decoded payload as `Record<string, unknown>`.

A Node HTTP middleware (not specified in detail here) is responsible for:

- Extracting `Authorization` header.
- Calling `verifyJwt`.
- Constructing a `User` from decoded claims.
- Attaching it to `req.user`.

MCP’s `http({ getUser })` receives a function that pulls this `User` off the
request and injects it into `ToolContext`.

---

## 10. CLI (`src/cli.ts`)

The CLI is a thin wrapper around the HTTP server and JWT utilities.

Commands (high level, exact options up to implementation):

- `mcq start`
  - Starts HTTP server with the configured port/path and tools.
- `mcq mint`
  - Prompts for `sub`, `email`, and `roles`.
  - Prints a signed JWT using `JWT_SECRET`.
- `mcq status`
  - Optionally reports if the server is running (PID/port) and when it started.

The CLI MUST NOT bypass the same MCP/core contracts; it only orchestrates them.

---

## 11. Why This Design & What’s Next

### Why

- **Layered**:
  - Tools are pure, testable functions that know nothing about transport or JWT.
  - Core knows MCP and RBAC but not HTTP or secrets.
  - HTTP knows about Node and JWT but not tools’ internals.

- **Minimal**:
  - No frameworks.
  - Only three essential deps: MCP SDK, zod, jsonwebtoken.

- **Conventional**:
  - Node handler `(req, res)` and Express-like middleware `.use`.
  - JWT with `Authorization: Bearer …`.
  - Roles as strings on `user.roles` and `tool.roles`.

- **Extensible**:
  - Edge support can be added by implementing `MCP.fetch()` using the same
    core and tool contracts.
  - More complex auth (scopes, per‑tool policies) can layer onto `User` and
    `ToolDefinition` without touching tools or HTTP.

### What’s Next

For implementation:

1. Implement `User`, `ForbiddenError`, `ToolDefinition`, `ToolContext`.
2. Implement `createCoreServer` that wraps MCP SDK and enforces `tool.roles`.
3. Implement `MCP` class:
   - tool loading,
   - wiring to `StreamableHTTPServerTransport`,
   - `http({ getUser })` handler.
4. Implement `Server` and minimal middlewares (JWT injection, MCP handler,
   404/500).
5. Add a tiny `mcq` CLI that calls into `MCP` and JWT helpers.

Once those are in place, adding or modifying tools is just creating new
`tools/<name>/index.ts` files that export `ToolDefinition` objects, and the
rest of the system remains untouched.