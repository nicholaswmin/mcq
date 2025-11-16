import jwt from 'jsonwebtoken'

export const sign = (payload, secret, { days = 7 } = {}) => {
  const iat = Math.floor(Date.now() / 1000)
  const exp = iat + Math.round(days * 86400)

  return jwt.sign({ ...payload, iat, exp }, secret, { algorithm: 'HS256' })
}

export const verify = (token, secret) =>
  jwt.verify(token, secret, { algorithms: ['HS256'] })
