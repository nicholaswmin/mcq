import { test } from 'node:test'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { loadTools } from '../../src/tooling/loader/index.js'

const BASE = join(process.cwd(), 'test/mcp/fixtures')

test('tool loader', async t => {
  t.afterEach(async () => {
    await rm(BASE, { recursive: true, force: true })
  })

  await t.test('loads tools from directory', async () => {
    const dir = join(BASE, 'case1')
    await mkdir(join(dir, 'valid'), { recursive: true })
    await writeFile(
      join(dir, 'valid/index.js'),
      `import { z } from 'zod'
export const tool = {
  inputs: z.object({}),
  outputs: z.object({}),
  handler: async () => ({})
}`
    )
    await writeFile(
      join(dir, 'valid/package.json'),
      JSON.stringify({
        type: 'module',
        mcq: { name: 'test.tool', description: 'A test tool' }
      })
    )

    const tools = await loadTools(dir)
    t.assert.strictEqual(tools.length, 1)
    t.assert.strictEqual(tools[0].name, 'test.tool')
  })

  await t.test('throws on missing tool export', async () => {
    const dir = join(BASE, 'case2')
    await mkdir(join(dir, 'bad'), { recursive: true })
    await writeFile(
      join(dir, 'bad/index.js'),
      `export const notTool = {}`
    )
    await writeFile(
      join(dir, 'bad/package.json'),
      JSON.stringify({
        type: 'module',
        mcq: { name: 'test.bad', description: 'Bad tool' }
      })
    )

    await t.assert.rejects(
      () => loadTools(dir),
      /missing.*export/i
    )
  })

  await t.test('throws on invalid tool definition', async () => {
    const dir = join(BASE, 'case3')
    await mkdir(join(dir, 'bad'), { recursive: true })
    await writeFile(
      join(dir, 'bad/index.js'),
      `export const tool = { handler: async () => ({}) }`
    )
    await writeFile(
      join(dir, 'bad/package.json'),
      JSON.stringify({
        type: 'module',
        mcq: { name: 'test.bad', description: 'Bad tool' }
      })
    )

    await t.assert.rejects(
      () => loadTools(dir),
      /invalid.*definition|inputs|zod/i
    )
  })

  await t.test('returns array of ToolDefinitions', async () => {
    const dir = join(BASE, 'case4')
    await mkdir(join(dir, 'tool-a'), { recursive: true })
    await mkdir(join(dir, 'tool-b'), { recursive: true })
    await mkdir(join(dir, 'tool-c'), { recursive: true })

    await writeFile(
      join(dir, 'tool-a/index.js'),
      `import { z } from 'zod'
export const tool = {
  inputs: z.object({}),
  outputs: z.object({}),
  handler: async () => ({})
}`
    )
    await writeFile(
      join(dir, 'tool-a/package.json'),
      JSON.stringify({
        type: 'module',
        mcq: { name: 'a', description: 'Tool A' }
      })
    )
    await writeFile(
      join(dir, 'tool-b/index.js'),
      `import { z } from 'zod'
export const tool = {
  inputs: z.object({}),
  outputs: z.object({}),
  handler: async () => ({})
}`
    )
    await writeFile(
      join(dir, 'tool-b/package.json'),
      JSON.stringify({
        type: 'module',
        mcq: { name: 'b', description: 'Tool B' }
      })
    )
    await writeFile(
      join(dir, 'tool-c/index.js'),
      `import { z } from 'zod'
export const tool = {
  inputs: z.object({}),
  outputs: z.object({}),
  handler: async () => ({})
}`
    )
    await writeFile(
      join(dir, 'tool-c/package.json'),
      JSON.stringify({
        type: 'module',
        mcq: { name: 'c', description: 'Tool C' }
      })
    )

    const tools = await loadTools(dir)
    t.assert.strictEqual(tools.length, 3)
    t.assert.ok(tools.every(t => t.name && t.handler))
  })

  await t.test('returns empty array for empty directory', async () => {
    const dir = join(BASE, 'case5')
    await mkdir(dir, { recursive: true })

    const tools = await loadTools(dir)
    t.assert.deepStrictEqual(tools, [])
  })

  await t.test('returns empty array for missing directory', async () => {
    const dir = join(BASE, 'case6-missing')
    const tools = await loadTools(dir)
    t.assert.deepStrictEqual(tools, [])
  })

  await t.test('reads roles from tool package.json', async () => {
    const dir = join(BASE, 'case7')
    await mkdir(join(dir, 't'), { recursive: true })
    await writeFile(
      join(dir, 't/index.js'),
      `import { z } from 'zod'
export const tool = {
  inputs: z.object({}),
  outputs: z.object({}),
  handler: async () => ({})
}`
    )
    await writeFile(
      join(dir, 't/package.json'),
      JSON.stringify({
        type: 'module',
        mcq: { name: 'test.tool', description: 'A test tool', roles: ['pkg.role'] }
      })
    )

    const tools = await loadTools(dir)
    t.assert.deepStrictEqual(tools[0].roles, ['pkg.role'])
  })

  await t.test('root package.json mcq.roles overrides tool roles', async () => {
    const root = join(BASE, 'case8-root')
    const dir = join(root, 'tools')
    await mkdir(join(dir, 't'), { recursive: true })
    await writeFile(
      join(dir, 't/index.js'),
      `import { z } from 'zod'
export const tool = {
  inputs: z.object({}),
  outputs: z.object({}),
  handler: async () => ({})
}`
    )
    await writeFile(
      join(dir, 't/package.json'),
      JSON.stringify({
        type: 'module',
        mcq: { name: 'test.tool', description: 'A test tool', roles: ['pkg.role'] }
      })
    )
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({ mcq: { roles: { 'test.tool': ['root.role'] } } })
    )

    const tools = await loadTools(dir)
    t.assert.deepStrictEqual(tools[0].roles, ['root.role'])
  })

  await t.test('throws when inline metadata is present', async () => {
    const dir = join(BASE, 'case9')
    await mkdir(join(dir, 't'), { recursive: true })
    await writeFile(
      join(dir, 't/index.js'),
      `import { z } from 'zod'
export const tool = {
  name: 'nope',
  description: 'nope',
  roles: ['nope'],
  inputs: z.object({}),
  outputs: z.object({}),
  handler: async () => ({})
}`
    )
    await writeFile(
      join(dir, 't/package.json'),
      JSON.stringify({
        type: 'module',
        mcq: { name: 'test.tool', description: 'A test tool' }
      })
    )

    await t.assert.rejects(
      () => loadTools(dir),
      /metadata must be in package\.json/i
    )
  })
})
