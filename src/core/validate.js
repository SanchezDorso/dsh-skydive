const ops = ['status', 'apps', 'windows', 'observe', 'watch', 'act', 'apply', 'task', 'history', 'stop']
const modes = ['preview', 'guide', 'background', 'drive']
const fields = ['op', 'app', 'windowId', 'mode', 'plan', 'goal', 'until', 'frame', 'query',
  'vision', 'screenOnly', 'rounds', 'timeoutMs', 'reuseMs', 'validator', 'table']

export function validate(args) {
  if (!args || !ops.includes(args.op) || Object.keys(args).some(k => !fields.includes(k))) {
    throw Error('Invalid operation or unknown parameter')
  }
  for (const key of ['app', 'windowId', 'goal', 'until', 'frame', 'query']) {
    const value = args[key]
    if (value !== undefined && (typeof value !== 'string' || !value.trim() || value.length > 2048 || value.includes('\0'))) {
      throw Error('Invalid ' + key)
    }
  }
  if (!['status', 'stop', 'history', 'apps'].includes(args.op) && !args.app) throw Error('An app is required')
  if (args.mode !== undefined && !modes.includes(args.mode)) throw Error('Invalid mode')
  if (args.vision !== undefined && typeof args.vision !== 'boolean') throw Error('Invalid vision flag')
  if (args.screenOnly !== undefined && typeof args.screenOnly !== 'boolean') throw Error('Invalid screenOnly flag')
  if (args.screenOnly && (args.until || args.query)) throw Error('Screen-only observations cannot match AX text')
  if (args.rounds !== undefined && (!Number.isInteger(args.rounds) || args.rounds < 1 || args.rounds > 12)) throw Error('Invalid rounds')
  if (args.timeoutMs !== undefined && (!Number.isInteger(args.timeoutMs) || args.timeoutMs < 1 || args.timeoutMs > 15000)) throw Error('Invalid timeoutMs')
  if (args.reuseMs !== undefined && (!Number.isInteger(args.reuseMs) || args.reuseMs < 1 || args.reuseMs > 500)) throw Error('Invalid reuseMs')
  if ((args.op === 'task') !== (args.goal !== undefined)) throw Error('Only task requires goal')
  if ((args.op === 'act') !== (args.plan !== undefined)) throw Error('act requires plan')
  if (args.validator !== undefined && typeof args.validator !== 'string') throw Error('Invalid validator reference')
}
