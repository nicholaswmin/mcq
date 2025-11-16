# MCQ

Minimal MCP HTTP server wrapper.

Node 22+.

MCP over plain Node HTTP:

- endpoint: `POST /mcp` (configurable)
- content-type: `application/json`
- auth: `Authorization: Bearer <jwt>` (HS256)

## Install

```bash
npm i
```

## Quick Start

Set `JWT_SECRET`, mint a token, and start the server:

```bash
export JWT_SECRET='replace-me-with-a-long-random-string'

TOKEN="$(npx mcq mint --roles db.read --sub user-1)"
npx mcq start --port 7357 --path /mcp
```

Initialize (JSON-RPC over HTTP):

```bash
curl -sS http://127.0.0.1:7357/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -H "authorization: Bearer $TOKEN" \
  --data '{
    "jsonrpc":"2.0",
    "id":1,
    "method":"initialize",
    "params":{
      "protocolVersion":"2024-11-05",
      "clientInfo":{"name":"curl","version":"0"},
      "capabilities":{}
    }
  }'
```

List tools:

```bash
curl -sS http://127.0.0.1:7357/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -H "authorization: Bearer $TOKEN" \
  --data '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}'
```

Call a tool:

```bash
curl -sS http://127.0.0.1:7357/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -H "authorization: Bearer $TOKEN" \
  --data '{
    "jsonrpc":"2.0",
    "id":3,
    "method":"tools/call",
    "params":{
      "name":"example.echo",
      "arguments":{"message":"hello"}
    }
  }'
```

## Configuration

Environment variables:

- `JWT_SECRET` (required): shared HS256 HMAC secret
- `TOOLS_DIR` (default `./tools`): tool directory
- `RATE_LIMIT_PER_HOUR` (default `0`): set `> 0` to enable rate limiting
- `JWT_BLOCKLIST` (default empty): comma-separated token strings/prefixes

CLI:

- `mcq start --port 7357 --path /mcp`
- `mcq mint --roles a,b --sub user-1 --iss https://mcq.local --aud mcq --days 7`
- `mcq status`

## Add Tools

Tools are loaded from `TOOLS_DIR` (default `./tools`).

Each tool is a folder with `index.js` exporting `tool`:

```text
tools/
  example/
    index.js
```

Tool definition fields:

- `name` (string)
- `description` (string)
- `roles?` (string[]) required roles to call (optional)
- `inputSchema` (zod)
- `outputSchema` (zod)
- `handler(args, ctx)` (async)

Handler context (`ctx`) fields:

- `user` (decoded claims wrapped in `User`, or `undefined`)
- `log` (function)

Example:

```js
import { z } from 'zod'

export const tool = {
  name: 'example.echo',
  description: 'Echo a message',
  roles: ['db.read'],
  inputSchema: z.object({ message: z.string() }),
  outputSchema: z.object({ echo: z.string(), timestamp: z.number() }),
  handler: async (args, ctx) => {
    ctx.log('example.echo', { sub: ctx.user?.sub })
    return { echo: args.message, timestamp: Date.now() }
  }
}
```

Notes:

- Tools should not import HTTP or JWT code.
- Restart the server to pick up new tools or code changes.

## File Layout

Top-level (excluding `node_modules/`):

```text
.
  .github/
  src/
  test/
  tools/
  package.json
```

Source layout (without `index.js` noise):

```text
src/
  cli/
  core/
    errors/
    server/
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
    loader/
    mcp/
test/
tools/
```

## Development

```bash
npm test
```
