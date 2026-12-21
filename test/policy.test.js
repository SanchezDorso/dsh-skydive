import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Policy, descriptor, defaultRules } from '../src/core/policy.js'
import { CapabilityIssuer } from '../src/core/capability.js'

const view = { tree: '- AXButton "Save"', elements: new Map([['b1', '- AXButton "Save"']]) }

test('structured policy classifies destructive labels', () => {
  const p = new Policy(defaultRules)
  const d = descriptor({ app: 'App', windowId: '1', op: 'find', step: { name: 'Delete' }, view })
  assert.equal(p.decide(d).effect, 'deny')
  assert.equal(p.decide(d).rule, 'destructive-label')
})

test('sensitive labels require review with provenance', () => {
  const p = new Policy(defaultRules)
  const d = descriptor({ app: 'App', windowId: '1', op: 'find', step: { name: 'Send' }, view })
  const decision = p.decide(d)
  assert.equal(decision.effect, 'review')
  assert.equal(decision.rule, 'sensitive-label')
  assert.ok(decision.reason)
})

test('custom vocabulary extends detection without regex blacklist', () => {
  const p = new Policy(defaultRules, { vocabulary: { destructive: new Set(['archive all']) } })
  const d = descriptor({ app: 'App', windowId: '1', op: 'find', step: { name: 'Archive All' }, view })
  assert.equal(p.decide(d).effect, 'deny')
})

test('secure input is always denied', () => {
  const p = new Policy(defaultRules)
  const d = descriptor({ app: 'App', windowId: '1', op: 'type', step: { text: 'x' },
    view: { ...view, secureFocus: true } })
  assert.equal(p.decide(d).rule, 'secure-input')
})

test('unknown target is reviewed, not silently allowed', () => {
  const p = new Policy(defaultRules)
  const d = descriptor({ app: 'App', windowId: '1', op: 'invoke', step: { id: 'nope' },
    view: { tree: '', elements: new Map() } })
  assert.equal(p.decide(d).effect, 'review')
})

test('capability tokens are one-shot and scope-bound', () => {
  const issuer = new CapabilityIssuer()
  const detail = { app: 'A', windowId: '1', mode: 'background', step: { op: 'find', id: 'b1' },
    label: 'Save', risk: 'confirmation', frame: 'f1' }
  const token = issuer.issue(detail)
  assert.equal(issuer.consume(token, detail).ok, true)
  assert.equal(issuer.consume(token, detail).reason, 'already-used')
  const other = issuer.issue(detail)
  assert.equal(issuer.consume(other, { ...detail, windowId: '2' }).reason, 'scope-mismatch')
  const third = issuer.issue(detail)
  assert.equal(issuer.consume(third, { ...detail, frame: 'f2' }).reason, 'frame-changed')
})
