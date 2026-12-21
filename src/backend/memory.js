// In-memory backend for tests and offline benchmarks. Implements a tiny
// synthetic desktop with stable controls, receipts and a model stream.

import { Backend } from './interface.js'

export class MemoryBackend extends Backend {
  constructor({ windows = [], approvals = true, plan = [] } = {}) {
    super()
    this.windows = windows
    this.automaticApprovals = approvals
    this.plan = plan
    this.log = []
    this.calls = 0
  }

  get name() { return 'memory' }

  async capabilities() {
    return { sessionLocked: false, permissions: { accessibility: true, screenRecording: true },
      methods: ['getState', 'screenshot', 'invoke', 'pressKey', 'typeText', 'paste', 'setValue',
        'click', 'mouseMove', 'drag', 'scroll', 'show', 'activate', 'selectText'],
      keyboard: ['window', 'app'], systemInput: true }
  }

  async listApps() { return this.windows.map(w => ({ name: w.name, bundleId: w.bundleId })) }
  async findApp(selector) {
    const found = this.windows.find(w => w.name === selector || w.bundleId === selector || String(w.pid) === String(selector))
    if (!found) throw Error('APP_UNAVAILABLE')
    return { appHandle: found.name }
  }
  async listWindows(appHandle) {
    return this.windows.filter(w => w.name === appHandle).map(w => ({ windowId: w.windowId, isOnScreen: true, bounds: w.bounds }))
  }
  async getState({ appHandle, windowId, maxElements = 1200 }) {
    const win = this.windows.find(w => w.name === appHandle && w.windowId === windowId)
    if (!win) throw Error('STALE_APP')
    const rows = win.controls.map((c, i) => `- [${c.id ?? 'el' + i}] AX${c.role} "${c.title}"${c.disabled ? ' disabled' : ''}${c.focused ? ' focused' : ''} value="${c.value ?? ''}"`)
    if (win.dialog) rows.push(`- AXDialog "${win.dialog}"`)
    return { appHandle, windowId, tree: rows.join('\n'), snapshotId: String(this.calls++),
      focusedWindowId: windowId, bounds: win.bounds, truncated: rows.length > maxElements }
  }
  async screenshot() { return { type: 'image', attachment: { attachmentId: 'shot-' + (this.calls++) } } }
  async dispatch(method, params) {
    this.log.push({ method, params })
    const win = this.windows.find(w => w.name === params.appHandle && w.windowId === params.windowId)
    if (params.elementId && win) {
      const control = win.controls.find(c => c.id === params.elementId)
      if (control) {
        if (method === 'setValue') control.value = params.value
        if (method === 'invoke') control.invoked = (control.invoked ?? 0) + 1
      }
    }
    if (method === 'pressKey' && params.key === 's' && win?.receipt) win.receiptVisible = true
    return { dispatched: true }
  }
  async approve() { return this.automaticApprovals }
  async *streamPlan() {
    for (const line of this.plan) {
      yield { type: 'text-delta', index: 0, text: line + '\n' }
      await Promise.resolve()
    }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}
