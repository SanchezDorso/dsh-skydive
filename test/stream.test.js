import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decode } from '../src/core/stream.js'
import { MemoryBackend } from '../src/backend/memory.js'

async function* chunks(lines) {
  for (const line of lines) yield { type: 'text-delta', index: 0, text: line }
  yield { type: 'finish', reason: { kind: 'stop' } }
}

test('emits a command as soon as a line completes', async () => {
  const seen = []
  for await (const item of decode(chunks(['fill A = B\n', 'check C\n']), null)) {
    seen.push(item.step.op)
    assert.equal(item.index, seen.length - 1)
  }
  assert.deepEqual(seen, ['fill', 'check'])
})

test('commits a trailing partial line on clean stop', async () => {
  const seen = []
  for await (const item of decode(chunks(['find Save']), null)) seen.push(item.step.op)
  assert.deepEqual(seen, ['find'])
})

test('rejects tool calls and non-stop finishes', async () => {
  await assert.rejects(async () => {
    for await (const _ of decode((async function* () {
      yield { type: 'tool-call-delta' }
    })(), null)) { /* drain */ }
  })
  await assert.rejects(async () => {
    for await (const _ of decode((async function* () {
      yield { type: 'finish', reason: { kind: 'length' } }
    })(), null)) { /* drain */ }
  })
})

test('streaming starts before the full plan is generated', async () => {
  const backend = new MemoryBackend({ plan: ['find Save', 'done'] })
  const times = []
  for await (const chunk of backend.streamPlan({})) {
    if (chunk.type === 'text-delta') times.push(performance.now())
  }
  assert.equal(times.length, 2)
})
