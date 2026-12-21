// Stable control identity: replaces fragile per-snapshot numeric IDs.
// A control is addressed by a composite semantic key that survives re-reads.

import { createHash } from 'node:crypto'

const normalize = text => String(text ?? '')
  .normalize('NFKC')
  .replace(/[\p{Cf}\uFE0F]/gu, '')
  .replace(/[_-]+/g, ' ')
  .replace(/\s+/gu, ' ')
  .trim()
  .toLowerCase()

export function stableId(row, path = []) {
  const id = /^\s*-?\s*\[([\w.:-]+)\]/.exec(row)?.[1] ?? ''
  const role = /\bAX([A-Za-z]+)\b/.exec(row)?.[1] ?? ''
  const title = /"((?:[^"\\]|\\.)*)"/.exec(row)?.[1] ?? ''
  const suffix = /\bsubrole=AX(\w+)/.exec(row)?.[1] ?? ''
  const material = [normalize(title), role, suffix, ...path.map(normalize)]
  const digest = createHash('sha256').update(JSON.stringify(material)).digest('hex').slice(0, 12)
  return `${id}:${role || '?'}:${digest}`
}

// Resolve a stable reference against a fresh tree. Falls back to exact title
// then unique role+title. Never guesses on ambiguity or disabled controls.
export function resolveStable(ref, view) {
  if (!ref) return
  const { role, title, path, fallbackId } = ref
  // A numeric id is only valid within the exact frame it came from.
  if (ref.frame === view.frame && fallbackId && view.elements?.has(fallbackId)) {
    const sameFrameRow = view.elements.get(fallbackId)
    if (sameFrameRow && !/\bdisabled\b/.test(sameFrameRow)) {
      return { id: fallbackId, row: sameFrameRow, confidence: 'frame' }
    }
  }
  const candidates = [...(view.elements ?? new Map())].filter(([, row]) => {
    if (!row || /\bdisabled\b/.test(row)) return false
    if (role && !new RegExp(`\\bAX${role}\\b`).test(row)) return false
    if (title && normalize(title) !== normalize(extractTitle(row))) return false
    if (path?.length) {
      const actual = extractPath(row)
      if (!path.every((part, i) => normalize(part) === normalize(actual[i]))) return false
    }
    return true
  })
  if (candidates.length === 1) return { id: candidates[0][0], row: candidates[0][1], confidence: 'stable' }
  if (candidates.length > 1) return { ambiguous: candidates.length }
}

export function extractTitle(row) {
  return /"((?:[^"\\]|\\.)*)"/.exec(row ?? '')?.[1] ?? ''
}

export function extractPath(row) {
  return [...String(row ?? '').matchAll(/path="([^"]*)"/g)].map(m => m[1])
}

export function makeRef(step, view) {
  const row = view.elements?.get(step.id)
  if (!row) return
  const role = /\bAX([A-Za-z]+)\b/.exec(row)?.[1]
  return {
    role,
    title: step.name ?? extractTitle(row),
    path: extractPath(row),
    fallbackId: step.id,
    frame: view.frame,
    stable: stableId(row, extractPath(row)),
  }
}

export function refExpired(ref, view) {
  return !ref || !view || ref.frame !== view.frame
}
