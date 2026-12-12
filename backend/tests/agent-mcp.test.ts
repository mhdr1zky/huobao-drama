import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const backend = fileURLToPath(new URL('../', import.meta.url))

test('local MCP clients create, persist, and resume episode work with no AI providers', { timeout: 120_000 }, async t => {
  const directory = await fs.mkdtemp(path.join(tmpdir(), 'huobao-agent-mcp-'))
  let server: ChildProcess | undefined
  t.after(async () => {
    if (server && server.exitCode === null && server.signalCode === null) {
      server.kill()
      await once(server, 'exit')
    }
    await fs.rm(directory, { force: true, recursive: true })
  })
  const probe = createServer()
  probe.listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const address = probe.address()
  assert.ok(address && typeof address !== 'string')
  probe.close()
  await once(probe, 'close')
  const origin = `http://127.0.0.1:${address.port}`
  const profile = path.join(directory, 'mcp')
  const child = server = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: backend,
    env: { ...process.env, PORT: String(address.port), HUOBAO_BIND_HOST: '127.0.0.1',
      SQLITE_PATH: path.join(directory, 'huobao.sqlite3'), HUOBAO_DATA_DIR: directory,
      HUOBAO_MCP_PROFILE: profile, STORAGE_PATH: path.join(directory, 'static') },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stdout.on('data', chunk => { output += String(chunk) })
  child.stderr.on('data', chunk => { output += String(chunk) })
  let healthy = false
  for (let attempt = 0; attempt < 500; attempt++) {
    if (child.exitCode !== null) break
    if (await fetch(`${origin}/api/v1/health`).then(res => res.ok, () => false)) {
      healthy = true
      break
    }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(healthy, output || 'Huobao did not report ready.')
  const api = async (endpoint: string, method = 'GET', body?: object, headers = {}) => {
    const response = await fetch(`${origin}/api/v1/${endpoint}`, {
      method, headers: { 'Content-Type': 'application/json', ...headers },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const bodyText = await response.text()
    assert.ok(response.ok, `${method} ${endpoint}: ${bodyText}\n${output}`)
    const json = JSON.parse(bodyText)
    return json.data ?? json
  }
  const project = await api('dramas', 'POST', { title: 'MCP Fixture' })
  assert.equal((await api('agent-mcp/settings')).enabled, false)
  const forbidden = await fetch(`${origin}/api/v1/agent-mcp/settings`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Huobao-MCP-Settings': '1', Origin: 'https://example.test' },
    body: JSON.stringify({ enabled: true }),
  })
  assert.equal(forbidden.status, 403)
  const { launcher } = await api('agent-mcp/settings', 'PUT', { enabled: true }, { 'X-Huobao-MCP-Settings': '1' })
  assert.equal((await api('agent-mcp/status')).enabled, true)
  const episode = await api('episodes', 'POST', { drama_id: project.id, title: 'The key' })
  assert.equal(episode.image_config_id, null)
  assert.equal(episode.video_config_id, null)
  await api(`episodes/${episode.id}`, 'PUT', { content: 'Ari finds the key.' })
  assert.equal(await fs.stat(path.join(profile, 'connection.json')).then(info => info.isFile()), true)
  assert.equal((await fetch(`${origin}/api/v1/agent-mcp/bridge`, { method: 'POST' })).status, 403)

  function client() {
    const transport = spawn(launcher.command, launcher.args, { env: { ...process.env, ...launcher.env }, stdio: ['pipe', 'pipe', 'pipe'] })
    const lines = createInterface({ input: transport.stdout })[Symbol.asyncIterator]()
    transport.stderr.resume()
    let id = 0
    t.after(() => transport.kill())
    async function rpc(method: string, params?: object) {
      transport.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n')
      const reply = await lines.next()
      assert.equal(reply.done, false)
      const message = JSON.parse(reply.value)
      assert.equal(message.id, id)
      assert.equal(message.error, undefined, JSON.stringify(message))
      return message.result
    }
    async function call(name: string, args: object = {}, error?: RegExp) {
      const result = await rpc('tools/call', { name, arguments: args })
      if (error) {
        assert.equal(result.isError, true)
        assert.match(result.content[0].text, error)
      } else {
        assert.equal(result.isError, undefined, JSON.stringify(result))
      }
      return result.structuredContent
    }
    return { call, rpc, close: () => transport.stdin.end() }
  }

  const first = client()
  assert.equal((await first.rpc('initialize', { protocolVersion: '2025-06-18' })).protocolVersion, '2025-06-18')
  assert.ok((await first.rpc('tools/list')).tools.some((tool: { name: string }) => tool.name === 'save_script'))
  assert.equal((await first.call('list_projects')).items[0].id, project.id)
  assert.equal((await first.call('list_episodes', { project_id: project.id })).items[0].id, episode.id)
  const chapter = {
    novel_title: 'MCP Novel', chapter_number: 1, chapter_title: 'The brass key', source_text: 'Ari finds a key.\n\n  She opens the door.\n',
  }
  await first.call('import_chapter', { ...chapter, source_text: ' \n ' }, /Source text is required/)
  assert.equal((await first.call('list_projects')).items.length, 1)
  const imported = await first.call('import_chapter', chapter)
  assert.equal(imported.created, true)
  assert.deepEqual(await first.call('import_chapter', chapter), { ...imported, created: false })
  await first.call('import_chapter', { ...chapter, source_text: 'Changed chapter.' }, /already exists/)
  const importedContext = await first.call('get_episode_context', { episode_id: imported.episodeId })
  assert.equal(importedContext.project.title, chapter.novel_title)
  assert.equal(importedContext.episode.title, chapter.chapter_title)
  assert.equal(importedContext.episode.number, chapter.chapter_number)
  assert.equal(importedContext.episode.content, chapter.source_text)
  assert.equal(importedContext.episode.scriptContent, null)
  const next = await first.call('import_chapter', { ...chapter, chapter_number: 2, chapter_title: 'The door' })
  assert.equal(next.projectId, imported.projectId)
  assert.notEqual(next.episodeId, imported.episodeId)
  const uiProject = await api(`dramas/${imported.projectId}`)
  assert.equal(uiProject.episodes.length, 2)
  assert.equal(uiProject.episodes.find((item: { id: number }) => item.id === imported.episodeId).content, chapter.source_text)
  const work_id = '16dc2215-b57d-42bf-83d2-80fd2eb698ab'
  const started = await first.call('start_work', { work_id, episode_id: episode.id, objective: 'Rewrite and link the key image' })
  const script = { work_id, request_id: 'write-script', expected_revision: started.revision, script: 'INT. ROOM - DAY\nAri picks up a key.' }
  const saved = await first.call('save_script', script)
  assert.deepEqual(await first.call('save_script', script), saved)
  await first.call('save_script', { ...script, request_id: 'stale-write' }, /Episode changed/)
  const assets = await first.call('save_assets', {
    work_id, request_id: 'assets', expected_revision: saved.revision,
    assets: { characters: [{ name: 'Ari', appearance: 'Short hair' }], props: [{ name: 'Key', description: 'A brass key' }] },
  })
  const context = await first.call('get_episode_context', { episode_id: episode.id })
  await first.call('save_storyboard', {
    work_id, request_id: 'storyboard', expected_revision: assets.revision,
    shots: [{ shot_number: 1, title: 'The key', shot_type: 'Close-up', description: 'Ari picks up the brass key.',
      duration: 4, image_prompt: 'A brass key on a table', video_prompt: 'Ari picks up the key.',
      character_ids: [context.characters[0].id], prop_ids: [context.props[0].id] }],
  })
  const afterWrites = await first.call('get_work', { work_id })
  await first.call('checkpoint_work', {
    work_id, request_id: 'handoff', expected_version: afterWrites.work.version, status: 'blocked', handoff: 'Script and storyboard saved. Attach character and key images.',
  })
  first.close()

  const second = client()
  await second.rpc('initialize', { protocolVersion: '2025-11-25' })
  const resumed = await second.call('get_work', { work_id })
  assert.match(resumed.work.handoff, /Attach character and key images/)
  assert.equal(resumed.context.episode.scriptContent, script.script)
  assert.equal(resumed.context.episode.content, 'Ari finds the key.')
  assert.equal(resumed.context.shots.length, 1)
  const { id } = resumed.context.props[0]
  const brief = await second.call('get_asset_brief', { work_id, kind: 'prop', asset_id: id })
  const image = sharp({ create: { width: 32, height: 32, channels: 3, background: 'goldenrod' } })
  await image.png().toFile(path.join(brief.inbox, 'key.png'))
  const attachment = { work_id, request_id: 'attach-key', expected_revision: brief.revision, kind: 'prop', asset_id: id, filename: 'key.png' }
  await second.call('attach_asset_image', { ...attachment, filename: '../key.png' }, /filename/)
  const attached = await second.call('attach_asset_image', attachment)
  assert.deepEqual(await second.call('attach_asset_image', attachment), attached)
  assert.equal((await fetch(origin + attached.url)).status, 200)
  const characterId = resumed.context.characters[0].id
  const portrait = await second.call('attach_asset_image', {
    ...attachment, request_id: 'attach-portrait', expected_revision: attached.revision, kind: 'character', asset_id: characterId,
  })
  assert.equal((await fetch(origin + portrait.url)).status, 200)
  const shotId = resumed.context.shots[0].id
  const shotBrief = await second.call('get_shot_brief', { work_id, shot_id: shotId })
  assert.equal(shotBrief.shot.id, shotId)
  await image.png().toFile(path.join(shotBrief.inbox, 'shot1.png'))
  const shotAttachment = { work_id, request_id: 'attach-shot-1', expected_revision: portrait.revision, shot_id: shotId, filename: 'shot1.png' }
  const attachedShot = await second.call('attach_shot_image', shotAttachment)
  assert.deepEqual(await second.call('attach_shot_image', shotAttachment), attachedShot)
  assert.equal((await fetch(origin + attachedShot.url)).status, 200)
  const audit = await second.call('inspect_episode', { episode_id: episode.id })
  assert.deepEqual(audit.missingPropImages, [])
  assert.deepEqual(audit.missingCharacterImages, [])
  assert.deepEqual(audit.shotsMissingKeyframe, [])
  const recent = await second.call('get_work', { work_id })
  await second.call('checkpoint_work', {
    work_id, request_id: 'done', expected_version: recent.work.version, status: 'completed', handoff: 'The character and key images are attached.',
  })
  assert.equal((await second.call('get_work', { work_id })).work.status, 'completed')
  await api('agent-mcp/settings', 'PUT', { enabled: false }, { 'X-Huobao-MCP-Settings': '1' })
  await second.call('get_work', { work_id }, /403/)
  second.close()
})
