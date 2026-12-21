// Persistent session state: solves the "memory-free, serial-only" weakness.
// Stores stable refs, receipts, learned label vocabulary and action history
// across turns. The store is pluggable (Map by default, file/FS possible).

import { createHash } from 'node:crypto'

export class SessionStore {
  constructor(adapter = new Map()) {
    this.adapter = adapter
  }

  key(agent) { return `session:${agent?.session?.id ?? 'default'}` }

  load(agent) {
    const key = this.key(agent)
    const raw = this.adapter.get(key)
    if (!raw) return this.blank()
    try {
      const parsed = JSON.parse(raw)
      return this.validate(parsed) ? parsed : this.blank()
    } catch { return this.blank() }
  }

  save(agent, state) {
    if (!this.validate(state)) return false
    this.adapter.set(this.key(agent), JSON.stringify(state))
    return true
  }

  blank() {
    return { version: 1, refs: {}, receipts: {}, vocabulary: { destructive: [], sensitive: [] },
      history: [], windows: {}, createdAt: Date.now(), signature: '' }
  }

  validate(state) {
    return state && state.version === 1 && state.refs && Array.isArray(state.history)
  }

  learnRef(state, key, ref) {
    if (!ref?.stable) return
    state.refs[key] = ref
  }

  rememberReceipt(state, key, receipt) {
    if (receipt) state.receipts[key] = receipt
  }

  record(state, entry) {
    state.history.push({ at: Date.now(), ...entry })
    if (state.history.length > 100) state.history.shift()
    state.signature = createHash('sha256')
      .update(JSON.stringify(state.history.slice(-5))).digest('hex').slice(0, 12)
  }

  clear(agent) { this.adapter.delete(this.key(agent)) }
}
