/**
 * Blender CLI detection and safe probing.
 */
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'

export interface BlenderSuite {
  available: boolean
  binPath: string | null
  version: string | null
}

let customBlenderBin: string | null = null
let cachedSuite: BlenderSuite | null = null

export function setCustomBlenderBin(binPath: string | null) {
  customBlenderBin = binPath?.trim() || null
  cachedSuite = null
}

function findBlenderCandidates(): string[] {
  if (customBlenderBin) return [customBlenderBin]
  const candidates: string[] = []
  if (process.env.BLENDER_BIN) candidates.push(process.env.BLENDER_BIN)

  if (process.platform === 'win32') {
    const programFiles = process.env['ProgramFiles'] || 'C:\\Program Files'
    const blenderBase = path.join(programFiles, 'Blender Foundation')
    if (fs.existsSync(blenderBase)) {
      try {
        const dirs = fs.readdirSync(blenderBase).sort().reverse()
        for (const d of dirs) {
          candidates.push(path.join(blenderBase, d, 'blender.exe'))
        }
      } catch { /* ignore */ }
    }
    candidates.push('blender.exe')
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Blender.app/Contents/MacOS/Blender')
    candidates.push('blender')
  } else {
    candidates.push('/usr/bin/blender', '/usr/local/bin/blender', 'blender')
  }
  return [...new Set(candidates)]
}

function probeBlenderVersion(bin: string): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false
    const finish = (val: string | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(val)
    }
    const timer = setTimeout(() => finish(null), 8_000)
    let out = ''
    let child
    try {
      child = spawn(bin, ['--version'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
    } catch {
      finish(null)
      return
    }
    child.stdout?.on('data', (d) => { out += d.toString() })
    child.on('error', () => finish(null))
    child.on('close', (code) => {
      if (code === 0) {
        const firstLine = out.split(/\r?\n/)[0]?.trim() || 'Blender'
        finish(firstLine)
      } else {
        finish(null)
      }
    })
  })
}

export async function checkBlenderSuite(forceRefresh = false): Promise<BlenderSuite> {
  if (cachedSuite && !forceRefresh) return cachedSuite
  for (const candidate of findBlenderCandidates()) {
    const version = await probeBlenderVersion(candidate)
    if (version) {
      cachedSuite = { available: true, binPath: candidate, version }
      return cachedSuite
    }
  }
  return { available: false, binPath: null, version: null }
}
