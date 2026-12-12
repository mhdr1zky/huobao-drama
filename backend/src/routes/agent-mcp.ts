import { getConnInfo } from '@hono/node-server/conninfo'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { agentModeEnabled, agentModeSettings, authorizeAgent, setAgentMode } from '../mcp/connection.js'
import { agentTools, callAgentTool } from '../mcp/tools.js'
import { success } from '../utils/response.js'

const app = new Hono()
let restartHandler: (() => void) | null = null

export function setRestartHandler(handler: () => void) {
  restartHandler = handler
}

app.get('/status', c => success(c, { enabled: agentModeEnabled() }))

// The regular Huobao UI may be reachable over LAN. Pairing and bridge calls are local-only.
app.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store')
  const { address } = getConnInfo(c).remote
  const host = c.req.header('host') || ''
  const origin = c.req.header('origin')
  const isLocalHost = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i
  const localOrigin = !origin || /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(origin)
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address || '') ||
      !isLocalHost.test(host) || !localOrigin) {
    return c.json({ code: 403, message: 'Open Huobao on localhost to configure Mode Agent AI.' }, 403)
  }
  await next()
})

app.get('/settings', c => success(c, agentModeSettings()))

app.put('/settings', bodyLimit({ maxSize: 2048 }), async c => {
  if (c.req.header('x-huobao-mcp-settings') !== '1') return c.json({ code: 403, message: 'Local setup required.' }, 403)
  const input = z.strictObject({ enabled: z.boolean() }).safeParse(await c.req.json().catch(() => null))
  if (!input.success) return c.json({ code: 400, message: 'Specify whether Mode Agent AI is enabled.' }, 400)
  setAgentMode(input.data.enabled, Number(process.env.PORT || 5679))
  return success(c, agentModeSettings())
})

app.post('/restart', c => {
  if (c.req.header('x-huobao-mcp-settings') !== '1') return c.json({ code: 403, message: 'Local setup required.' }, 403)
  if (!restartHandler) return c.json({ code: 503, message: 'Server restart is unavailable in this runtime.' }, 503)
  restartHandler()
  return success(c, { restarting: true })
})

app.post('/bridge', async (c, next) => {
  if (c.req.header('origin') || !authorizeAgent(c.req.header('authorization'))) {
    return c.json({ code: 403, message: 'Huobao MCP is disabled or the local connection has expired.' }, 403)
  }
  await next()
}, bodyLimit({ maxSize: 8 * 1024 * 1024 }), async c => {
  const input = z.discriminatedUnion('method', [
    z.object({ method: z.literal('tools/list') }),
    z.object({ method: z.literal('tools/call'), params: z.object({ name: z.string().max(128), arguments: z.unknown().optional() }) }),
  ]).safeParse(await c.req.json().catch(() => null))
  if (!input.success) return c.json({ code: 400, message: 'Invalid MCP bridge request.' }, 400)
  if (input.data.method === 'tools/list') return c.json({ tools: agentTools })
  return c.json(await callAgentTool(input.data.params.name, input.data.params.arguments ?? {}))
})

export default app
