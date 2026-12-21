// Dependency analysis for parallel execution.
//
// UI automation is mostly serial, but there are real opportunities:
//   1. Reads (observe/expect/find-for-lookup) can run concurrently.
//   2. Commands annotated with an explicit `parallel` marker group are safe
//      to dispatch concurrently because they target independent controls.
//   3. While a command is being dispatched, the NEXT command's target can be
//      pre-resolved against the current snapshot (speculative read).
//   4. Observation of a changed window can start while model generates the
//      next burst.
//
// Input dispatch is NEVER speculative. Only reads/resolutions are.

const WRITE_OPS = new Set(['fill', 'check', 'uncheck', 'set', 'select', 'type', 'paste',
  'replace-lines', 'replace-document', 'key', 'click', 'invoke', 'menu', 'find',
  'hold', 'drag', 'scroll', 'save', 'activate'])
const READ_OPS = new Set(['observe', 'expect', 'wait', 'show', 'watch', 'request-image'])

export const kindOf = step => {
  if (step.op === 'barrier' || step.op === 'parallel-barrier') return 'barrier'
  if (step.op === 'done' || step.op === 'refresh') return 'end'
  if (READ_OPS.has(step.op)) return 'read'
  if (WRITE_OPS.has(step.op)) return 'write'
  return 'read'
}

const targetOf = step => step.id ?? step.name ?? step.text ?? `${step.op}:${step.x ?? ''},${step.y ?? ''}`

// Build execution waves. Each wave is a list of commands that may start
// together; waves are ordered by dependency. A wave that mixes writes to the
// same target is split automatically.
export function buildWaves(steps, { concurrency = 4 } = {}) {
  const waves = []
  let current = []
  let mode = null

  const flush = () => { if (current.length) { waves.push(current); current = [] } }

  for (const step of steps) {
    if (step.op === 'parallel-barrier') { mode = 'parallel'; continue }
    if (step.op === 'barrier') { flush(); mode = null; continue }
    const kind = kindOf(step)
    if (kind === 'end') { flush(); current.push(step); waves.push(current); current = []; mode = null; continue }
    const target = targetOf(step)
    const conflict = current.some(other => {
      if (mode === 'parallel') {
        // In a parallel group only writes to the identical target conflict.
        if (kind === 'write' && kindOf(other) === 'write') return targetOf(other) === target
        if (kind === 'write' || kindOf(other) === 'write') return false
        return false // reads are always safe to overlap
      }
      return true // default: serial within a wave
    })
    if (conflict || (mode !== 'parallel' && current.length)) flush()
    current.push(step)
  }
  if (current.length) waves.push(current)

  // Cap wave size by concurrency, preserving order.
  const bounded = []
  for (const wave of waves) {
    for (let i = 0; i < wave.length; i += concurrency) bounded.push(wave.slice(i, i + concurrency))
  }
  return bounded
}

// Speculative pre-resolution: prepare refs for upcoming steps while the
// current wave is in flight. Returns a map index -> ref; never dispatches.
export function preresolve(steps, startIndex, resolveFn) {
  const refs = new Map()
  for (let i = startIndex; i < steps.length; i++) {
    const step = steps[i]
    if (step.op === 'done' || step.op === 'refresh' || step.op === 'barrier') break
    try {
      const ref = resolveFn?.(step)
      if (ref) refs.set(i, ref)
    } catch { /* unresolved steps simply re-resolve later */ }
  }
  return refs
}
