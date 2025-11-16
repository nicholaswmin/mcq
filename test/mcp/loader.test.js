import { test } from 'node:test'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { loadTools } from '../../src/mcp/loader/index.js'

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
  name: 'test.tool',
  description: 'A test tool',
  inputSchema: z.object({}),
  outputSchema: z.object({}),
  handler: async () => ({})
}`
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
      `export const tool = { description: 'no name' }`
    )

    await t.assert.rejects(
      () => loadTools(dir),
      /invalid.*definition|name/i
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
  name: 'a',
  description: 'Tool A',
  inputSchema: z.object({}),
  outputSchema: z.object({}),
  handler: async () => ({})
}`
    )
    await writeFile(
      join(dir, 'tool-b/index.js'),
      `import { z } from 'zod'
export const tool = {
  name: 'b',
  description: 'Tool B',
  inputSchema: z.object({}),
  outputSchema: z.object({}),
  handler: async () => ({})
}`
    )
    await writeFile(
      join(dir, 'tool-c/index.js'),
      `import { z } from 'zod'
export const tool = {
  name: 'c',
  description: 'Tool C',
  inputSchema: z.object({}),
  outputSchema: z.object({}),
  handler: async () => ({})
}`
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
})
