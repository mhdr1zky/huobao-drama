import './utils/crash-log.js'
import { createAdaptorServer } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { isAllowedLanOrigin } from './utils/lan-info.js'

import dramas from './routes/dramas.js'
import episodes from './routes/episodes.js'
import storyboards from './routes/storyboards.js'
import scenes from './routes/scenes.js'
import characters from './routes/characters.js'
import tasks from './routes/tasks.js'
import upload from './routes/upload.js'
import aiConfigs, { aiProviders } from './routes/aiConfigs.js'
import stylePresets from './routes/stylePresets.js'
import prompts from './routes/prompts.js'
import agent from './routes/agent.js'
import agentMcp, { setRestartHandler } from './routes/agent-mcp.js'
import appRestart from './routes/appRestart.js'
import { agentModeEnabled, writeAgentConnection } from './mcp/connection.js'
import merge from './routes/merge.js'
import skills from './routes/skills.js'
import props from './routes/props.js'
import settings from './routes/settings.js'
import storage from './routes/storage.js'
import serverUpdate from './routes/serverUpdate.js'
import blender from './routes/blender.js'
import { requestLogger, errorHandler } from './middleware/logger.js'
import { resumeInterruptedTasks } from './services/generation.js'
import { failInterruptedMerges } from './services/ffmpeg-merge.js'
import { DATA_ROOT } from './utils/paths.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(__dirname, '../..')

const app = new Hono()

// Middleware
app.use('*', cors({
  origin: (origin) => (!origin || isAllowedLanOrigin(origin) ? origin || '*' : ''),
  credentials: true,
}))
app.use('*', requestLogger)
app.use('*', errorHandler)

// Health check（version 供部署巡检/更新检查核对当前运行版本）
app.get('/api/v1/health', (c) => c.json({
  status: 'ok',
  version: process.env.HUOBAO_VERSION || undefined,
  timestamp: new Date().toISOString(),
}))

// API routes
const api = new Hono()
api.route('/dramas', dramas)
api.route('/episodes', episodes)
api.route('/storyboards', storyboards)
api.route('/scenes', scenes)
api.route('/characters', characters)
api.route('/tasks', tasks)
api.route('/upload', upload)
api.route('/ai-configs', aiConfigs)
api.route('/ai-providers', aiProviders)
api.route('/style-presets', stylePresets)
api.route('/prompts', prompts)
api.route('/agent', agent)
api.route('/agent-mcp', agentMcp)
api.route('/app-restart', appRestart)
api.route('/merge', merge)
api.route('/skills', skills)
api.route('/props', props)
api.route('/storage', storage)
api.route('/settings', settings)
api.route('/server-update', serverUpdate)
api.route('/blender', blender)

app.route('/api/v1', api)

// Serve static files (storage)
// 生成的图片/视频按 uuid 命名、内容不变，标记为 immutable 让浏览器长缓存
app.use('/static/*', async (c, next) => {
  await next()
  if (c.res.ok) c.header('Cache-Control', 'public, max-age=31536000, immutable')
})
app.use('/static/*', serveStatic({ root: DATA_ROOT }))

// Serve frontend (production build) — 桌面版由主进程注入 FRONTEND_DIST（resources/frontend）
const nuxtOutputPublic = path.join(projectRoot, 'frontend', '.output', 'public')
const distPath = process.env.FRONTEND_DIST
  || (fs.existsSync(path.join(nuxtOutputPublic, 'index.html')) ? nuxtOutputPublic : path.join(projectRoot, 'frontend', 'dist'))
app.use('*', serveStatic({ root: distPath }))
app.get('*', serveStatic({ root: distPath, path: 'index.html' }))

const port = Number(process.env.PORT || 5679)
let ready = false
const server = createAdaptorServer({
  fetch: (request, env) => ready
    ? app.fetch(request, env)
    : Response.json({ status: 'starting' }, { status: 503 }),
})
const listening = once(server, 'listening')
server.listen({ port, host: process.env.HUOBAO_BIND_HOST })
await listening

let restarting = false
setRestartHandler(() => {
  if (restarting) return
  restarting = true
  setTimeout(() => {
    const respawn = () => {
      if (process.env.HUOBAO_MANAGED_RESTART !== '1') {
        spawn(process.execPath, [...process.execArgv, ...process.argv.slice(1)], {
          cwd: process.cwd(),
          env: process.env,
          detached: true,
          stdio: 'ignore',
        }).unref()
      }
      process.exit(0)
    }
    server.close(respawn)
    if ('closeAllConnections' in server && typeof server.closeAllConnections === 'function') {
      server.closeAllConnections()
    }
    setTimeout(respawn, 1500).unref()
  }, 150)
})

await failInterruptedMerges()
await resumeInterruptedTasks()
if (agentModeEnabled()) {
  try { writeAgentConnection(port) } catch (error) { console.error('[Huobao MCP] Cannot refresh the connection file:', error) }
}
ready = true
console.log(`🚀 Huobao Drama TS server on http://localhost:${port}`)
