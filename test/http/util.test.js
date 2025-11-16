import { test } from 'node:test'
import { json, readJson } from '../../src/http/util/index.js'

const mockRes = () => {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    ended: false,
    setHeader: (k, v) => { res.headers[k] = v },
    end: data => { res.body = data; res.ended = true }
  }
  return res
}

const mockReq = (chunks, headers = {}) => {
  let idx = 0
  return {
    headers,
    [Symbol.asyncIterator]: () => ({
      next: async () =>
        idx < chunks.length
          ? { value: Buffer.from(chunks[idx++]), done: false }
          : { done: true }
    })
  }
}

test('util.json.write()', async t => {
  await t.test('sets status code', () => {
    const res = mockRes()
    json(res, 201, { ok: true })
    t.assert.strictEqual(res.statusCode, 201)
  })

  await t.test('sets content-type header', () => {
    const res = mockRes()
    json(res, 200, { ok: true })
    t.assert.strictEqual(res.headers['content-type'], 'application/json')
  })

  await t.test('stringifies and ends', () => {
    const res = mockRes()
    json(res, 200, { foo: 'bar' })
    t.assert.strictEqual(res.body, '{"foo":"bar"}')
    t.assert.strictEqual(res.ended, true)
  })
})

test('util.json.read()', async t => {
  await t.test('returns parsed JSON body', async () => {
    const req = mockReq(['{"name":"test"}'], {
      'content-type': 'application/json'
    })
    const res = mockRes()
    const result = await readJson(req, res)
    t.assert.deepStrictEqual(result, { name: 'test' })
  })

  await t.test('handles chunked body', async () => {
    const req = mockReq(['{"na', 'me":"test"}'], {
      'content-type': 'application/json'
    })
    const res = mockRes()
    const result = await readJson(req, res)
    t.assert.deepStrictEqual(result, { name: 'test' })
  })

  await t.test('returns undefined and sends 415 for non-json', async () => {
    const req = mockReq(['hello'], { 'content-type': 'text/plain' })
    const res = mockRes()
    const result = await readJson(req, res)
    t.assert.strictEqual(result, undefined)
    t.assert.strictEqual(res.statusCode, 415)
  })

  await t.test('returns undefined and sends 413 over limit', async () => {
    const req = mockReq(['x'.repeat(100)], {
      'content-type': 'application/json'
    })
    const res = mockRes()
    const result = await readJson(req, res, 50)
    t.assert.strictEqual(result, undefined)
    t.assert.strictEqual(res.statusCode, 413)
  })

  await t.test('returns undefined and sends 400 for malformed', async () => {
    const req = mockReq(['{invalid}'], {
      'content-type': 'application/json'
    })
    const res = mockRes()
    const result = await readJson(req, res)
    t.assert.strictEqual(result, undefined)
    t.assert.strictEqual(res.statusCode, 400)
  })

  await t.test('accepts charset in content-type', async () => {
    const req = mockReq(['{"ok":true}'], {
      'content-type': 'application/json; charset=utf-8'
    })
    const res = mockRes()
    const result = await readJson(req, res)
    t.assert.deepStrictEqual(result, { ok: true })
  })
})
