import { readdir, readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'

const readJsonFile = async path => {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (err) {
    if (err?.code === 'ENOENT') return undefined
    throw err
  }
}

const findUpPackageJson = async startDir => {
  let dir = resolve(startDir)
  while (true) {
    const candidate = join(dir, 'package.json')
    const pkg = await readJsonFile(candidate)
    if (pkg) return pkg

    const parent = dirname(dir)
    if (parent === dir) return undefined
    dir = parent
  }
}

const normalizeRoles = (value, label) => {
  if (Array.isArray(value))
    return value.map(r => String(r).trim()).filter(Boolean)

  if (typeof value === 'string')
    return value.split(',').map(r => r.trim()).filter(Boolean)

  throw new Error(`${label}: roles must be a string or string[]`)
}

const getManifestMeta = (pkg, entryName) => {
  const mcq = pkg?.mcq
  if (!mcq || typeof mcq !== 'object')
    throw new Error(`tool ${entryName}: missing package.json mcq manifest`)

  const name = String(mcq.name || '').trim()
  if (!name)
    throw new Error(`tool ${entryName}: package.json mcq.name required`)

  const description = String(mcq.description || '').trim()
  if (!description)
    throw new Error(`tool ${entryName}: package.json mcq.description required`)

  const roles =
    typeof mcq.roles === 'undefined'
      ? []
      : normalizeRoles(mcq.roles, `tool ${entryName} package.json mcq.roles`)

  return { name, description, roles }
}

const assertNoInlineMeta = (tool, entryName) => {
  const forbidden = []
  if (Object.prototype.hasOwnProperty.call(tool, 'name')) forbidden.push('name')
  if (Object.prototype.hasOwnProperty.call(tool, 'description')) forbidden.push('description')
  if (Object.prototype.hasOwnProperty.call(tool, 'roles')) forbidden.push('roles')

  if (forbidden.length)
    throw new Error(
      `tool ${entryName}: metadata must be in package.json (remove: ${forbidden.join(', ')})`
    )
}

export const loadTools = async dir => {
  const rootPkg = await findUpPackageJson(resolve(dir, '..'))
  const rootRoles =
    rootPkg?.mcq?.roles &&
    !Array.isArray(rootPkg.mcq.roles) &&
    typeof rootPkg.mcq.roles === 'object'
      ? rootPkg.mcq.roles
      : undefined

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
    const pkg = await readJsonFile(join(dir, entry.name, 'package.json'))
    const meta = getManifestMeta(pkg, entry.name)

    let mod
    try {
      mod = await import(url)
    } catch (err) {
      throw new Error(`failed to load tool ${entry.name}: ${err.message}`)
    }

    if (!mod.tool)
      throw new Error(`tool ${entry.name}: missing 'tool' export`)

    const { tool } = mod
    assertNoInlineMeta(tool, entry.name)

    if (!(tool.inputs instanceof z.ZodType))
      throw new Error(`tool ${entry.name}: invalid definition, inputs must be zod`)

    if (!(tool.outputs instanceof z.ZodType))
      throw new Error(`tool ${entry.name}: invalid definition, outputs must be zod`)

    if (typeof tool.handler !== 'function')
      throw new Error(`tool ${entry.name}: invalid definition, missing handler`)

    const roles = rootRoles && Object.prototype.hasOwnProperty.call(rootRoles, meta.name)
      ? normalizeRoles(
        rootRoles[meta.name],
        `package.json mcq.roles['${meta.name}']`
      )
      : meta.roles

    tools.push({
      name: meta.name,
      description: meta.description,
      roles,
      inputs: tool.inputs,
      outputs: tool.outputs,
      handler: tool.handler
    })
  }

  return tools
}
