// Streaming decoder: turns model chunks into validated commands as soon as a
// line completes. A trailing partial line is committed only on a clean stop.
// No buffering of the full plan: backpressure is applied by the consumer.

import { command, limits } from './grammar.js'

export async function* decode(chunks, signal, { allowImageRequest = false, onLine } = {}) {
  let pending = '', total = 0, count = 0, stopped = false
  const blocks = new Map()
  function* feed(delta) {
    total += delta.length
    if (total > limits.total) throw Error('Plan too long')
    pending += delta
    for (let i; (i = pending.indexOf('\n')) !== -1;) {
      const row = pending.slice(0, i).replace(/\r$/, '')
      pending = pending.slice(i + 1)
      if (!row.trim()) continue
      signal?.throwIfAborted()
      if (++count > limits.lines) throw Error('Command budget exhausted')
      const first = count === 1
      const step = allowImageRequest && first && row.trim() === 'request-image'
        ? { op: 'request-image' } : command(row)
      onLine?.(row)
      yield { step, index: count - 1, seq: count }
    }
    if (pending.length > limits.line + 1) throw Error('Command too long')
  }
  for await (const chunk of chunks) {
    signal?.throwIfAborted()
    if (stopped) throw Error('Unexpected data after finish')
    switch (chunk.type) {
      case 'text-delta': {
        const text = chunk.text ?? ''
        blocks.set(chunk.index ?? 0, (blocks.get(chunk.index ?? 0) ?? '') + text)
        yield* feed(text)
        break
      }
      case 'block-end':
        if (chunk.block?.type === 'text') {
          const seen = blocks.get(chunk.index ?? 0)
          if (seen === undefined) yield* feed(chunk.block.text)
          else if (seen !== chunk.block.text) throw Error('Model revised streamed text')
          blocks.delete(chunk.index ?? 0)
        }
        break
      case 'finish':
        if (chunk.reason?.kind !== 'stop') throw Error('Planner stopped: ' + chunk.reason?.kind)
        stopped = true
        break
      case 'tool-call-delta':
        throw Error('Planner may only emit commands')
    }
  }
  signal?.throwIfAborted()
  if (!stopped) throw Error('Planner disconnected')
  if (pending.trim()) yield* feed('\n')
  if (!count) throw Error('Empty plan')
}
