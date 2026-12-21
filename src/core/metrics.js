export function metrics() {
  return {
    calls: 0, reads: 0, unchangedFrames: 0, dispatched: 0,
    firstInputMs: null, totalMs: 0, observeMs: 0, axMs: 0, axCalls: 0,
    screenshotMs: 0, screenshotCalls: 0, autoScreenshots: 0,
    modelWaitMs: 0, approvalMs: 0, inputMs: 0,
    parallelWaves: 0, maximumParallelism: 1, speculativeHits: 0,
    policyDenials: 0, proofChecks: 0,
  }
}

export function report(stats) {
  return Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, v === null ? null : Math.round(v * 100) / 100]))
}
