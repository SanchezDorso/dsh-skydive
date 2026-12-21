// Target selection. Runs inside the engine, backend-agnostic.

export async function connect(args, backend, signal, stats) {
  const caps = await backend.capabilities()
  if (caps?.sessionLocked !== false) throw Error('An unlocked desktop is required')
  if (caps.permissions?.accessibility === false) throw Error('CUA_CAPABILITY_CHECK_FAILED')
  if (args.op === 'status') return { caps }
  if (args.op === 'apps') return { apps: await backend.listApps(args.query) }

  let appHandle = args.retained
  if (appHandle == null) {
    const app = await backend.findApp(args.app)
    appHandle = app.appHandle
  }
  if (!appHandle) throw Error('Application access unavailable')
  const windows = await backend.listWindows(appHandle)
  stats.calls = (stats.calls ?? 0) + 1
  const visible = windows.filter(w => w.isOnScreen)
  if (args.op === 'windows' || visible.length !== 1) {
    return { appHandle, windows, caps }
  }
  let windowId = args.windowId
  if (!windowId) windowId = visible[0].windowId
  if (!visible.some(w => w.windowId === windowId)) return { appHandle, windows, caps }
  return { appHandle, windowId, caps }
}
