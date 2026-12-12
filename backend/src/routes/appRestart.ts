import { randomUUID } from 'node:crypto'
import { renameSync, rmSync, writeFileSync } from 'node:fs'
import { getConnInfo } from '@hono/node-server/conninfo'
import { Hono } from 'hono'
import { success } from '../utils/response.js'

const app = new Hono()
const restartFile = process.env.HUOBAO_RESTART_FILE
const generation = process.env.HUOBAO_RESTART_GENERATION
let pendingGeneration: string | undefined

app.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store')
  const { address } = getConnInfo(c).remote
  const host = c.req.header('host')?.toLowerCase()
  const origin = c.req.header('origin')
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address || '') ||
      !host || !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host) ||
      (origin && origin !== `http://${host}` && origin !== `https://${host}`)) {
    return c.json({ code: 403, message: 'Open Huobao on localhost to restart the application.' }, 403)
  }
  await next()
})

app.get('/', c => {
  const available = Boolean(restartFile && generation && c.req.header('x-huobao-frontend-generation') === generation)
  return success(c, { available, generation })
})

app.post('/', c => {
  if (c.req.header('x-huobao-restart') !== '1') {
    return c.json({ code: 403, message: 'Local restart header required.' }, 403)
  }
  if (!restartFile || !generation || c.req.header('x-huobao-frontend-generation') !== generation) {
    return c.json({ code: 503, message: 'Restart requires both services to be managed by the launcher.' }, 503)
  }
  if (pendingGeneration) return success(c, { generation: pendingGeneration })

  const nextGeneration = randomUUID()
  const temporary = `${restartFile}.${nextGeneration}.tmp`
  try {
    // Publish the same request to both supervisors, with time for the HTTP reply to reach the browser.
    writeFileSync(temporary, JSON.stringify({ generation: nextGeneration, restartAt: Date.now() + 750 }), { flag: 'wx', mode: 0o600 })
    renameSync(temporary, restartFile)
  } finally {
    rmSync(temporary, { force: true })
  }
  pendingGeneration = nextGeneration
  return success(c, { generation: nextGeneration })
})

export default app
