import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'

export const loadTools = async dir => {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch (err) {
    if (err?.code === 'ENOENT') return []
    throw err
  }
  const dirs = entries.filter(e => e.isDirectory())

  const tools = []

  for (const entry of dirs) {
    const indexPath = join(dir, entry.name, 'index.js')
    const url = pathToFileURL(indexPath).href

    let mod
    try {
      mod = await import(url)
    } catch (err) {
      throw new Error(`failed to load tool ${entry.name}: ${err.message}`)
    }

    if (!mod.tool)
      throw new Error(`tool ${entry.name}: missing 'tool' export`)

    const { tool } = mod

    if (!tool.name || typeof tool.name !== 'string')
      throw new Error(`tool ${entry.name}: invalid definition, missing name`)

    if (!tool.description || typeof tool.description !== 'string')
      throw new Error(`tool ${entry.name}: invalid definition, missing description`)

    if (!(tool.inputSchema instanceof z.ZodType))
      throw new Error(`tool ${entry.name}: invalid definition, inputSchema must be zod`)

    if (!(tool.outputSchema instanceof z.ZodType))
      throw new Error(`tool ${entry.name}: invalid definition, outputSchema must be zod`)

    if (typeof tool.handler !== 'function')
      throw new Error(`tool ${entry.name}: invalid definition, missing handler`)

    tools.push(tool)
  }

  return tools
}
