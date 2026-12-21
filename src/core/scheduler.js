// Parallel streaming scheduler.
//
// Model generation, target resolution, and observation overlap with dispatch.
// The scheduler consumes decoded commands through a bounded channel, builds
// dependency waves, and runs reads/resolutions concurrently while keeping
// input dispatch safe and ordered.

import { buildWaves, kindOf, preresolve } from './dag.js'

export class Scheduler {
  constructor({ concurrency = 4, execute, resolve, observe, signal, onEvent } = {}) {
    Object.assign(this, { concurrency, execute, resolve, observe, signal, onEvent })
    this.active = new Set()
    this.results = []
    this.stopped = false
  }

  emit(event) { this.onEvent?.(event) }

  async run(steps) {
    const waves = buildWaves(steps, { concurrency: this.concurrency })
    let index = 0
    for (const wave of waves) {
      this.signal?.throwIfAborted()
      // Speculatively resolve the upcoming wave against the current snapshot
      // while nothing has been dispatched in this wave yet.
      const refs = preresolve(steps, index, this.resolve)
      const hasEnd = wave.some(s => s.op === 'done' || s.op === 'refresh')
      const parallel = wave.length > 1 && wave.every(s => kindOf(s) === 'read' || s.parallelSafe)

      if (parallel) {
        const outcomes = await Promise.all(wave.map(step => this.executeOne(step, index++, refs)))
        this.results.push(...outcomes)
      } else {
        for (const step of wave) {
          this.signal?.throwIfAborted()
          const result = await this.executeOne(step, index++, refs)
          this.results.push(result)
          if (result?.stop) break
        }
      }
      if (hasEnd) break
    }
    return this.results
  }

  async executeOne(step, index, refs) {
    const task = (async () => {
      this.emit({ type: 'step-start', op: step.op, index })
      const result = await this.execute(step, { index, ref: refs.get(index), scheduler: this })
      this.emit({ type: 'step-end', op: step.op, index, status: result?.status })
      return result
    })()
    const tracked = task.finally(() => this.active.delete(tracked))
    this.active.add(tracked)
    return tracked
  }

  async drain() {
    await Promise.allSettled([...this.active])
  }

  stop() {
    this.stopped = true
    for (const step of this.active) step.catch?.(() => {})
  }
}
