export const stdoutlog = ({ log = msg => process.stdout.write(msg) } = {}) =>
  (req, res, next) => {
    const start = Date.now()

    res.on('finish', () => {
      const ms = Date.now() - start
      log(`${req.method} ${req.url} ${res.statusCode} ${ms}ms\n`)
    })

    next()
  }
