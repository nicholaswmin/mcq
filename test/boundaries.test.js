import { test } from 'node:test'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const searchDir = async (dir, pattern) => {
  const entries = await readdir(dir, { withFileTypes: true })
  const matches = []

  for (const entry of entries) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      matches.push(...await searchDir(full, pattern))
    } else if (entry.name.endsWith('.js')) {
      const content = await readFile(full, 'utf8')
      if (pattern.test(content)) {
        matches.push({ file: full, content })
      }
    }
  }

  return matches
}

const srcRoot = new URL('../src', import.meta.url).pathname
const toolsRoot = new URL('../tools', import.meta.url).pathname

test('boundaries', async t => {
  await t.test('tools do not import http', async () => {
    const matches = await searchDir(toolsRoot, /from.*['"](\.\.\/)*src\/http/)
    t.assert.strictEqual(matches.length, 0, `tools import http: ${
      matches.map(m => m.file).join(', ')
    }`)
  })

  await t.test('tools do not import jwt', async () => {
    const matches = await searchDir(toolsRoot, /from.*jsonwebtoken/)
    t.assert.strictEqual(matches.length, 0, `tools import jwt: ${
      matches.map(m => m.file).join(', ')
    }`)
  })

  await t.test('core does not import http', async () => {
    const coreDir = join(srcRoot, 'core')
    const matches = await searchDir(coreDir, /from.*['"](\.\.\/)*http/)
    t.assert.strictEqual(matches.length, 0, `core imports http: ${
      matches.map(m => m.file).join(', ')
    }`)
  })

  await t.test('core does not import jsonwebtoken', async () => {
    const coreDir = join(srcRoot, 'core')
    const matches = await searchDir(coreDir, /from.*jsonwebtoken/)
    t.assert.strictEqual(matches.length, 0, `core imports jwt: ${
      matches.map(m => m.file).join(', ')
    }`)
  })
})
