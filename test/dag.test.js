import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildWaves, kindOf, preresolve } from '../src/core/dag.js'
import { Scheduler } from '../src/core/scheduler.js'

test('serial by default', () => {
  const steps = [{ op: 'fill', name: 'A' }, { op: 'fill', name: 'B' }]
  assert.deepEqual(buildWaves(steps), [[steps[0]], [steps[1]]])
})

test('parallel marker groups independent commands', () => {
  const steps = [
    { op: 'parallel-barrier' },
    { op: 'observe', app: 'A' },
    { op: 'observe', app: 'B' },
    { op: 'barrier' },
    { op: 'save', name: 'Save' },
  ]
  const waves = buildWaves(steps)
  assert.equal(waves[0].length, 2)
  assert.equal(waves[1][0].op, 'save')
})

test('concurrency caps wave size', () => {
  const steps = [{ op: 'parallel-barrier' },
    ...Array.from({ length: 8 }, (_, i) => ({ op: 'observe', app: 'A' + i }))]
  const waves = buildWaves(steps, { concurrency: 3 })
  assert.deepEqual(waves.map(w => w.length), [3, 3, 2])
})

test('preresolve stops at end markers', () => {
  const steps = [{ op: 'fill', name: 'A' }, { op: 'fill', name: 'B' }, { op: 'done' }]
  const refs = preresolve(steps, 0, step => ({ name: step.name }))
  assert.equal(refs.size, 2)
})

test('scheduler runs parallel wave concurrently and reports events', async () => {
  const order = []
  const scheduler = new Scheduler({
    concurrency: 3,
    resolve: () => null,
    execute: async step => {
      order.push(step.op)
      await new Promise(r => setTimeout(r, 10))
      return { status: 'dispatched' }
    },
    onEvent: e => order.push(e.type),
  })
  await scheduler.run([{ op: 'parallel-barrier' }, { op: 'observe' }, { op: 'expect' }, { op: 'barrier' }])
  assert.equal(order.filter(x => x === 'observe' || x === 'expect').length, 2)
  assert.ok(order.includes('step-start'))
})
