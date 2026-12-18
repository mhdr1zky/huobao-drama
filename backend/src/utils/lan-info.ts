import os from 'node:os'

export interface LanAddressInfo {
  interfaceName: string
  ip: string
  cidr: string | null
  isVirtual: boolean
}

export interface LanAccessInfo {
  hostname: string
  lanPort: number
  lanGatewayActive: boolean
  primaryUrl: string
  mdnsUrl: string
  addresses: Array<LanAddressInfo & { url: string }>
  firewallCommand: string
}

const VIRTUAL_IFACE_RE = /vethernet|wsl|docker|vmware|virtualbox|vbox|hyper-v|tailscale|zerotier|loopback|utun|tun|tap|hamachi|bluetooth/i

function stripHostFormatting(rawHost: string): string {
  let host = rawHost.trim().toLowerCase()
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1)
  if (host.startsWith('::ffff:')) host = host.slice('::ffff:'.length)
  return host
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.')
  if (parts.length !== 4) return false
  const octets = parts.map(p => (/^\d+$/.test(p) ? Number(p) : -1))
  if (octets.some(o => o < 0 || o > 255)) return false
  const [a, b] = octets
  if (a === 10) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  return false
}

export function isPrivateLanHost(hostname: string): boolean {
  const host = stripHostFormatting(hostname)
  if (!host) return false
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true
  if (host === 'aivideo.local' || /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.local$/i.test(host)) return true
  return isPrivateIpv4(host)
}

export function isAllowedLanOrigin(origin: string): boolean {
  if (!origin) return false
  try {
    const parsed = new URL(origin)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    return isPrivateLanHost(parsed.hostname)
  } catch {
    return false
  }
}

export function isVirtualInterfaceName(name: string): boolean {
  return VIRTUAL_IFACE_RE.test(name || '')
}

function adapterPriority(name: string, isVirtual: boolean): number {
  if (isVirtual) return 100
  if (/wi-?fi|wlan|wireless/i.test(name)) return 0
  if (/ethernet|eth\d|en\d/i.test(name)) return 1
  return 2
}

export function listLanAddresses(interfaces?: NodeJS.Dict<os.NetworkInterfaceInfo[]>): LanAddressInfo[] {
  const map = interfaces ?? os.networkInterfaces()
  const seenIps = new Set<string>()
  const out: LanAddressInfo[] = []

  for (const [interfaceName, entries] of Object.entries(map)) {
    if (!entries) continue
    for (const entry of entries) {
      const isV4 = entry.family === 'IPv4' || (entry.family as unknown) === 4
      if (!isV4 || entry.internal) continue
      const ip = stripHostFormatting(entry.address)
      if (!isPrivateIpv4(ip) || seenIps.has(ip)) continue
      seenIps.add(ip)
      out.push({
        interfaceName,
        ip,
        cidr: entry.cidr ?? null,
        isVirtual: isVirtualInterfaceName(interfaceName),
      })
    }
  }

  out.sort((a, b) => {
    const pa = adapterPriority(a.interfaceName, a.isVirtual)
    const pb = adapterPriority(b.interfaceName, b.isVirtual)
    if (pa !== pb) return pa - pb
    return a.interfaceName.localeCompare(b.interfaceName)
  })
  return out
}

function parsePortFromHost(requestHost?: string): number | undefined {
  if (!requestHost) return undefined
  const trimmed = requestHost.trim()
  const match = trimmed.match(/:(\d+)$/)
  if (match) {
    const port = Number(match[1])
    if (Number.isInteger(port) && port > 0 && port <= 65535) return port
  }
  return undefined
}

async function probeGatewayHealth(port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/v1/health`, {
      signal: AbortSignal.timeout(600),
    })
    return res.ok
  } catch {
    return false
  }
}

export async function detectLanAccessInfo(requestHost?: string): Promise<LanAccessInfo> {
  const candidatePorts = [...new Set([
    Number(process.env.HUOBAO_LAN_PORT || 0),
    80,
    8080,
  ].filter(p => Number.isInteger(p) && p > 0 && p <= 65535))]

  let activePort: number | undefined
  for (const port of candidatePorts) {
    if (await probeGatewayHealth(port)) {
      activePort = port
      break
    }
  }

  const lanGatewayActive = activePort !== undefined
  const lanPort = activePort ?? parsePortFromHost(requestHost) ?? Number(process.env.PORT || 5679)
  const portSuffix = lanPort === 80 ? '' : `:${lanPort}`
  const addresses = listLanAddresses().map(item => ({
    ...item,
    url: `http://${item.ip}${portSuffix}`,
  }))
  const mdnsUrl = `http://aivideo.local${portSuffix}`
  const primaryUrl = addresses.find(a => !a.isVirtual)?.url || addresses[0]?.url || mdnsUrl

  return {
    hostname: 'aivideo.local',
    lanPort,
    lanGatewayActive,
    primaryUrl,
    mdnsUrl,
    addresses,
    firewallCommand: `netsh advfirewall firewall add rule name="Huobao Drama LAN (${lanPort})" dir=in action=allow protocol=TCP localport=${lanPort}`,
  }
}
