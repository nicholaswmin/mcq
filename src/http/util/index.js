export const json = (res, code, obj) => {
  res.statusCode = code
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(obj))
}

export const readJson = async (req, res, limit = 1_048_576) => {
  const ctype = String(req.headers['content-type'] || '')

  if (!ctype.toLowerCase().includes('application/json')) {
    json(res, 415, { error: 'unsupported_media_type' })
    return undefined
  }

  let size = 0
  const chunks = []

  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) {
      json(res, 413, { error: 'payload_too_large' })
      return undefined
    }
    chunks.push(chunk)
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    json(res, 400, { error: 'bad_json' })
    return undefined
  }
}
