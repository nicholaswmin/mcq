import { json } from '../../util/index.js'

export const ratelimit = ({ max = 0, windowMs = 3600_000 } = {}) => {
  if (!max || max <= 0) return (req, res, next) => next()

  const buckets = new Map()
  let seen = 0

  const keyOf = req => {
    const auth = req.headers?.authorization || ''
    return auth ? String(auth).toLowerCase() : (req.socket?.remoteAddress || 'ip')
  }

  return (req, res, next) => {
    const now = Date.now()

    if (++seen >= 1000) {
      seen = 0
      for (const [key, bucket] of buckets) {
        if (now - bucket.start >= windowMs) buckets.delete(key)
      }
    }

    const key = keyOf(req)
    const bucket = buckets.get(key) || { start: now, count: 0 }

    if (now - bucket.start >= windowMs) {
      bucket.start = now
      bucket.count = 0
    }

    if (++bucket.count > max)
      return json(res, 429, { error: 'rate_limited' })

    buckets.set(key, bucket)
    next()
  }
}
