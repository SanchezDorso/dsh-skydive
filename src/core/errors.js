// Typed failures. The transport layer uses `code` to decide whether a
// failure blocks the whole turn or can be reported per action.

export class SkydiveError extends Error {
  constructor(code, message, detail = {}) {
    super(message)
    this.name = 'SkydiveError'
    this.code = code
    Object.assign(this, detail)
  }
}

export const codes = {
  CUA_MISSING: 'CUA_MISSING',
  DESKTOP_LOCKED: 'DESKTOP_LOCKED',
  ACCESS_DENIED: 'ACCESS_DENIED',
  CHECK_FAILED: 'CHECK_FAILED',
  INVALID_PLAN: 'INVALID_PLAN',
  PLAN_TOO_LONG: 'PLAN_TOO_LONG',
  TARGET_AMBIGUOUS: 'TARGET_AMBIGUOUS',
  STALE_TARGET: 'STALE_TARGET',
  UNVERIFIED: 'UNVERIFIED',
  POLICY_DENIED: 'POLICY_DENIED',
  APPROVAL_REQUIRED: 'APPROVAL_REQUIRED',
  TIMEOUT: 'TIMEOUT',
  NO_PROGRESS: 'NO_PROGRESS',
  REPEAT_BLOCKED: 'REPEAT_BLOCKED',
  CANCELLED: 'CANCELLED',
  BACKEND: 'BACKEND',
}

const stopMessages = {
  [codes.CUA_MISSING]: '当前会话没有可用的电脑操作工具。请检查 DSH 的 Computer Use 配置，不要改用脚本或终端。',
  [codes.DESKTOP_LOCKED]: '桌面处于锁定状态，无法可靠观察窗口。请解锁后重试。',
  [codes.ACCESS_DENIED]: '操作未获授权。请勿重试或绕过授权。',
  [codes.CHECK_FAILED]: '无法确认电脑操作可用。请检查系统权限与 DSH 配置。',
  [codes.POLICY_DENIED]: '该操作被安全策略拒绝。本轮不再执行其他输入。',
}

export function stopReason(error) {
  if (!error) return
  if (error.code === codes.CUA_MISSING) return codes.CUA_MISSING
  if (error.code === codes.POLICY_DENIED) return codes.POLICY_DENIED
  const message = error.message ?? String(error)
  if (/unlocked desktop|SESSION_LOCKED/i.test(message)) return codes.DESKTOP_LOCKED
  if (/approval denied|APP_ACCESS_(?:DENIED|REQUIRED|REVOKED)/i.test(message)) return codes.ACCESS_DENIED
  if (/CUA_CAPABILITY_CHECK_FAILED|UNKNOWN_TOOL|NATIVE_(?:CLOSED|DISPOSED|EOF|EXITED)/i.test(message)) return codes.CHECK_FAILED
}

export function stopGuidance(reason) {
  return stopMessages[reason] ?? '电脑操作已停止，任务未确认完成。本轮禁止改用终端、脚本或直接读写应用数据。'
}
