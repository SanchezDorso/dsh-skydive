// Completion proof: the central fix for false-positive DONE responses.
// A mutating task is only "verified" when an independent receipt is observed
// in a non-editable control, or an external validator passes. A model saying
// "done" never counts as proof.

export function hasIndependentReceipt(view, receipt) {
  if (!receipt || !view?.tree) return false
  const needle = receipt.toLowerCase()
  return view.tree.split('\n').some(line => {
    if (!line.toLowerCase().includes(needle)) return false
    // Field echoes and AX values are not proof that a save happened.
    return !/\bAX(?:TextField|TextArea|ComboBox|SecureTextField)\b/.test(line)
  })
}

export function receiptAbsent(view, receipt) {
  return !hasIndependentReceipt(view, receipt)
}

export async function buildProof({ view, receipt, before, validator, mode, dispatched }) {
  if (mode !== 'background' && mode !== 'drive') {
    return { status: 'preview', verified: false, reason: 'no-input-dispatched' }
  }
  if (!dispatched) return { status: 'unverified', verified: false, reason: 'no-input-dispatched' }
  if (receipt) {
    if (before && hasIndependentReceipt(before, receipt)) {
      return { status: 'unverified', verified: false, reason: 'receipt-already-visible' }
    }
    if (view && hasIndependentReceipt(view, receipt)) {
      return { status: 'verified', verified: true, method: 'independent-receipt', receipt }
    }
    return { status: 'unverified', verified: false, reason: 'receipt-not-found', receipt }
  }
  if (typeof validator === 'function') {
    try {
      const result = await validator()
      const ok = result === true || result?.ok === true
      return { status: ok ? 'verified' : 'unverified', verified: ok,
        method: 'external-validator', evidence: result?.evidence }
    } catch (error) {
      return { status: 'unverified', verified: false, reason: 'validator-error', error: error.message }
    }
  }
  // No receipt and no validator: we can report dispatch, never completion.
  return { status: 'dispatched', verified: false, reason: 'no-independent-evidence' }
}

export function truthfulStatus(proof, fallback = 'unverified') {
  if (proof.verified) return 'matched'
  if (proof.status === 'preview') return 'preview'
  return fallback
}
