# mcq

Batteries-included MCP over plain Node HTTP.

- Tools as plug-n-play ESM folders
- Middleware like Express (`.use`, `.listen`)
- JWT-based per-tool roles
- No frameworks; minimal deps

Node >= 22. ESM only.

## Install

Install from GitHub.

```bash
npm i github.com/nicholaswmin/mcq
```

## Server
  
  Create `server.js`.
  
  ```js
  import { MCQ } from 'mcq'
  
  new MCQ('./tools').listen(3000, {
    secret: process.env.JWT_SECRET,
    stderr: process.stderr.write // or own log(msg)
  })
  ```
  
  Run it.   

```bash
JWT_SECRET='bob-alice-123' npm start
```

## Plug tools

Scaffold a tool:

```bash
npx mcq tool mongo
```

Creates `tools/mongo/` with `package.json` and `index.js`.

Edit the metadata:

```json
// tools/mongo/package.json
{
  "type": "module",
  "mcq": {
    "name": "mongo.find",
    "description": "Find documents in a collection",
    "roles": ["db.read"]
  }
}
```

Edit the handler:

```js
// tools/mongo/index.js
import { z } from 'zod'

const inputs = z.object({
  collection: z.string(),
  query: z.record(z.unknown()).default({})
})

const outputs = z.object({
  docs: z.array(z.record(z.unknown()))
})

export const tool = {
  inputs,
  outputs,
  handler: async (args, ctx) => {
    ctx.log('mongo.find', { sub: ctx.user?.sub })
    const docs = await ctx.db
      .collection(args.collection)
      .find(args.query)
      .toArray()
    return { docs }
  }
}
```

Restart the server to pick up changes.

## Run

Set `JWT_SECRET`, mint a token, and start.

```bash
export JWT_SECRET='replace-me-with-a-long-random-string'
TOKEN="$(npx mcq mint --roles db.read --sub user-1)"
npx mcq start --port 3000 --path /mcp
```

## Users

Users come from JWT claims in `Authorization: Bearer <token>`.

```bash
TOKEN="$(npx mcq mint --sub user-1 --roles db.read,admin)"
```

Claims:

- `sub` (string)
- `roles` (string[])
- `email` (optional)

### Roles

If a tool declares roles, the caller must have **any** one of them.

## Call

JSON-RPC over `POST /mcp`.

```bash
curl -sS http://127.0.0.1:3000/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -H "authorization: Bearer $TOKEN" \
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"hello.world","arguments":{"name":"mcq"}}}'
```

## Run tests

```bash
npm test
```
