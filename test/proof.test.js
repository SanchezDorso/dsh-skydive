import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildProof, hasIndependentReceipt, truthfulStatus } from '../src/core/proof.js'

test('receipt in a non-editable control is independent evidence', () => {
  const view = { tree: '- AXStaticText "Changes saved"\n- [f1] AXTextField "Changes saved"' }
  assert.equal(hasIndependentReceipt(view, 'Changes saved'), true)
})

test('field echo alone is not a receipt', () => {
  const view = { tree: '- [f1] AXTextField "Changes saved"' }
  assert.equal(hasIndependentReceipt(view, 'Changes saved'), false)
})

test('a receipt visible before the action cannot prove success', async () => {
  const before = { tree: '- AXStaticText "Saved"' }
  const after = { tree: '- AXStaticText "Saved"' }
  const proof = await buildProof({ view: after, receipt: 'Saved', before, mode: 'background', dispatched: true })
  assert.equal(proof.verified, false)
  assert.equal(proof.reason, 'receipt-already-visible')
})

test('model done without receipt is only dispatched, never matched', async () => {
  const proof = await buildProof({ view: { tree: '' }, mode: 'background', dispatched: true })
  assert.equal(proof.verified, false)
  assert.equal(truthfulStatus(proof), 'unverified')
})

test('external validator can prove completion', async () => {
  const proof = await buildProof({ mode: 'background', dispatched: true, validator: async () => ({ ok: true, evidence: 'disk-readback' }) })
  assert.equal(proof.verified, true)
  assert.equal(proof.method, 'external-validator')
})
