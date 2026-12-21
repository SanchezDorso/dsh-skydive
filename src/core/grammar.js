// Closed, bounded command language. All user/model strings remain data;
// nothing here can execute arbitrary code.

export const limits = Object.freeze({ lines: 32, line: 4096, total: 16384, parallel: 6 })

const mods = new Map(Object.entries({
  cmd: 'command', command: 'command', ctrl: 'control', control: 'control',
  alt: 'option', option: 'option', shift: 'shift', win: 'win', fn: 'fn',
}))

const keyNames = /^(?:[a-z0-9._,;\-=/\[\]]|f(?:[1-9]|1[0-9]|20)|enter|return|tab|space|esc|escape|backspace|delete|forwarddelete|up|down|left|right|home|end|pageup|pagedown)$/

export function command(line) {
  if (typeof line !== 'string' || !line.trim() || line.length > limits.line ||
      /[\x00-\x1f\x7f\u2028\u2029]/.test(line)) throw Error('Invalid command line')
  const [raw, ...args] = line.trimStart().split(' ')
  const lower = raw.toLowerCase()
  let op = ['press', 'presskey'].includes(lower) ? 'key' : raw
  if (op === 'key' && raw !== 'key' && !args.length) args.push(raw)
  const invalid = () => { throw Error('Invalid command or arguments') }
  const count = (...sizes) => { if (!sizes.includes(args.length)) invalid() }
  const int = (s, max, min = 0) => {
    if (!/^\d{1,6}$/.test(s) || +s < min || +s > max) invalid()
    return +s
  }
  const id = () => {
    const bracket = /^\[([\w.:-]{1,96})\]$/.exec(args[0] ?? '')
    const value = bracket ? bracket[1] : args[0]
    if (!value || !/^[\w.:-]{1,96}$/.test(value)) invalid()
    return value
  }
  const text = (start = 0) => {
    const value = args.slice(start).join(' ')
    if (!value.length) invalid()
    return value
  }
  const point = (i = 0) => ({ x: int(args[i], 999), y: int(args[i + 1], 999) })

  switch (op) {
    case 'invoke': case 'click': {
      if (args.length === 1) return { op, id: id() }
      if (op !== 'click') invalid()
      count(2, 3)
      if (args.length === 3 && !['double', 'right'].includes(args[2])) invalid()
      return { op, ...point(), kind: args[2] ?? 'left' }
    }
    case 'hold': count(3); return { op, ...point(), ms: int(args[2], 2000, 1) }
    case 'move': count(2); return { op, ...point() }
    case 'drag': count(4); return { op, from: point(), to: point(2) }
    case 'scroll': {
      count(2, 4)
      const dir = args[0]
      if (!['up', 'down', 'left', 'right'].includes(dir)) invalid()
      const n = int(args[1], 10, 1)
      return { op, ...(args.length === 2 ? { x: 500, y: 500 } : point(2)),
        dx: dir === 'left' ? n : dir === 'right' ? -n : 0,
        dy: dir === 'up' ? n : dir === 'down' ? -n : 0 }
    }
    case 'key': {
      count(1)
      const parts = args[0].toLowerCase().split('+')
      const aliases = { arrowleft: 'left', arrowright: 'right', arrowup: 'up', arrowdown: 'down' }
      const name = parts.pop()
      const normalized = aliases[name] ?? name
      const modifiers = parts.map(k => mods.get(k))
      if (modifiers.includes(undefined) || new Set(modifiers).size !== modifiers.length ||
          !keyNames.test(normalized)) invalid()
      return { op, key: normalized, mods: modifiers }
    }
    case 'type': case 'paste': return { op, text: text() }
    case 'paste-json': {
      let value
      try { value = JSON.parse(text()) } catch { invalid() }
      if (typeof value !== 'string' || !value.length) invalid()
      return { op: 'paste', text: value }
    }
    case 'replace-lines': case 'replace-document': {
      let changes
      try { changes = JSON.parse(text()) } catch { invalid() }
      if (!Array.isArray(changes) || changes.length < 1 || changes.length > limits.lines ||
          changes.some(p => !Array.isArray(p) || p.length !== 2 ||
            p.some(s => typeof s !== 'string' || !s || /[\x00-\x1f\x7f]/.test(s)))) invalid()
      return { op, changes }
    }
    case 'set': case 'select': return { op, id: id(), text: text(1) }
    case 'expect': case 'find': case 'menu': {
      const value = text().trim()
      if (!value) invalid()
      return { op, text: value }
    }
    case 'submit': return { op: 'save', name: text().trim() }
    case 'check': case 'uncheck': return { op, name: text().trim() }
    case 'fill': {
      const value = text()
      const i = value.indexOf(' = ')
      if (i <= 0 || !value.slice(0, i).trim() || i + 3 === value.length) invalid()
      return { op, name: value.slice(0, i).trim(), text: value.slice(i + 3) }
    }
    case 'wait': count(1); return { op, ms: int(args[0], 2000, 1) }
    case 'show': case 'activate': case 'done': case 'refresh': case 'request-image':
      count(0); return { op }
    case 'parallel': {
      // Group marker: following indented commands may run concurrently.
      if (args.length) invalid()
      return { op: 'parallel-barrier' }
    }
    case 'barrier': count(0); return { op: 'barrier' }
    default: invalid()
  }
}

export function parsePlan(input) {
  if (typeof input !== 'string' || input.length > limits.total) throw Error('Invalid plan length')
  const lines = input.split(/\r?\n/u).filter(s => s.trim())
  if (!lines.length || lines.length > limits.lines) throw Error('Expected 1..32 commands')
  const steps = lines.map(line => command(line))
  const ends = steps.map((s, i) => (s.op === 'done' || s.op === 'refresh') ? i : -1).filter(i => i >= 0)
  if (ends.length && ends[0] !== steps.length - 1) throw Error('Commands after end of burst')
  return steps
}

export const isEnd = step => step.op === 'done' || step.op === 'refresh'
