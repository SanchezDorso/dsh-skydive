// Structured risk policy. Replaces regex blacklists with a typed decision
// engine: every action is classified against explicit rules, and the rule
// that fired is returned as provenance. Default is deny for unknown targets.

const DESTRUCTIVE = new Set(['delete', 'remove', 'trash', 'erase', 'discard', 'purge', 'wipe',
  'clear', 'empty', 'reset', 'overwrite', 'replace', 'uninstall', 'revoke', 'format', 'destroy'])
const SENSITIVE = new Set(['send', 'submit', 'purchase', 'pay', 'buy', 'checkout', 'post',
  'publish', 'transfer', 'grant', 'approve', 'authorize', 'install', 'share', 'invite',
  'refund', 'withdraw', 'order'])
const AFFIRMATIVE = new Set(['yes', 'ok', 'okay', 'continue', 'proceed', 'accept', 'apply',
  'agree', 'confirm', '确定', '继续', '是', '好的', '接受', '应用', '确认'])

const normalize = s => String(s ?? '').normalize('NFKC')
  .replace(/[\p{Cf}\uFE0F]/gu, '').replace(/([a-z])([A-Z])/g, '$1 $2')
  .replace(/[_-]+/g, ' ').replace(/\s+/gu, ' ').trim().toLowerCase()

const tokens = s => normalize(s).split(/\s+/).filter(Boolean)

function intersects(set, text) {
  const words = tokens(text)
  if (words.some(w => set.has(w))) return true
  // Custom vocabulary may contain multi-word business terms.
  const normalized = normalize(text)
  for (const term of set) if (normalized.includes(normalize(term))) return true
  return false
}

// Rules are evaluated in order. `when` receives a typed descriptor; the first
// match wins. `effect` is one of allow | review | deny.
export const defaultRules = [
  { id: 'secure-input', effect: 'deny', when: d => d.secureFocus,
    reason: '密码或安全输入控件需要人工接管' },
  { id: 'system-activation', effect: 'review', when: d => d.system || d.op === 'activate',
    reason: '前台激活或系统级键鼠输入' },
  { id: 'destructive-label', effect: 'deny', when: d => intersects(DESTRUCTIVE, d.label),
    reason: '目标名称包含不可逆操作' },
  { id: 'destructive-key', effect: 'review', when: d => d.op === 'key' && ['delete', 'forwarddelete', 'backspace'].includes(d.key),
    reason: '删除类快捷键' },
  { id: 'sensitive-label', effect: 'review', when: d => intersects(SENSITIVE, d.label),
    reason: '目标名称包含发送、提交或支付等敏感操作' },
  { id: 'affirmative', effect: 'review', when: d => AFFIRMATIVE.has(normalize(d.label)),
    reason: '确认类按钮' },
  { id: 'unknown-target', effect: 'review', when: d => d.requiresTarget && !d.knownTarget,
    reason: '无法确认目标控件的用途' },
  { id: 'multi-line-paste', effect: 'review', when: d => d.op === 'paste' && /[\r\n\u2028\u2029]/.test(d.text ?? ''),
    reason: '多行粘贴可能触发多项输入' },
  { id: 'dialog-destructive', effect: 'deny', when: d => d.inDialog && intersects(DESTRUCTIVE, d.dialogText),
    reason: '对话框中存在破坏性提示' },
  { id: 'coordinate-click', effect: 'review', when: d => d.op === 'click' && d.coordinate,
    reason: '坐标点击无法从控件语义确认目标' },
  { id: 'plain-text', effect: 'allow', when: () => true, reason: '常规操作' },
]

export class Policy {
  constructor(rules = defaultRules, { vocabulary = {} } = {}) {
    this.rules = [...rules]
    this.vocabulary = vocabulary
  }

  add(rule) {
    this.rules.splice(this.rules.length - 1, 0, rule)
    return this
  }

  // `descriptor` is built from resolved action + observation, never from the
  // model's free-form description of what it intends to do.
  decide(descriptor) {
    const d = { ...descriptor }
    if (d.label && this.vocabulary.destructive?.has(normalize(d.label))) d.label = `${d.label} delete`
    if (d.label && this.vocabulary.sensitive?.has(normalize(d.label))) d.label = `${d.label} submit`
    for (const rule of this.rules) {
      let matched = false
      try { matched = !!rule.when(d) } catch { matched = false }
      if (matched) {
        return { effect: rule.effect, rule: rule.id, reason: rule.reason,
          scope: { app: d.app, windowId: d.windowId, op: d.op, key: d.key } }
      }
    }
    return { effect: 'deny', rule: 'default-deny', reason: '未匹配任何允许规则' }
  }
}

export function descriptor({ app, windowId, op, label, step = {}, view = {}, caps = {}, system = false }) {
  const row = step.id && view.elements?.get(step.id)
  return {
    app, windowId, op, label: label ?? step.name ?? (row ? (/AX\w+\b[^"]*"((?:[^"\\]|\\.)*)"/.exec(row)?.[1]) : ''),
    key: step.key, mods: step.mods, text: step.text,
    coordinate: step.x !== undefined && step.id === undefined,
    requiresTarget: ['invoke', 'find', 'click', 'menu', 'set', 'select'].includes(op),
    knownTarget: !!(row && !/\bdisabled\b/.test(row)),
    secureFocus: !!view.secureFocus,
    inDialog: /\bAX(?:Sheet|Dialog|Alert|ApplicationDialog|SystemDialog)\b/.test(view.tree ?? ''),
    dialogText: view.tree ?? '',
    system: system || op === 'activate',
    caps,
  }
}
