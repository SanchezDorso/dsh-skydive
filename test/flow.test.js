import { test } from 'node:test'
import assert from 'node:assert/strict'
import { run } from '../src/flow.js'
import { MemoryBackend } from '../src/backend/memory.js'
import { SessionStore } from '../src/core/session.js'
import { CapabilityIssuer } from '../src/core/capability.js'

const window = {
  name: 'TestApp', windowId: '1', pid: 100,
  controls: [
    { id: 'n1', role: 'TextField', title: 'Name', value: '' },
    { id: 'b1', role: 'Button', title: 'Save' },
  ],
  bounds: { x: 0, y: 0, width: 800, height: 600 },
}

test('status reports transport and capabilities', async () => {
  const backend = new MemoryBackend({ windows: [window] })
  const result = await run({ op: 'status' }, backend, new AbortController().signal)
  assert.equal(result.caps.sessionLocked, false)
  assert.equal(result.transport, 'memory')
})

test('preview dispatches no input', async () => {
  const backend = new MemoryBackend({ windows: [window] })
  const result = await run({ op: 'act', app: 'TestApp', plan: 'fill Name = Mira\ndone' },
    backend, new AbortController().signal)
  assert.equal(result.status, 'preview')
  assert.equal(backend.log.length, 0)
})

test('act with receipt verifies completion', async () => {
  const win = { ...window, receipt: 'Saved', controls: [
    { id: 'n1', role: 'TextField', title: 'Name', value: '' },
    { id: 'b1', role: 'Button', title: 'Save' },
    { id: 's1', role: 'StaticText', title: 'Saved' },
  ] }
  const backend = new MemoryBackend({ windows: [win] })
  // receipt already visible initially would fail proof; simulate appearing after save
  win.controls = win.controls.filter(c => c.role !== 'StaticText')
  const afterDispatch = backend.dispatch.bind(backend)
  backend.dispatch = async (method, params, signal) => {
    const result = await afterDispatch(method, params, signal)
    if (method === 'invoke' && params.elementId === 'b1') {
      win.controls.push({ id: 's1', role: 'StaticText', title: 'Saved' })
    }
    return result
  }
  const result = await run({ op: 'act', app: 'TestApp', mode: 'background', windowId: '1',
    plan: 'find Save\ndone', until: 'Saved' }, backend, new AbortController().signal,
    undefined, { store: new SessionStore(new Map()) })
  assert.equal(result.status, 'matched')
  assert.equal(result.proof.verified, true)
  assert.equal(result.proof.method, 'independent-receipt')
})

test('task without receipt reports dispatched, never matched', async () => {
  const backend = new MemoryBackend({ windows: [window], plan: ['find Save', 'done'] })
  const result = await run({ op: 'task', app: 'TestApp', mode: 'background', windowId: '1',
    goal: 'Save the document' }, backend, new AbortController().signal,
    undefined, { store: new SessionStore(new Map()) })
  assert.equal(result.status, 'dispatched')
  assert.equal(result.proof.verified, false)
  assert.ok(result.metrics.parallelWaves >= 0)
})

test('denied approval stops before dispatch', async () => {
  const backend = new MemoryBackend({ windows: [window], approvals: false, plan: ['find Save', 'done'] })
  await assert.rejects(run({ op: 'task', app: 'TestApp', mode: 'background', windowId: '1', goal: 'Save' },
    backend, new AbortController().signal, undefined, { store: new SessionStore(new Map()) }),
    /approval denied/i)
  assert.equal(backend.log.length, 0)
})

test('session state persists across runs', async () => {
  const adapter = new Map()
  const backend = new MemoryBackend({ windows: [window], plan: ['fill Name = Mira', 'done'] })
  await run({ op: 'task', app: 'TestApp', mode: 'background', windowId: '1', goal: 'Set name' },
    backend, new AbortController().signal, undefined, { store: new SessionStore(adapter) })
  assert.equal(adapter.size, 1)
  const saved = JSON.parse([...adapter.values()][0])
  assert.ok(saved.version === 1 && Array.isArray(saved.history))
})

test('capabilities and policy can be injected', async () => {
  const backend = new MemoryBackend({ windows: [window] })
  const result = await run({ op: 'status' }, backend, new AbortController().signal, undefined,
    { capabilities: new CapabilityIssuer() })
  assert.ok(result.caps)
})
