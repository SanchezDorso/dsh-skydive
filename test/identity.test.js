import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stableId, resolveStable, makeRef } from '../src/core/identity.js'

const tree = '- [b1] AXButton "Save" path="Settings|General"\n- [t1] AXTextField "Name"'

function view(rows = tree, frame = 'f1') {
  const elements = new Map()
  rows.split('\n').forEach(row => {
    const id = /\[([\w.:-]+)\]/.exec(row)?.[1]
    if (id) elements.set(id, row)
  })
  return { tree: rows, elements, frame }
}

test('stable id is deterministic across snapshots', () => {
  const row = '- [b1] AXButton "Save" path="Settings|General"'
  assert.equal(stableId(row, ['Settings', 'General']), stableId(row, ['Settings', 'General']))
  assert.notEqual(stableId(row), stableId(row, ['Other']))
})

test('resolves by changed numeric id using stable semantics', () => {
  const first = view()
  const ref = makeRef({ id: 'b1', name: 'Save' }, first)
  const second = view('- [b9] AXButton "Save" path="Settings|General"', 'f2')
  const resolved = resolveStable(ref, second)
  assert.equal(resolved.id, 'b9')
  assert.equal(resolved.confidence, 'stable')
})

test('never guesses on ambiguous controls', () => {
  const ref = { role: 'Button', title: 'Save', path: [], fallbackId: 'b1', frame: 'f1' }
  const result = resolveStable(ref, view('- [b1] AXButton "Save"\n- [b2] AXButton "Save"', 'f2'))
  assert.equal(result.ambiguous, 2)
})

test('skips disabled controls', () => {
  const ref = { role: 'Button', title: 'Save', path: [], fallbackId: 'b1', frame: 'f1' }
  assert.equal(resolveStable(ref, view('- [b1] AXButton "Save" disabled', 'f2')), undefined)
})
