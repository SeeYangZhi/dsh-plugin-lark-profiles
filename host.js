/**
 * Host half of the Lark profiles bundle: two authenticated routes the settings
 * page calls to list lark-cli profiles and to choose the default.
 *
 * They are exact routes on the shared `/api` channel. Connection applies its
 * Host/Origin checks and browser authentication before they run and answers
 * 403 to every non-owner Peer, and the page reaches them through the same
 * carrier as every other Host call.
 */
import { LarkCliError, listProfiles, useProfile } from './lark-cli.js'

/** Route prefix shared with client.js (`/api` + the endpoint it calls). */
const PREFIX = '/api/lark-profiles'

export const inject = ['connection']

/** Answer one Connection RPC envelope with a result for the same `rpcId`. */
function respond(rpcId, result) {
  return Response.json({ type: 'server-response', rpcId, result })
}

function failure(code, message) {
  return { ok: false, error: { code, message, details: {} } }
}

/**
 * Wrap one operation as a route handler speaking the Connection RPC envelope,
 * so the page calls it with `ctx.connection.rpc.call`.
 * @param endpoint - endpoint name below the prefix, echoed in the envelope.
 * @param operation - receives the request payload and its cancellation signal.
 */
function route(endpoint, operation) {
  return {
    path: `${PREFIX}/${endpoint}`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body
      try {
        body = await request.json()
      } catch {
        return new Response('body is not JSON', { status: 400 })
      }
      if (body?.type !== 'client-request' || typeof body.rpcId !== 'string') {
        return new Response('invalid client-request message', { status: 400 })
      }
      try {
        return respond(body.rpcId, { ok: true, value: { profiles: await operation(body.payload, request.signal) } })
      } catch (error) {
        if (error instanceof LarkCliError) return respond(body.rpcId, failure(error.code, error.message))
        return respond(body.rpcId, failure('lark-profiles/internal', error instanceof Error ? error.message : String(error)))
      }
    },
  }
}

export function apply(ctx) {
  const routes = [
    route('list', (_payload, signal) => listProfiles(signal)),
    route('use', (payload, signal) => useProfile(payload?.name, signal)),
  ]
  for (const entry of routes) {
    // Keep the disposer in this plugin's own effect so unloading it removes the route.
    ctx.effect(() => ctx.connection.fetch.register(entry), `lark-profiles: ${entry.path} route`)
  }
}
