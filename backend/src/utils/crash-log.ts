import 'dotenv/config'
import { appendFileSync, mkdirSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { DATA_ROOT } from './paths.js'

function recordCrash(event: string, error?: unknown, exitCode?: number) {
  const details = error instanceof Error ? error.stack || error.message : String(error ?? '')
  const stack = details
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[URL omitted]')
    .replace(/(Bearer\s+)\S+/gi, '$1[redacted]')
    .replace(/((?:api[_-]?key|password|signature|token|secret)\s*["']?\s*[:=]\s*["']?)[^\s,"'}&]+/gi, '$1[redacted]')
    .replace(/\bsk-[\w-]+/g, '[redacted]')
    .slice(0, 16_000)
  const entry = JSON.stringify({
    timestamp: new Date().toISOString(), pid: process.pid, event, exitCode,
    uptimeSeconds: Math.floor(process.uptime()), memory: process.memoryUsage(), stack,
  }) + '\n'
  try {
    const directory = join(DATA_ROOT, 'logs')
    mkdirSync(directory, { recursive: true })
    appendFileSync(join(directory, 'backend-crash.log'), entry)
  } catch {
    try { writeSync(2, entry) } catch { /* stderr may already be closed */ }
  }
}

// Preserve Node's default fatal exit so the supervisor can restart the process.
let fatalRecorded = false
process.on('uncaughtExceptionMonitor', (error, origin) => {
  fatalRecorded = true
  recordCrash(origin, error)
})
process.on('exit', code => {
  if (code !== 0 && !fatalRecorded) recordCrash('nonzero_exit', undefined, code)
})
