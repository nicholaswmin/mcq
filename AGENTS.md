# MCQ Agents Guide

Model Context Quickly (MCQ) is a **minimal MCP server wrapper**:
- Small, honest core around the official MCP TypeScript SDK
- Tools are pure logic, unaware of HTTP, servers, or JWTs
- HTTP and auth are thin, replaceable skins around the core

This doc is for engineers joining the project.  
It explains how we think and what we expect you to preserve.

---

## 1. Design Principles

### 1.1 Layered Architecture

We separate concerns into three layers:

1. **Tools (domain layer)**
   - Define schemas and handlers
   - Know nothing about HTTP, MCP transports, or JWT details
   - Only see `ToolContext` (`user`, `log`, etc.)

2. **Core (MCP + policies)**
   - Wraps `McpServer` from `@modelcontextprotocol/sdk`
   - Registers tools from definitions
   - Enforces RBAC (`tool.roles` vs `user.roles`)
   - Maps domain errors to MCP/HTTP error structures
   - Owns the `User` abstraction over JWT claims

3. **HTTP integration**
   - Uses Node’s `http.createServer` (no heavy frameworks)
   - Handles `Authorization` header and JWT verification
   - Wires the underlying MCP HTTP transport
   - Is intentionally thin and replaceable (Node/Express/Edge adapters)

> Rule: Tools never see HTTP. Core never sees raw tokens.  
> HTTP never sees `ToolDefinition` internals.

---

### 1.2 Keep Tools “Dumb and Pretty”

Tools should feel like business code, not plumbing:

- They export **data + a function**, nothing else:
  - `name`
  - `description`
  - `roles` (who may call this tool)
  - `inputSchema` (zod)
  - `outputSchema` (zod)
  - `handler(args, ctx)`

- They **don’t**:
  - Instantiate or configure servers
  - Parse requests/responses
  - Parse or verify JWTs
  - Choose which error maps to which HTTP status or MCP error code

If you find yourself writing HTTP code or JWT plumbing in `tools/**`,
you’re breaking the core philosophy.

---

### 1.3 Thin, Truthful Core

The core exists to:

- Adapt our tool definitions to the **real** MCP SDK (no fake APIs)
- Provide a consistent `ToolContext` to tools
- Enforce cross-cutting behavior:
  - RBAC
  - Logging
  - Error mapping

We do **not**:

- Invent imaginary `@modelcontextprotocol/sdk` APIs
- Hide incompatible abstractions behind magic
- Stuff framework opinions into the core layer

Use the official MCP SDK docs as the source of truth for how transports
and servers actually behave. The core is just a narrow adapter.

---

### 1.4 Minimal, Conventional HTTP

We favor:

- Node’s built-in `http` server
- A tiny `Server` class with:
  - `.use(middleware)`
  - `.listen(port)`

Middleware signature:

- `(req, res, next) => void | Promise<void>`

This matches the mental model of Express/Connect but doesn’t depend on
them. The idea is:

- **JWT middleware**: verifies token, attaches `req.user`
- **MCP middleware**: delegates `/mcp` requests to our MCP HTTP handler
- **Fallback middleware**: 404 or other responses

This keeps HTTP integration conventional but small and dependency-light.

---

## 2. Auth & RBAC

### 2.1 Authentication

We use **JWTs with a shared secret**:

- `JWT_SECRET` in environment
- `Authorization: Bearer <token>` header
- A small, well-tested JWT library to verify tokens

Guidelines:

- Don’t DIY JWT verification; use a library.
- Validate at least:
  - Signature (with `JWT_SECRET`)
  - `exp` (expiry)
  - Optionally `iss` / `aud` if needed

Authentication is performed **only** in the HTTP layer.

---

### 2.2 The `User` Abstraction

Decoded JWT claims are wrapped in a `User` object:

- Fields:
  - `sub`: subject (string)
  - `email?: string`
  - `roles: string[]`
  - `claims: Record<string, unknown>` (raw claims if needed)
- Helpers:
  - `hasAny(roles: string[]): boolean`
  - `requireAny(roles: string[]): void` (throws a canonical error)

`User` lives in the **core**. Tools see it via `ToolContext.user`.

---

### 2.3 RBAC via Tool Metadata

Tools declare their access requirements:

- In `ToolDefinition`:

  ```ts
  roles?: string[]   // roles required to call this tool
  ```

- Example:

  ```ts
  {
    name: 'billing.adjust_invoice',
    description: 'Adjust an invoice amount',
    roles: ['billing', 'admin'],
    inputSchema,
    outputSchema,
    handler
  }
  ```

Core enforces:

- If `tool.roles` is present:
  - Look at `ctx.user.roles`
  - If `user` is missing or lacks these roles, fail with a RBAC error

Tools **don’t need** to repeat that check unless they have finer-grained
logic (e.g. tenant-level checks). When they do, they use `User` helpers
instead of manually throwing HTTP-aware errors.

---

## 3. Tool Layer Guidelines

### 3.1 Tool Module Contract

Each tool module exports a single definition:

- `tools/<name>/index.ts`:

  ```ts
  import { z } from 'zod'
  import type { ToolDefinition } from '../../src/core/types.ts'

  const inputSchema = z.object({ ... })
  const outputSchema = z.object({ ... })

  export const tool: ToolDefinition = {
    name: 'namespace.operation',
    description: 'What this tool does',
    roles: ['optional', 'roles'],
    inputSchema,
    outputSchema,
    async handler(args, ctx) {
      ctx.log('namespace.operation', { sub: ctx.user?.sub })
      // pure domain logic
      return ...
    }
  }
  ```

Constraints:

- Only import from:
  - Your own tool directory (`./schema`, `./logic`, etc.)
  - The core types (`ToolDefinition`, `ToolContext`)
  - Generic libs (e.g. `zod`)
- Do **not**:
  - Read environment variables
  - Start HTTP servers
  - Talk to MCP transports directly

---

### 3.2 Logging

Tools log via `ctx.log()`:

- Log messages are:
  - Short, grep-friendly
  - Structured arguments (objects) for context

Pattern:

```ts
ctx.log('billing.adjust_invoice', {
  sub: ctx.user?.sub,
  invoiceId: args.invoiceId
})
```

Don’t log secrets or raw JWTs.

---

## 4. Core Layer Guidelines

### 4.1 `ToolDefinition` → MCP SDK

Core is responsible for turning each `ToolDefinition` into a registered
MCP tool:

- Call `mcpServer.registerTool` with:
  - `name`
  - `description`
  - `inputSchema`
  - `outputSchema`
- Wrap the handler so it:
  - Receives `ToolContext` (with `user` and `log`)
  - Applies RBAC before running the tool
  - Maps known errors to MCP/HTTP responses

The core must use the **real** MCP SDK API. Do not invent function names
or method signatures.

---

### 4.2 Error Mapping

We standardize a small set of domain errors in core, for example:

- `ForbiddenError` → auth/authorization failures
- `ValidationError` (from zod) → input problems
- Generic `Error` → internal server errors

Core maps these to the server’s error model; tools **never** build HTTP
responses or MCP error envelopes directly.

---

## 5. HTTP Layer Guidelines

### 5.1 Plain Node First

Our default runtime is Node’s built-in HTTP server:

- Use `http.createServer`
- Provide a small `Server` class with:
  - `.use(middleware)`
  - `.listen(port)`

The HTTP layer:

- Parses `Authorization` header
- Verifies JWT (if present)
- Attaches `req.user = new User(claims)`
- Routes `/mcp` to the MCP HTTP handler
- Handles 404s and basic errors

No Express/Hono/etc. in the base implementation. Adapters are allowed
later, but the core stays framework-free.

---

### 5.2 Edge / Other Runtimes

We assume future need for:

- Fetch-style handlers (Edge runtimes, etc.)

Principle:

- The **core** and **tools** must not change when you add an Edge
  adapter.
- Only the thin HTTP entrypoint (Node vs fetch) should change.

---

## 6. CLI & Operational Philosophy

We envision a simple `mcq` CLI:

- `mcq start`  
  Starts the MCP HTTP server with the configured tools.

- `mcq mint`  
  Interactively mints JWTs:
  - Choose roles
  - Outputs a token signed with `JWT_SECRET`

- `mcq status`  
  Shows:
  - Listening port
  - Start time
  - Basic health info (optional)

The CLI is a convenience layer on top of the core. It must use the same
core interfaces as any other entrypoint.

---

## 7. Behavior & Engineering Expectations

- **Stay honest with APIs**  
  Don’t fake SDK functions or transports for the sake of elegance.

- **Push complexity down, not sideways**  
  - HTTP quirks stay in HTTP layer.
  - Auth logic stays in core + `User`.
  - Domain logic stays in tools.

- **Prefer explicit metadata to scattered checks**  
  - Tool RBAC via `roles` in definitions
  - Core enforces once, centrally

- **Minimize dependencies**  
  - MCP SDK, `zod`, JWT library, `pg` (for DB tools if/when needed)
  - Avoid bringing in heavy frameworks unless absolutely necessary

- **Code should read like a story**  
  - Tools: “What the tool does and who can call it”
  - Core: “How the tool is exposed to MCP”
  - HTTP: “How requests arrive and get authenticated”

---

## 8. What’s Next

As of this philosophy:

- We are confident in:
  - Layer separation (tools/core/http)
  - JWT-based auth with a `User` abstraction
  - RBAC via `roles` on tools, enforced in core
  - Tool contract (`ToolDefinition`, `ToolContext`)
  - Node-first HTTP implementation with a mini `Server.use().listen()`

- Future work:
  - Flesh out the exact TypeScript types in `src/core/types.ts`
  - Implement `MCP` wrapper class and Node HTTP entry
  - Add a basic `mcq` CLI for `start`, `mint`, `status`
  - Optionally, later:
    - Edge/fetch adapter
    - Tool discovery via filesystem and glob patterns

When in doubt:

- Keep tools dumb.
- Keep core honest.
- Keep HTTP thin.
- Align naming and behavior with existing standards unless there’s a
  strong reason not to.