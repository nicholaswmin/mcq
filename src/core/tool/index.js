export class Tool {
  static is = value => value instanceof Tool

  static make = def => (Tool.is(def) ? def : new Tool(def))

  constructor(def = {}) {
    if (!def || typeof def !== 'object')
      throw new Error('Tool: definition object required')

    if (!def.name || typeof def.name !== 'string')
      throw new Error('Tool: name required')

    if (!def.description || typeof def.description !== 'string')
      throw new Error('Tool: description required')

    if (typeof def.handler !== 'function')
      throw new Error('Tool: handler required')

    this.name = def.name
    this.description = def.description
    this.roles = Array.isArray(def.roles)
      ? def.roles.map(r => String(r)).filter(Boolean)
      : []

    this.inputs = def.inputs
    this.outputs = def.outputs
    this.handler = def.handler

    Object.freeze(this.roles)
    Object.freeze(this)
  }

  allows = user => {
    if (!this.roles.length) return true
    if (!user) return false
    if (typeof user.hasAny === 'function') return user.hasAny(this.roles)
    const roles = Array.isArray(user.roles) ? user.roles.map(r => String(r)) : []
    return this.roles.some(r => roles.includes(r))
  }
}
