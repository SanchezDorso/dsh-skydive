// Offline benchmark: measures the parallelism primitives without DSH.
// Reports first-action latency and total wall time for serial vs parallel
// waves, using synthetic per-command durations.

import { buildWaves, kindOf } from '../src/core/dag.js'
import { Scheduler } from '../src/core/scheduler.js'

const perCommandMs = Number(process.env.FLOW_MS ?? 40)
const samples = Number(process.env.FLOW_SAMPLES ?? 24)
const N = Number(process.env.FLOW_COMMANDS ?? 8)

async function runSerial(steps) {
  const t0 = performance.now()
  let first = null
  for (const step of steps) {
    if (first === null) first = performance.now() - t0
    await new Promise(r => setTimeout(r, perCommandMs))
  }
  return { first, total: performance.now() - t0 }
}

async function runParallel(steps) {
  const t0 = performance.now()
  let first = null
  const scheduler = new Scheduler({
    concurrency: 4,
    execute: async step => {
      if (first === null) first = performance.now() - t0
      await new Promise(r => setTimeout(r, perCommandMs))
      return { status: 'dispatched', op: step.op }
    },
  })
  await scheduler.run(steps)
  return { first, total: performance.now() - t0, waves: buildWaves(steps).length }
}

const median = arr => {
  const s = [...arr].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}

const serialPlan = Array.from({ length: N }, (_, i) => ({ op: 'fill', name: 'Field' + i }))
const parallelPlan = [{ op: 'parallel-barrier' },
  ...Array.from({ length: N }, (_, i) => ({ op: 'observe', app: 'A' + i })),
  { op: 'barrier' }]

const serial = [], parallel = []
for (let i = 0; i < samples; i++) {
  serial.push(await runSerial(serialPlan))
  parallel.push(await runParallel(parallelPlan))
}

const fmt = n => Math.round(n * 100) / 100
console.log('dsh-skydive offline parallelism benchmark')
console.log(`commands=${N} per-command=${perCommandMs}ms samples=${samples}`)
console.log('')
console.log('| path      | first-action P50 | total P50 | waves |')
console.log('| --------- | ---------------- | --------- | ----- |')
console.log(`| serial    | ${fmt(median(serial.map(s => s.first)))} ms        | ${fmt(median(serial.map(s => s.total)))} ms  | ${N}     |`)
console.log(`| parallel  | ${fmt(median(parallel.map(s => s.first)))} ms        | ${fmt(median(parallel.map(s => s.total)))} ms  | ${parallel[0].waves}     |`)
console.log('')
console.log('Note: this validates the scheduling primitive only. It does not model')
console.log('model latency, AX reads, or DSH approval. Real gains are reported in BENCHMARK.md.')
