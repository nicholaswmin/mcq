import { ForbiddenError } from '../errors/index.js'

export class User {
  constructor(claims = {}) {
    this.sub = String(claims.sub || '')
    this.email = claims.email
    this.roles = Array.isArray(claims.roles)
      ? claims.roles.map(r => String(r))
      : []
    this.claims = claims
  }

  hasAny = roles =>
    Array.isArray(roles) && roles.some(r => this.roles.includes(r))

  requireAny = roles => {
    if (!roles?.length) return
    if (!this.hasAny(roles)) throw new ForbiddenError('missing roles')
  }
}
