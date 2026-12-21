// One-shot capability tokens. An approval grants a narrow, single-use permit
// bound to a specific action. A different action, window, or frame cannot
// reuse it. This is the "allow once" primitive implemented properly.

import { randomUUID, createHash } from 'node:crypto'

const fingerprint = detail => createHash('sha256').update(JSON.stringify({
  app: detail.app, windowId: detail.windowId, mode: detail.mode,
  op: detail.step?.op, id: detail.step?.id, key: detail.step?.key,
  mods: detail.step?.mods, x: detail.step?.x, y: detail.step?.y,
  label: detail.label, risk: detail.risk,
})).digest('hex')

export class CapabilityIssuer {
  constructor({ ttlMs = 30000 } = {}) {
    this.ttlMs = ttlMs
    this.tokens = new Map()
  }

  issue(detail, now = Date.now()) {
    const token = randomUUID()
    const record = {
      token,
      fp: fingerprint(detail),
      frame: detail.frame,
      expires: now + this.ttlMs,
      used: false,
    }
    this.tokens.set(token, record)
    return token
  }

  // Returns { ok, reason }. Consumes the token on success only.
  consume(token, detail, now = Date.now()) {
    const record = this.tokens.get(token)
    if (!record) return { ok: false, reason: 'unknown-token' }
    if (record.used) return { ok: false, reason: 'already-used' }
    if (now >= record.expires) {
      this.tokens.delete(token)
      return { ok: false, reason: 'expired' }
    }
    if (record.fp !== fingerprint(detail)) return { ok: false, reason: 'scope-mismatch' }
    if (record.frame && detail.frame && record.frame !== detail.frame) {
      return { ok: false, reason: 'frame-changed' }
    }
    record.used = true
    return { ok: true }
  }

  revoke(token) {
    this.tokens.delete(token)
  }

  clear() {
    this.tokens.clear()
  }
}
