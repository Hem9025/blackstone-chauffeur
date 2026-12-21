import jwt from 'jsonwebtoken'
import { query } from '../db/index.js'

// Short-lived cache so the account check below doesn't add a DB query to
// every single request, while a deactivated/deleted account or a role change
// still takes effect within seconds (not at token expiry, days later).
const CACHE_MS = 15 * 1000
const cache = new Map() // id -> { at, row }

export function forgetUser(id) {
  cache.delete(Number(id))
}

async function loadAccount(id) {
  const hit = cache.get(id)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.row
  const { rows } = await query('SELECT id, role, status, email FROM users WHERE id = ?', [id])
  const row = rows[0] || null
  cache.set(id, { at: Date.now(), row })
  if (cache.size > 5000) cache.clear()
  return row
}

/**
 * Verifies the JWT in the Authorization header, then re-checks the account in
 * the database: the account must still exist and not be deactivated, and the
 * role used for authorisation is the CURRENT one from the database, not
 * whatever was baked into the token when it was issued. Responds 401 if
 * missing/invalid.
 */
export default async function authCheck(req, res, next) {
  const header = req.headers.authorization
  const token = header && header.startsWith('Bearer ') ? header.slice(7) : null

  if (!token) {
    return res.status(401).json({ message: 'Not authenticated' })
  }

  let payload
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] })
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token' })
  }

  try {
    const account = await loadAccount(Number(payload.id))
    if (!account || account.status === 'inactive') {
      return res.status(401).json({ message: 'Account is no longer active' })
    }
    req.user = { ...payload, id: account.id, role: account.role, email: account.email }
    next()
  } catch (err) {
    console.error('authCheck account lookup failed', err)
    res.status(500).json({ message: 'Failed to verify account' })
  }
}
