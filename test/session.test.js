import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SessionStore } from '../src/core/session.js'
import { deltaView, summarize } from '../src/core/observation.js'

test('session store saves and loads typed state', () => {
  const adapter = new Map()
  const store = new SessionStore(adapter)
  const agent = { session: { id: 's1' } }
  const state = store.blank()
  store.record(state, { op: 'find' })
  store.learnRef(state, 'Save', { stable: 'abc', title: 'Save' })
  assert.equal(store.save(agent, state), true)
  const loaded = store.load(agent)
  assert.equal(loaded.history[0].op, 'find')
  assert.equal(loaded.refs.Save.stable, 'abc')
})

test('corrupt session state falls back to blank', () => {
  const adapter = new Map([['session:default', '{bad json']])
  const store = new SessionStore(adapter)
  assert.equal(store.load({}).version, 1)
})

test('delta observation returns only changed rows', () => {
  const state = { appHandle: 'A', windowId: '1', tree: '- AXButton "Save"\n- AXButton "Cancel"', bounds: {} }
  const first = summarize(state)
  const second = summarize({ ...state, tree: '- AXButton "Save"\n- AXStaticText "Saved"' })
  const delta = deltaView(second, first)
  assert.equal(delta.changed, true)
  assert.ok(delta.tree.includes('Saved'))
  assert.ok(!delta.tree.includes('Cancel'))
})

test('unchanged frames report changed=false', () => {
  const state = { appHandle: 'A', windowId: '1', tree: '- AXButton "Save"', bounds: {} }
  const first = summarize(state)
  const second = summarize(state)
  assert.equal(deltaView(second, first).changed, false)
})
