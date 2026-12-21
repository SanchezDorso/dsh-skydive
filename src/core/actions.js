// Resolve a validated command into a backend dispatch call. Pure translation:
// no side effects, no policy decisions here.

const scope = target => ({ appHandle: target.appHandle, windowId: target.windowId })

export function describe(row) {
  const role = /\bAX(\w+)\b/.exec(row ?? '')?.[1] ?? ''
  const name = /"((?:[^"\\]|\\.)*)"/.exec(row ?? '')?.[1] ?? ''
  return { role, name }
}

export function resolveAction(step, view, target, mode, caps) {
  const { appHandle, windowId } = target
  const base = scope(target)
  // Resolve a label to a control id when a named command has no explicit id.
  let resolved = step
  const nameHint = resolved.name ?? (['find', 'menu'].includes(resolved.op) ? resolved.text : undefined)
  if (!resolved.id && nameHint && view.elements) {
    const needle = nameHint.toLowerCase()
    let exactMatch, partialMatch
    for (const [id, candidate] of view.elements) {
      if (!candidate || /\bdisabled\b/.test(candidate)) continue
      const title = (/AX\w+\b[^"]*"((?:[^"\\]|\\.)*)"/.exec(candidate)?.[1] ?? '').toLowerCase()
      if (title === needle && !exactMatch) exactMatch = id
      else if (title.includes(needle) && !partialMatch) partialMatch = id
    }
    const found = exactMatch ?? partialMatch
    if (found) resolved = { ...resolved, id: found }
  }
  const row = resolved.id ? view.elements?.get(resolved.id) : undefined
  const element = { snapshotId: view.snapshotId, elementId: resolved.id }
  const point = { x: resolved.x, y: resolved.y, relative: true }
  let method, params, label = row ? (/AX\w+\b[^"]*"((?:[^"\\]|\\.)*)"/.exec(row)?.[1]) : undefined

  switch (resolved.op) {
    case 'fill': case 'check': case 'uncheck': {
      if (!resolved.id) throw Error('Cannot resolve control: ' + resolved.name)
      method = 'setValue'
      const desired = resolved.op === 'fill' ? resolved.text
        : resolved.op === 'check' ? '1' : '0'
      params = { ...element, value: desired }
      label = resolved.name
      break
    }
    case 'invoke': case 'menu': case 'find':
      if (!resolved.id) throw Error('Cannot resolve control: ' + (resolved.text ?? resolved.name))
      method = 'invoke'; params = element; break
    case 'save':
      if (!resolved.id) throw Error('Cannot resolve control: ' + resolved.name)
      method = 'invoke'; params = element; label = resolved.name; break
    case 'click':
      method = 'click'
      params = { ...(row ? element : point), ...(resolved.kind === 'double' && { clickCount: 2 }),
        ...(resolved.kind === 'right' && { mouseButton: 'right' }) }
      break
    case 'hold': method = 'click'; params = { ...point, holdMs: resolved.ms }; break
    case 'move': method = 'mouseMove'; params = point; break
    case 'drag': method = 'drag'; params = { fromX: resolved.from.x, fromY: resolved.from.y,
      toX: resolved.to.x, toY: resolved.to.y, relative: true }; break
    case 'scroll': method = 'scroll'; params = { ...point, deltaLinesX: resolved.dx, deltaLinesY: resolved.dy }; break
    case 'set': method = 'setValue'; params = { ...element, value: resolved.text }; break
    case 'select': method = 'selectText'; params = { ...element, text: resolved.text }; break
    case 'show': method = 'show'; params = {}; break
    case 'activate':
      if (mode === 'background') throw Error('Activation requires drive mode')
      method = 'activate'; params = {}; break
    case 'type': case 'key': case 'paste': {
      if (!view.snapshotId) throw Error('Keyboard input needs accessibility focus')
      if (view.secureFocus) throw Error('Secure input requires manual takeover')
      if (!caps?.keyboard?.includes('window')) {
        if (!caps?.keyboard?.includes('app') || view.focused !== windowId) {
          throw Error('Target is not the focused window of the application')
        }
      }
      method = { type: 'typeText', key: 'pressKey', paste: 'paste' }[resolved.op]
      params = resolved.op === 'key' ? { key: resolved.key, modifiers: resolved.mods } : { text: resolved.text }
      break
    }
    case 'replace-lines': case 'replace-document':
      method = 'paste'; params = { text: resolved.changes.map(([, value]) => value).join('\n') }; break
    case 'expect': case 'wait': case 'observe': case 'watch':
      method = 'show'; params = {}; break
    default: throw Error('Unsupported action: ' + step.op)
  }

  const system = mode === 'drive' && ['pressKey', 'click', 'mouseMove', 'drag'].includes(method)
  if (system && !caps?.systemInput) throw Error('System input is disabled')
  if (!caps?.methods?.includes(method)) throw Error('Unavailable operation: ' + method)

  return { method, params: { ...base, ...params, ...(system && { useSystemInput: true }) },
    label, system, description: resolved.op }
}
