// Incremental observation with frame hashing and bounded AX trees.
// A frame is a hash of the semantic content; unchanged frames skip redundant
// tree/serialization work in the result payload.

import { createHash } from 'node:crypto'

export const treeLimits = Object.freeze({ maxElements: 1200, maxDepth: 32 })
export const expandedLimits = Object.freeze({ maxElements: 4000, maxDepth: 48 })

const secure = /AXSecureTextField|AXSecureInput|password(?:field| edit)|密码框/i
const actionable = /^\s*-?\s*\[([\w.:-]+)\]\s+/

export function indexRows(visible) {
  const elements = new Map()
  for (const row of visible) {
    const id = actionable.exec(row)?.[1]
    if (id) elements.set(id, elements.has(id) ? null : row)
  }
  return elements
}

export function summarize(state, image) {
  const rows = (state.tree ?? '').split('\n')
  const visible = rows.filter(row => !secure.test(row))
  const tree = visible.join('\n')
  const material = [state.appHandle, state.windowId, state.focusedWindowId,
    state.bounds, state.truncated, state.hasUnreadableElements, tree,
    image?.attachment?.attachmentId ?? image?.attachmentId]
  const frame = createHash('sha256').update(JSON.stringify(material)).digest('hex').slice(0, 24)
  return {
    frame, tree, elements: indexRows(visible), image,
    bounds: state.windows?.find(w => w.windowId === state.windowId)?.bounds,
    at: performance.now(), time: Date.now(), snapshotId: state.snapshotId,
    focused: state.focusedWindowId,
    secureFocus: rows.some(row => secure.test(row) && /\bfocused\b/.test(row)),
    incomplete: Boolean(state.truncated || state.hasUnreadableElements),
  }
}

// Return only the delta for the model, but keep the full tree for resolution.
export function deltaView(current, prior, { maxChars = 12000 } = {}) {
  const result = { frame: current.frame, capturedAt: current.time, incomplete: current.incomplete }
  if (prior && prior.frame === current.frame) return { ...result, changed: false }
  if (prior) result.changed = true
  const rows = current.tree.split('\n')
  const before = new Set((prior?.tree ?? '').split('\n'))
  const filtered = prior ? rows.filter(row => !before.has(row)) : rows
  const tree = filtered.join('\n')
  result.tree = tree.length > maxChars ? tree.slice(0, maxChars) : tree
  if (tree.length > maxChars) result.incomplete = true
  if (current.image) result.image = current.image
  return result
}

// Decide whether a screenshot is genuinely needed for planning.
export function needsPixels(state) {
  if (secure.test(state.tree ?? '')) return false
  if (state.truncated || state.hasUnreadableElements) return true
  const title = /\bAXWindow\b[^"\n]*("(?:[^"\\]|\\.)*")/.exec(state.tree ?? '')?.[1]
  let hasContent = false
  for (const row of (state.tree ?? '').split('\n')) {
    if (/\bAXCanvas\b/.test(row)) return true
    if (/\bsubrole=AX(?:Close|FullScreen|Zoom|Minimize)Button\b/.test(row)) continue
    if (title && /\bAXStaticText\b/.test(row) && row.includes(title)) continue
    if (/\bAX(?:Button|TextField|TextArea|ComboBox|CheckBox|RadioButton|Slider|Cell|Link|PopUpButton|MenuButton|Row|List|TabGroup|Switch|Stepper|SearchField)\b/.test(row) ||
        /\bAX(?:Heading|StaticText)\b.*"[^"]+"/.test(row)) hasContent = true
  }
  return !hasContent
}

export class Surface {
  constructor({ read, image, signal, metrics, args }) {
    Object.assign(this, { read, image, signal, metrics, args })
    this.view = null
    this.cache = new Map()
  }

  async observe({ force = false, wantImage = false } = {}) {
    const key = `${this.args.app}|${this.args.windowId ?? ''}`
    if (!force && this.view && performance.now() - this.view.at < 60) return this.view
    const state = await this.read({ ...this.args, ...(this.expanded ? expandedLimits : treeLimits) })
    if (state.truncated && !this.expanded) {
      this.expanded = true
      const bigger = await this.read({ ...this.args, ...expandedLimits })
      this.view = summarize(bigger, undefined)
    } else {
      let img
      if (wantImage || this.args.vision || this.args.screenOnly || (this.autoVision && needsPixels(state))) {
        img = await this.image()
      }
      this.view = summarize(state, img)
    }
    this.cache.set(key, this.view)
    return this.view
  }

  // Overlap observation with other work: start the read, return a promise.
  prefetch(opts = {}) {
    return this.observe(opts).catch(() => null)
  }
}
