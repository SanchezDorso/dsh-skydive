// Backend abstraction: the engine never calls DSH APIs directly. A backend
// implements this contract, so the same engine can run on DSH, a test harness,
// or another host. This is the portability fix for hard DSH coupling.

export class Backend {
  get name() { throw Error('Not implemented') }

  async capabilities() { throw Error('Not implemented') }
  async listApps(_query) { throw Error('Not implemented') }
  async findApp(_selector) { throw Error('Not implemented') }
  async listWindows(_appHandle) { throw Error('Not implemented') }
  async getState(_request) { throw Error('Not implemented') }
  async screenshot(_request) { throw Error('Not implemented') }
  async dispatch(_method, _params) { throw Error('Not implemented') }
  async approve(_detail, _signal) { return false }
  streamPlan(_request, _signal) { throw Error('Not implemented') }
  async validate(_reference) { return false }
}

// Capability discovery: choose the best available transport.
export function hasBackend(ctx, exec) {
  return !!(ctx.tools?.get?.('cua', exec?.agent) || ctx.tools?.get?.('cua_run_code', exec?.agent))
}
