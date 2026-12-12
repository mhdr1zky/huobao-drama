import { readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'

const connectionFile = process.argv[2]
if (!connectionFile) {
  console.error('Use the launcher configuration from Huobao Settings → Mode Agent AI.')
  process.exit(1)
}

const supportedVersions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const instructions = 'Use get_usage_guide first. Resolve episode IDs and inspect the episode before editing. Start work in chat with start_work, or use get_work to resume its saved context. Use the latest episode revision and unique request IDs for writes. Save decisions and remaining work with checkpoint_work.'

async function backend(request) {
  let connection
  try {
    connection = JSON.parse(await readFile(connectionFile, 'utf8'))
  } catch {
    throw new Error('Open Huobao and enable Mode Agent AI in Settings, then retry.')
  }
  if (!Number.isInteger(connection.port) || connection.port < 1 || connection.port > 65535 ||
      typeof connection.token !== 'string' || !/^[a-f0-9]{64}$/.test(connection.token)) {
    throw new Error('Invalid Huobao connection file. Re-enable Mode Agent AI in Settings.')
  }
  let response
  try {
    response = await fetch(`http://127.0.0.1:${connection.port}/api/v1/agent-mcp/bridge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${connection.token}` },
      body: JSON.stringify(request),
      redirect: 'error',
      signal: AbortSignal.timeout(45_000),
    })
  } catch {
    throw new Error('Huobao is unreachable. Keep the application running and retry.')
  }
  if (!response.ok) throw new Error(`Huobao rejected the MCP connection (HTTP ${response.status}). Check Mode Agent AI in Settings.`)
  return response.json()
}

function send(id, payload) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, ...payload }) + '\n')
}

async function handle(line) {
  let request
  try {
    request = JSON.parse(line)
  } catch {
    send(null, { error: { code: -32700, message: 'Parse error' } })
    return
  }
  if (!request || request.jsonrpc !== '2.0' || typeof request.method !== 'string') {
    send(null, { error: { code: -32600, message: 'Invalid request' } })
    return
  }
  const { id, method, params } = request
  if (id === undefined) return
  if (method === 'initialize') {
    send(id, { result: {
      protocolVersion: supportedVersions.includes(params?.protocolVersion) ? params.protocolVersion : supportedVersions[0],
      capabilities: { tools: {} },
      serverInfo: { name: 'huobao', version: '1.0.0' },
      instructions,
    } })
    return
  }
  if (method === 'ping') {
    send(id, { result: {} })
    return
  }
  if (method !== 'tools/list' && method !== 'tools/call') {
    send(id, { error: { code: -32601, message: 'Method not found' } })
    return
  }
  try {
    send(id, { result: await backend({ method, params }) })
  } catch (error) {
    if (method === 'tools/call') {
      send(id, { result: { isError: true, content: [{ type: 'text', text: error.message }] } })
    } else {
      send(id, { error: { code: -32000, message: error.message } })
    }
  }
}

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false })
for await (const line of lines) {
  if (line.trim()) await handle(line)
}
