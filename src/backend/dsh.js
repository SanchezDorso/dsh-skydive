// DSH adapter: translates the generic backend contract to DSH tools.
// Only this file knows about DSH's `cua` / `cua_run_code` / `llm` APIs.

import { Backend } from './interface.js'
import { SkydiveError, codes } from '../core/errors.js'

const literal = value => 'JSON.parse(' + JSON.stringify(JSON.stringify(value)) + ')'

export class DshBackend extends Backend {
  constructor(ctx, exec, { program = false, route } = {}) {
    super()
    this.ctx = ctx
    this.exec = exec
    this.program = program
    this.route = route
    this._transport = null
  }

  get name() { return this.program ? 'dsh-program' : 'dsh' }

  get transport() {
    if (this._transport) return this._transport
    const has = name => {
      const entry = this.ctx.tools?.get?.(name, this.exec.agent)
      return entry && (!this.exec.toolStep || this.exec.toolStep.declares(entry))
    }
    this._transport = has('cua') ? 'cua' : has('cua_run_code') ? 'cua_run_code' : null
    if (!this._transport) throw new SkydiveError(codes.CUA_MISSING, 'Computer Use is unavailable')
    return this._transport
  }

  async call(method, params, signal) {
    signal?.throwIfAborted()
    const args = { method, params }
    if (this.transport === 'cua') {
      const batch = await this.ctx.tools.execute({ agent: this.exec.agent, toolStep: this.exec.toolStep,
        signal, calls: [{ type: 'tool-call', name: 'cua', id: 'sky-' + Math.random().toString(36).slice(2),
          arguments: JSON.stringify(args) }] })
      for (const message of batch.additionalContexts) this.exec.deferContext(message)
      if (batch.concluded) this.exec.concludeTurn()
      const result = batch.results[0]?.result
      if (!result || result.isError) throw Error(result?.error?.message ?? 'No response from DSH')
      return this.transport === 'cua' && method === 'screenshot' ? this.imageFrom(result) : result.value ?? result
    }
    const code = method === 'screenshot'
      ? 'inspect(await tools.cua(' + literal(args) + '))'
      : 'inspect(JSON.stringify(await tools.cua(' + literal(args) + ')))'
    const batch = await this.ctx.tools.execute({ agent: this.exec.agent, toolStep: this.exec.toolStep,
      signal, calls: [{ type: 'tool-call', name: 'run_code', id: 'sky-' + Math.random().toString(36).slice(2),
        arguments: JSON.stringify({ code, description: 'Skydive · ' + method }) }] })
    const result = batch.results[0]?.result
    if (!result || result.isError) throw Error(result?.error?.message ?? 'No response from DSH')
    if (method === 'screenshot') return this.imageFrom(result)
    try { return JSON.parse((result.value?.logs ?? []).join('')) } catch { throw Error('Invalid CUA program output') }
  }

  imageFrom(result) {
    const block = (result.content ?? []).find(item => item.type === 'image')
    if (!block?.attachment?.attachmentId) throw Error('No screenshot attachment from DSH')
    return block
  }

  async capabilities() { return this.call('getCapabilities', {}, this.exec.signal) }
  async listApps(query) { return this.call(query ? 'findApps' : 'listApps', query ? { query } : {}, this.exec.signal) }
  async findApp(selector) { return this.call('getApp', { selector }, this.exec.signal) }
  async listWindows(appHandle) { return this.call('listWindows', { appHandle }, this.exec.signal) }
  async getState(request) { return this.call('getState', request, this.exec.signal) }
  async screenshot(request) { return this.call('screenshot', request, this.exec.signal) }
  async dispatch(method, params) { return this.call(method, params, this.exec.signal) }

  async approve(detail, signal) {
    const id = 'skydive-' + Math.random().toString(36).slice(2)
    const reply = await this.ctx.get('userQuestions')?.ask({
      agent: this.exec.agent, signal,
      questions: [{ id, question: detail.question, detail: JSON.stringify(detail),
        options: [{ label: 'Deny' }, { label: 'Allow once' }],
        intent: { kind: 'approval', approve: 'Allow once', reject: 'Deny',
          subject: { name: detail.app } } }],
    })
    const row = reply?.answers?.[0]
    return row?.selected?.[0] === 'Allow once' && row.id === id
  }

  async *streamPlan(request, signal) {
    const llm = this.ctx.get('llm')
    const selected = this.route ?? this.exec.agent?.model?.current()
    if (!llm || !selected) throw Error('Select a DSH model or provide an explicit plan')
    yield* llm.stream({
      provider: selected.provider, model: selected.model,
      maxTokens: 1024,
      ...(selected.reasoningEffort && { reasoningEffort: selected.reasoningEffort }),
      messages: [{ role: 'user', content: JSON.stringify(request) }],
      system: request.system, sessionId: this.exec.agent.session.id, signal,
    })
  }
}
