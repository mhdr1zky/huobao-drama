import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { eq } from 'drizzle-orm'
import { db, dbPath, schema } from '../db/index.js'
import { now } from '../utils/response.js'

const modeKey = 'agent_ai_mode'
const token = randomBytes(32).toString('hex')
const profile = path.resolve(process.env.HUOBAO_MCP_PROFILE || path.join(path.dirname(dbPath), '.huobao-mcp'))
const connectionFile = path.join(profile, 'connection.json')
const bridgeScript = process.env.HUOBAO_MCP_SCRIPT || fileURLToPath(new URL('../../scripts/huobao-mcp.mjs', import.meta.url))
let lastSeenAt: string | null = null

export function agentModeEnabled() {
  return db.select({ value: schema.appSettings.value }).from(schema.appSettings)
    .where(eq(schema.appSettings.key, modeKey)).get()?.value === 'enabled'
}

export function writeAgentConnection(port: number) {
  fs.mkdirSync(profile, { recursive: true, mode: 0o700 })
  const temporary = path.join(profile, `connection-${randomUUID()}.tmp`)
  try {
    fs.writeFileSync(temporary, JSON.stringify({ port, token }), { mode: 0o600, flag: 'wx' })
    fs.renameSync(temporary, connectionFile)
  } finally {
    fs.rmSync(temporary, { force: true })
  }
}

export function setAgentMode(enabled: boolean, port: number) {
  if (enabled) {
    if (!fs.existsSync(bridgeScript)) throw new Error('Huobao MCP launcher is missing.')
    writeAgentConnection(port)
  }
  const value = enabled ? 'enabled' : 'disabled'
  const updatedAt = now()
  db.insert(schema.appSettings).values({ key: modeKey, value, updatedAt })
    .onConflictDoUpdate({ target: schema.appSettings.key, set: { value, updatedAt } }).run()
  if (!enabled) lastSeenAt = null
}

export function agentModeSettings() {
  const launcher = {
    command: process.env.HUOBAO_MCP_COMMAND || process.execPath,
    args: [bridgeScript, connectionFile],
    ...(process.env.HUOBAO_MCP_ELECTRON === '1' ? { env: { ELECTRON_RUN_AS_NODE: '1' } } : {}),
  }
  return { enabled: agentModeEnabled(), lastSeenAt, launcher }
}

export function authorizeAgent(authorization: string | undefined) {
  const received = Buffer.from(authorization || '')
  const expected = Buffer.from(`Bearer ${token}`)
  if (received.length !== expected.length || !timingSafeEqual(received, expected) || !agentModeEnabled()) return false
  lastSeenAt = now()
  return true
}

export function agentInbox(workId: string) {
  const inbox = path.join(profile, 'inbox', workId)
  fs.mkdirSync(inbox, { recursive: true, mode: 0o700 })
  return inbox
}

export function requireDirectGeneration() {
  if (agentModeEnabled()) {
    throw new Error('Mode Agent AI aktif. Jalankan pembuatan teks atau gambar dari chat agent melalui MCP Huobao.')
  }
}
