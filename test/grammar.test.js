import { test } from 'node:test'
import assert from 'node:assert/strict'
import { command, parsePlan, limits } from '../src/core/grammar.js'

test('parses labeled commands', () => {
  assert.deepEqual(command('fill Owner = Mira'), { op: 'fill', name: 'Owner', text: 'Mira' })
  assert.deepEqual(command('check Alerts'), { op: 'check', name: 'Alerts' })
  assert.deepEqual(command('find Save'), { op: 'find', text: 'Save' })
  assert.deepEqual(command('submit Save'), { op: 'save', name: 'Save' })
})

test('parses key aliases and modifiers', () => {
  assert.deepEqual(command('key cmd+shift+t'), { op: 'key', key: 't', mods: ['command', 'shift'] })
  assert.deepEqual(command('press ArrowLeft'), { op: 'key', key: 'left', mods: [] })
})

test('parses pointer commands with bounds', () => {
  assert.deepEqual(command('click 500 300 double'), { op: 'click', x: 500, y: 300, kind: 'double' })
  assert.deepEqual(command('drag 100 100 800 400'), { op: 'drag', from: { x: 100, y: 100 }, to: { x: 800, y: 400 } })
})

test('rejects arbitrary code and oversized input', () => {
  assert.throws(() => command('eval process.exit(1)'))
  assert.throws(() => command('x'.repeat(limits.line + 1)))
  assert.throws(() => command('scroll down 99'))
})

test('paste-json stays literal data', () => {
  const step = command('paste-json "line1\\nline2"')
  assert.equal(step.op, 'paste')
  assert.equal(step.text, 'line1\nline2')
})

test('rejects commands after end of burst', () => {
  assert.throws(() => parsePlan('find Save\ndone\nclick 1 1'))
  assert.equal(parsePlan('find Save\ndone').length, 2)
})
