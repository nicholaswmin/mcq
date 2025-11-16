import { createServer } from 'node:http'

export default () => {
  const stack = []

  const use = fn => (stack.push(fn), api)

  const listen = (port, cb) => {
    const srv = createServer((req, res) => {
      let i = 0

      const next = err => {
        if (err) {
          if (!res.headersSent) {
            res.statusCode = 500
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify({ error: 'internal' }))
          }
          return
        }

        const fn = stack[i++]

        if (!fn) {
          if (!res.headersSent) {
            res.statusCode = 404
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify({ error: 'not_found' }))
          }
          return
        }

        Promise.resolve()
          .then(() => fn(req, res, next))
          .catch(next)
      }

      next()
    })

    srv.requestTimeout = 30_000
    srv.headersTimeout = 60_000
    srv.keepAliveTimeout = 5_000

    return srv.listen(port, cb)
  }

  const api = { use, listen }
  return api
}
