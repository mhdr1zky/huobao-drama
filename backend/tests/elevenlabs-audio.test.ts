import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import Database from 'better-sqlite3'
import { buildShotDialogPayload } from '../src/services/elevenlabs-dialogue.ts'
import { assignAutomaticVoices } from '../src/services/automatic-voices.ts'
import { nativeAudioPrompt, supportsNativeAudio } from '../../shared/video-audio.mjs'
import { initSqliteSchema } from '../src/db/sqlite-schema.ts'
import { requestLogger } from '../src/middleware/logger.ts'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'huobao-elevenlabs-'))
process.env.SQLITE_PATH = path.join(root, 'test.sqlite3')
process.env.HUOBAO_DATA_DIR = root
process.env.STORAGE_PATH = path.join(root, 'static')
process.env.MYSQL_AUTO_IMPORT = 'false'
const { dialogueTimings, readDialogueTimings, shotLipSyncPrompt } = await import('../src/services/shot-lip-sync.ts')
const { db, schema } = await import('../src/db/index.ts')
const app = new Hono()
app.route('/settings', (await import('../src/routes/settings.ts')).default)
app.route('/characters', (await import('../src/routes/characters.ts')).default)
app.route('/episodes', (await import('../src/routes/episodes.ts')).default)
app.route('/storyboards', (await import('../src/routes/storyboards.ts')).default)
app.route('/tasks', (await import('../src/routes/tasks.ts')).default)
const ts = new Date().toISOString()
const drama = db.insert(schema.dramas).values({ title: 'Audio test', createdAt: ts, updatedAt: ts }).returning().get()
const episode = db.insert(schema.episodes).values({ dramaId: drama.id, episodeNumber: 1, title: 'Episode', createdAt: ts, updatedAt: ts }).returning().get()
const actor = db.insert(schema.characters).values({ dramaId: drama.id, name: 'Rani', createdAt: ts, updatedAt: ts }).returning().get()
db.insert(schema.episodeCharacters).values({ episodeId: episode.id, characterId: actor.id, createdAt: ts }).run()
const shot = () => db.insert(schema.storyboards).values({ episodeId: episode.id, storyboardNumber: 1, dialogue: 'Rani: [calm] Halo.', duration: 1, createdAt: ts, updatedAt: ts }).returning().get()

test('off-screen speech uses the same voice without lip movement and NO_MUSIC leaves SFX active', () => {
  const dialogue = 'Rani (O.S.): "Tunggu."\nRani: "Halo."'
  const characters = [{ id: 1, name: 'Rani', voiceId: 'voice-rani', voiceDirection: 'Tenang' }]
  assert.deepEqual(buildShotDialogPayload(dialogue, characters, 'id').inputs, [
    { voice_id: 'voice-rani', text: 'Tunggu.' },
    { voice_id: 'voice-rani', text: 'Halo.' },
  ])
  const lipSync = shotLipSyncPrompt(dialogue, {
    timings: [{ startSec: 0, endSec: 1 }, { startSec: 2, endSec: 3 }],
    segment: { startSec: 0, endSec: 3 },
  })
  assert.match(lipSync, /0\.00–1\.00s: Off-screen narration \(Rani\); no visible mouth movement/)
  assert.match(lipSync, /2\.00–3\.00s: Rani speaks/)
  const prompt = nativeAudioPrompt({ dialogue, bgmPrompt: 'NO_MUSIC', soundEffect: 'Hujan tipis' }, characters)
  assert.match(prompt, /Off-screen dialogue turns: 1\./)
  assert.match(prompt, /Rani: Tenang/)
  assert.match(prompt, /SFX: Hujan tipis/)
  assert.match(prompt, /MUSIC: no score/)
})
const read = (id: number) => db.select().from(schema.storyboards).where(eq(schema.storyboards.id, id)).get()!
const json = async (url: string, method: string, body: object) => app.request(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

test('existing databases gain voice mapping and episode mode without losing assets', () => {
  const old = new Database(':memory:')
  try {
    initSqliteSchema(old); initSqliteSchema(old)
    assert.ok((old.prepare('PRAGMA table_info(characters)').all() as any[]).some(c => c.name === 'voice_id'))
    assert.ok((old.prepare('PRAGMA table_info(characters)').all() as any[]).some(c => c.name === 'voice_direction'))
    assert.ok((old.prepare('PRAGMA table_info(episodes)').all() as any[]).some(c => c.name === 'audio_mode' && c.dflt_value === "'separate'"))
  } finally { old.close() }
})

test('dialogue parser preserves emotions and order, enforces exact speakers, never silently drops text', () => {
  const cast = [{ id: 1, name: 'Rani', voiceId: 'voiceRani' }, { id: 2, name: 'Rani Putri', voiceId: 'voicePutri' }]
  assert.deepEqual(buildShotDialogPayload('Rani: "[calm] Halo."\nRani Putri: Apa kabar?', cast, 'id'), {
    model_id: 'eleven_v3', language_code: 'id', inputs: [{ voice_id: 'voiceRani', text: '[calm] Halo.' }, { voice_id: 'voicePutri', text: 'Apa kabar?' }],
  })
  for (const text of ['', 'Narasi tanpa pembicara', 'Putri: Halo', 'Rani: ""', `Rani: ${'x'.repeat(2001)}`]) assert.throws(() => buildShotDialogPayload(text, cast, 'id'))
  assert.throws(() => buildShotDialogPayload('Rani: Halo', [{ id: 1, name: 'Rani' }], 'id'), /Voice ID/)
})

test('settings only return key status; character mapping persists and is validated', async () => {
  db.insert(schema.appSettings).values({ key: 'elevenlabs_api_key', value: 'test-only-key', updatedAt: ts }).run()
  const result = await app.request('/settings/elevenlabs')
  const text = await result.text()
  assert.doesNotMatch(text, /test-only-key/)
  assert.equal(JSON.parse(text).data.configured, true)
  assert.equal((await json(`/characters/${actor.id}/elevenlabs-voice`, 'PUT', { voice_id: 'voiceRani', voice_direction: 'Suara hangat, artikulasi jelas.' })).status, 200)
  assert.equal((await json(`/characters/${actor.id}/elevenlabs-voice`, 'PUT', { voice_id: '../invalid' })).status, 400)
  const response = await app.request(`/episodes/${episode.id}/characters`)
  const saved = (await response.json()).data[0]
  assert.equal(saved.voice_id, 'voiceRani')
  assert.equal(saved.voice_direction, 'Suara hangat, artikulasi jelas.')
})

test('bulk key settings preserve the primary, mask keys, deduplicate entries, and remove by ID', async () => {
  const endpoint = '/settings/elevenlabs'
  const initial = (await (await app.request(endpoint)).json()).data
  assert.equal(initial.keys[0].id, 'legacy')

  const response = await json(endpoint, 'POST', { api_keys: [' backup-key-1234 ', 'test-only-key', 'backup-key-5678', 'backup-key-1234'] })
  assert.equal(response.status, 200)
  const text = await response.text()
  assert.doesNotMatch(text, /backup-key|test-only-key/)
  const { keys } = JSON.parse(text).data
  assert.deepEqual(keys.map((key: { last_four: string }) => key.last_four), ['-key', '1234', '5678'])
  assert.equal(keys[0].id, initial.keys[0].id)
  assert.deepEqual((await (await app.request(endpoint)).json()).data.keys, keys)
  assert.equal((await json(endpoint, 'POST', { api_keys: ['another-key', 'bad\nkey'] })).status, 400)
  assert.deepEqual((await (await app.request(endpoint)).json()).data.keys, keys)

  const promoted = await json(endpoint, 'PUT', { api_key: 'backup-key-5678' })
  assert.deepEqual((await promoted.json()).data.keys, [keys[2], keys[1]])
  const removed = await app.request(`${endpoint}/keys/${keys[2].id}`, { method: 'DELETE' })
  assert.deepEqual((await removed.json()).data.keys, [keys[1]])
  const cleared = await app.request(`${endpoint}/keys/${keys[1].id}`, { method: 'DELETE' })
  assert.equal((await cleared.json()).data.configured, false)
  assert.equal((await json(endpoint, 'PUT', { api_key: 'test-only-key' })).status, 200)
})

test('request logging does not expose ElevenLabs API keys', async () => {
  const logged: string[] = []
  const original = console.log
  console.log = (...args) => { logged.push(args.join(' ')) }
  const loggedApp = new Hono()
  loggedApp.use('*', requestLogger)
  loggedApp.put('/settings/elevenlabs', c => c.json({ configured: true }))
  loggedApp.post('/settings/elevenlabs', c => c.json({ configured: true }))
  try {
    await loggedApp.request('/settings/elevenlabs', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ api_key: 'sensitive-test-key' }) })
    await loggedApp.request('/settings/elevenlabs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ api_keys: ['sensitive-backup-key'] }) })
    assert.doesNotMatch(logged.join('\n'), /sensitive-test-key|sensitive-backup-key/)
  } finally { console.log = original }
})

test('Google AI Studio settings save a key and return only its configured status', async t => {
  const logged: string[] = []
  t.mock.method(console, 'log', (...args: unknown[]) => { logged.push(args.join(' ')) })
  const loggedApp = new Hono().use('*', requestLogger).route('/', app)
  const endpoint = '/settings/gemini-tts'
  const fixtureKey = 'google-tts-fixture-key'
  const update = (api_key: string) => loggedApp.request(endpoint, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ api_key }),
  })
  const saved = await update(fixtureKey)
  assert.equal(saved.status, 200)
  assert.deepEqual((await saved.json()).data, { configured: true })
  const loaded = await loggedApp.request(endpoint)
  assert.deepEqual((await loaded.json()).data, { configured: true })
  assert.deepEqual((await (await update('')).json()).data, { configured: false })
  assert.ok(!logged.join('\n').includes(fixtureKey))
})

test('voice listing follows pagination and returns only display fields', async () => {
  const original = globalThis.fetch
  let requests = 0
  globalThis.fetch = async (input, init) => {
    assert.equal((init!.headers as any)['xi-api-key'], 'test-only-key')
    assert.match(String(input), /api.elevenlabs.io\/v2\/voices/)
    return Response.json(++requests === 1 ? { voices: [{ voice_id: 'a', name: 'First', secret: 'hidden' }], has_more: true, next_page_token: 'next' }
      : { voices: [{ voice_id: 'b', name: 'Second', preview_url: 'https://example.com/audio.mp3' }], has_more: false })
  }
  try {
    const result = await app.request('/settings/elevenlabs/voices')
    assert.equal(requests, 2)
    assert.equal((await result.json()).data.voices.length, 2)
  } finally { globalThis.fetch = original }
})

test('audio generation distinguishes restricted voices, credit limits, and rate limits without exposing provider data', async () => {
  const { callTextToDialogue } = await import('../src/services/elevenlabs.ts')
  const original = globalThis.fetch
  const responses = [
    [402, { code: 'paid_plan_required', message: 'provider-only detail' }, /memerlukan paket ElevenLabs berbayar/],
    [402, { status: 'payment_required', message: 'Free users cannot use library voices via the API. provider-only detail' }, /Voice ID/],
    [400, { status: 'free_users_not_allowed', message: 'provider-only detail' }, /Voice ID/],
    [401, { status: 'quota_exceeded', message: 'provider-only detail' }, /batas kredit API key/],
    [402, { code: 'insufficient_credits', message: 'provider-only detail' }, /Kredit untuk permintaan ini tidak mencukupi/],
    [404, { code: 'voice_not_found', message: 'provider-only detail' }, /Suara karakter tidak tersedia/],
    [400, { code: 'invalid_voice_id', message: 'provider-only detail' }, /Format Voice ID tersimpan tidak valid/],
    [403, { code: 'voice_access_denied', message: 'provider-only detail' }, /tidak punya izin mengakses Voice ID/],
    [403, { code: 'insufficient_permissions', message: 'provider-only detail' }, /izin yang diperlukan untuk operasi ini/],
    [401, { status: 'invalid_api_key', message: 'provider-only detail' }, /API key dinyatakan tidak valid/],
    [403, { code: 'feature_not_available', message: 'provider-only detail' }, /fitur atau model/],
    [429, { code: 'rate_limit_exceeded', message: 'provider-only detail' }, /Batas permintaan tercapai/],
    [429, { code: 'system_busy', message: 'provider-only detail' }, /sedang sibuk/],
    [429, { status: 'too_many_concurrent_requests', message: 'provider-only detail' }, /permintaan sedang berjalan bersamaan/],
  ] as const
  try {
    for (const [status, detail, expected] of responses) {
      globalThis.fetch = async () => Response.json({ detail }, { status })
      await assert.rejects(callTextToDialogue({}, 'test-only-key'), (error: Error) => {
        assert.match(error.message, new RegExp(`ElevenLabs \\(${status}\\)`))
        assert.match(error.message, expected)
        assert.doesNotMatch(error.message, /provider-only detail/)
        return true
      })
    }
    globalThis.fetch = async () => new Response('provider-only detail', { status: 402 })
    await assert.rejects(callTextToDialogue({}, 'test-only-key'), /pembatasan paket atau kredit/)
  } finally { globalThis.fetch = original }
})

test('sound effects keep prompts and durations within provider limits', async () => {
  const { callSoundEffects } = await import('../src/services/elevenlabs.ts')
  const original = globalThis.fetch
  const payloads: Array<{ text: string; duration_seconds: number }> = []
  globalThis.fetch = async (_input, init) => {
    payloads.push(JSON.parse(init!.body as string))
    return new Response(audioSample(), { headers: { 'content-type': 'audio/mpeg' } })
  }
  try {
    await callSoundEffects(`Creak of wood. ${'Distant city traffic and soft rain. '.repeat(40)}`, 67, 'test-only-key')
    await callSoundEffects('A single soft footstep.', 0.1, 'test-only-key')
  } finally { globalThis.fetch = original }
  assert.equal(payloads[0].duration_seconds, 30)
  assert.ok(payloads[0].text.length <= 450)
  assert.equal(payloads[0].text, payloads[0].text.trim())
  assert.equal(payloads[1].duration_seconds, 0.5)
  assert.equal(payloads[1].text, 'A single soft footstep.')
})

test('automatic casting uses explicit traits, retains saved mappings and separates voices when possible', () => {
  const voices = [
    { voice_id: 'male', name: 'Male', preview_url: null, labels: { gender: 'male', language: 'id' } },
    { voice_id: 'female', name: 'Female', preview_url: null, labels: { gender: 'female', language: 'id' } },
    { voice_id: 'other', name: 'Other', preview_url: null, labels: { gender: 'female', language: 'en' } },
  ]
  const cast = assignAutomaticVoices([
    { id: 1, name: 'Rani', description: 'Wanita muda' },
    { id: 2, name: 'Budi', description: 'Seorang pria' },
    { id: 3, name: 'Saved', voiceId: 'custom' },
  ], voices, 'id')
  assert.deepEqual(cast.map(character => character.voiceId), ['female', 'male', 'custom'])
  assert.deepEqual(assignAutomaticVoices([{ id: 1, name: 'A' }, { id: 2, name: 'B' }], voices.slice(0, 2), 'id')
    .map(character => character.voiceId), ['female', 'male'])
  assert.throws(() => assignAutomaticVoices([{ id: 1, name: 'A' }], [], 'id'), /Tidak ada suara/)
})

test('unmapped characters generate automatically, persist voices and reuse them across shots', async () => {
  const ep = db.insert(schema.episodes).values({ dramaId: drama.id, episodeNumber: 2, title: 'Automatic voices', createdAt: ts, updatedAt: ts }).returning().get()
  const cast = ['Auto A', 'Auto B'].map(name => db.insert(schema.characters).values({ dramaId: drama.id, name, createdAt: ts, updatedAt: ts }).returning().get())
  for (const character of cast) db.insert(schema.episodeCharacters).values({ episodeId: ep.id, characterId: character.id, createdAt: ts }).run()
  const sb = db.insert(schema.storyboards).values({ episodeId: ep.id, storyboardNumber: 1, dialogue: 'Auto A: Halo.\nAuto B: Hai.', createdAt: ts, updatedAt: ts }).returning().get()
  const original = globalThis.fetch
  let lists = 0
  let renders = 0
  globalThis.fetch = async (input, init) => {
    if (String(input).includes('/v2/voices')) {
      lists++
      return Response.json({ voices: [{ voice_id: 'autoA', name: 'A' }, { voice_id: 'autoB', name: 'B' }] })
    }
    renders++
    assert.deepEqual(JSON.parse(init!.body as string).inputs, [{ voice_id: 'autoA', text: 'Halo.' }, { voice_id: 'autoB', text: 'Hai.' }])
    return timedAudioSample()
  }
  try {
    const response = await json(`/storyboards/${sb.id}/generate-audio`, 'POST', { replace: false })
    assert.equal(response.status, 200, await response.clone().text())
    assert.deepEqual(cast.map(character => db.select().from(schema.characters).where(eq(schema.characters.id, character.id)).get()!.voiceId), ['autoA', 'autoB'])
    const next = db.insert(schema.storyboards).values({ episodeId: ep.id, storyboardNumber: 2, dialogue: sb.dialogue, createdAt: ts, updatedAt: ts }).returning().get()
    assert.equal((await json(`/storyboards/${next.id}/generate-audio`, 'POST', { replace: false })).status, 200)
    assert.equal(lists, 1)
    assert.equal(renders, 2)
  } finally { globalThis.fetch = original }
})

test('automatic casting validates dialogue before lookup and handles empty accounts without rendering', async () => {
  const ep = db.insert(schema.episodes).values({ dramaId: drama.id, episodeNumber: 3, title: 'Empty voices', createdAt: ts, updatedAt: ts }).returning().get()
  const character = db.insert(schema.characters).values({ dramaId: drama.id, name: 'Auto Empty', createdAt: ts, updatedAt: ts }).returning().get()
  db.insert(schema.episodeCharacters).values({ episodeId: ep.id, characterId: character.id, createdAt: ts }).run()
  const sb = db.insert(schema.storyboards).values({ episodeId: ep.id, storyboardNumber: 1, dialogue: 'Unknown: Halo.', createdAt: ts, updatedAt: ts }).returning().get()
  const original = globalThis.fetch
  let requests = 0
  globalThis.fetch = async input => {
    requests++
    assert.match(String(input), /\/v2\/voices/)
    return Response.json({ voices: [] })
  }
  try {
    assert.equal((await app.request(`/storyboards/${sb.id}/audio-plan`)).status, 400)
    assert.equal(requests, 0)
    db.update(schema.storyboards).set({ dialogue: 'Auto Empty: Halo.' }).where(eq(schema.storyboards.id, sb.id)).run()
    const response = await json(`/storyboards/${sb.id}/generate-audio`, 'POST', { replace: false })
    assert.equal(response.status, 400)
    assert.match(await response.text(), /Tidak ada suara/)
    assert.equal(requests, 1)
    assert.equal(db.select().from(schema.characters).where(eq(schema.characters.id, character.id)).get()!.voiceId, null)
    assert.equal(read(sb.id).audioUrl, null)
  } finally { globalThis.fetch = original }
})

function audioSample() {
  const size = 40_000 // 2.5 seconds, mono PCM 8000 Hz
  const sample = Buffer.alloc(44 + size)
  sample.write('RIFF'); sample.writeUInt32LE(36 + size, 4); sample.write('WAVEfmt ', 8)
  sample.writeUInt32LE(16, 16); sample.writeUInt16LE(1, 20); sample.writeUInt16LE(1, 22)
  sample.writeUInt32LE(8000, 24); sample.writeUInt32LE(16000, 28); sample.writeUInt16LE(2, 32); sample.writeUInt16LE(16, 34)
  sample.write('data', 36); sample.writeUInt32LE(size, 40)
  return sample
}

function timedAudioSample(voiceSegments: object[] = []) {
  return Response.json({ audio_base64: audioSample().toString('base64'), voice_segments: voiceSegments })
}

test('lip-sync timing scopes each continuation to its actual speakers and leaves legacy audio un-timed', () => {
  const dialogue = 'Rani: Halo.\nBudi: Hai.\nNarator: Mereka berangkat.'
  const inputs = ['rani', 'budi', 'voiceover'].map(voice_id => ({ voice_id }))
  const segments = [
    { dialogue_input_index: 0, voice_id: 'rani', start_time_seconds: 0.1, end_time_seconds: 3.5 },
    { dialogue_input_index: 1, voice_id: 'budi', start_time_seconds: 4, end_time_seconds: 7 },
    { dialogue_input_index: 2, voice_id: 'voiceover', start_time_seconds: 8, end_time_seconds: 9 },
  ]
  const timings = dialogueTimings(segments, inputs, 10)
  assert.ok(timings)
  const next = shotLipSyncPrompt(dialogue, { timings, segment: { startSec: 4, endSec: 10 } })
  assert.match(next, /0\.00–3\.00s: Budi speaks/)
  assert.match(next, /4\.00–5\.00s: Off-screen narration/)
  assert.doesNotMatch(next, /Rani|Halo/)
  assert.match(shotLipSyncPrompt(dialogue, { timings, segment: { startSec: 3, endSec: 4 } }), /0\.00–0\.50s: Rani/)
  assert.match(shotLipSyncPrompt(dialogue, { timings, segment: { startSec: 9, endSec: 10 } }), /no speaking turns/)
  assert.equal(dialogueTimings(segments.slice(1), inputs, 10), undefined)
  assert.match(shotLipSyncPrompt(dialogue), /Rani: Halo.*Budi: Hai/s)
  assert.match(shotLipSyncPrompt('', { silentShot: true }), /silent/)
})

test('shot audio tries backup keys in order when ElevenLabs rejects a key', async () => {
  const settings = await json('/settings/elevenlabs', 'POST', { api_keys: ['backup-test-key', 'second-backup-test-key'] })
  const backups = (await settings.json()).data.keys.slice(1) as { id: string }[]
  const sb = shot()
  const endpoint = `/storyboards/${sb.id}/generate-audio`
  const original = globalThis.fetch
  const calls: { key: string | null; body: BodyInit | null | undefined }[] = []
  let respond = (key: string | null) => key === 'test-only-key'
    ? Response.json({ detail: { status: 'quota_exceeded' } }, { status: 401 })
    : timedAudioSample()
  globalThis.fetch = async (_url, init) => {
    const key = new Headers(init?.headers).get('xi-api-key')
    calls.push({ key, body: init?.body })
    return respond(key)
  }
  try {
    const generated = await json(endpoint, 'POST', { replace: false })
    assert.equal(generated.status, 200, await generated.clone().text())
    assert.deepEqual(calls.map(call => call.key), ['test-only-key', 'backup-test-key'])
    assert.equal(calls[0].body, calls[1].body)
    const previousAudio = read(sb.id).audioUrl
    assert.ok(previousAudio)

    calls.length = 0
    respond = () => Response.json({ detail: { code: 'insufficient_credits' } }, { status: 402 })
    const exhausted = await json(endpoint, 'POST', { replace: true })
    assert.match(await exhausted.text(), /semua API key ElevenLabs \(3\/3\)/)
    assert.deepEqual(calls.map(call => call.key), ['test-only-key', 'backup-test-key', 'second-backup-test-key'])

    calls.length = 0
    const missingVoice = () => Response.json({ detail: { code: 'voice_not_found' } }, { status: 404 })
    respond = key => key === 'backup-test-key'
      ? missingVoice()
      : Response.json({ detail: { code: 'insufficient_credits' } }, { status: 402 })
    const incompatible = await json(endpoint, 'POST', { replace: true })
    assert.equal(incompatible.status, 400)
    const failure = await incompatible.text()
    assert.match(failure, /Semua 3 API key ElevenLabs sudah dicoba/)
    assert.match(failure, /Key utama — kredit tidak mencukupi/)
    assert.match(failure, /Key cadangan 1 — ElevenLabs \(404\).*tidak menemukan Voice ID tersimpan/)
    assert.match(failure, /Key cadangan 2 — kredit tidak mencukupi/)
    assert.doesNotMatch(failure, /test-only-key|backup-test-key/)
    assert.deepEqual(calls.map(call => call.key), ['test-only-key', 'backup-test-key', 'second-backup-test-key'])

    calls.length = 0
    respond = key => key === 'test-only-key'
      ? Response.json({ detail: { code: 'insufficient_credits' } }, { status: 402 })
      : Response.json({ detail: { code: 'system_busy' } }, { status: 429 })
    const busy = await json(endpoint, 'POST', { replace: true })
    assert.match(await busy.text(), /Key utama — kredit tidak mencukupi.*Key cadangan 1 — ElevenLabs \(429\).*sedang sibuk.*1 key cadangan belum dicoba/)
    assert.deepEqual(calls.map(call => call.key), ['test-only-key', 'backup-test-key'])

    calls.length = 0
    for (const [code, status] of [['invalid_voice_id', 400], ['internal_error', 500]] as const) {
      calls.length = 0
      respond = () => Response.json({ detail: { code } }, { status })
      assert.equal((await json(endpoint, 'POST', { replace: true })).status, 400)
      assert.deepEqual(calls.map(call => call.key), ['test-only-key'])
    }
    calls.length = 0
    respond = () => { throw new Error('connection interrupted') }
    assert.equal((await json(endpoint, 'POST', { replace: true })).status, 400)
    assert.deepEqual(calls.map(call => call.key), ['test-only-key'])
    assert.equal(read(sb.id).audioUrl, previousAudio)

    for (const [code, status] of [
      ['invalid_api_key', 401],
      ['paid_plan_required', 402],
      ['payment_required', 402],
      ['voice_not_found', 404],
      ['rate_limit_exceeded', 429],
    ] as const) {
      calls.length = 0
      respond = key => {
        if (key === 'test-only-key') return Response.json({ detail: { code } }, { status })
        if (key === 'backup-test-key') return Response.json({ detail: { code: 'insufficient_permissions' } }, { status: 403 })
        return timedAudioSample()
      }
      const result = await json(endpoint, 'POST', { replace: true })
      assert.equal(result.status, 200, await result.clone().text())
      assert.deepEqual(calls.map(call => call.key), ['test-only-key', 'backup-test-key', 'second-backup-test-key'])
      assert.ok(calls.every(call => call.body === calls[0].body))
    }
  } finally {
    globalThis.fetch = original
    for (const backup of backups) {
      await app.request(`/settings/elevenlabs/keys/${backup.id}`, { method: 'DELETE' })
    }
  }
})

test('generate saves playable audio to the shot, extends duration and prevents accidental replacement', async () => {
  const sb = shot()
  const original = globalThis.fetch
  let requests = 0
  globalThis.fetch = async (url, init) => {
    requests++
    assert.match(String(url), /\/text-to-dialogue\/with-timestamps\?/)
    const payload = JSON.parse(init!.body as string)
    assert.equal(payload.model_id, 'eleven_v3')
    assert.equal(payload.language_code, 'en')
    assert.deepEqual(payload.inputs, [{ voice_id: 'voiceRani', text: '[calm] Halo.' }])
    return timedAudioSample([{ dialogue_input_index: 0, voice_id: 'voiceRani', start_time_seconds: 0.2, end_time_seconds: 2 }])
  }
  try {
    const response = await json(`/storyboards/${sb.id}/generate-audio`, 'POST', { replace: false })
    assert.equal(response.status, 200, await response.clone().text())
    const data = (await response.json()).data
    assert.equal(data.duration, 3)
    assert.equal(data.audio_duration, 2.5)
    assert.match(read(sb.id).audioUrl!, /^static\/audio\//)
    assert.equal((await fs.stat(path.join(root, data.audio_url))).size, audioSample().length)
    assert.deepEqual(await readDialogueTimings(data.audio_url, sb.dialogue!), [{ startSec: 0.2, endSec: 2 }])
    assert.equal(await readDialogueTimings(data.audio_url, 'Rani: Changed dialogue'), undefined)
    assert.equal((await json(`/storyboards/${sb.id}/generate-audio`, 'POST', { replace: false })).status, 409)
    assert.equal(requests, 1)
    globalThis.fetch = async () => new Response('key=secret', { status: 401 })
    const failure = await json(`/storyboards/${sb.id}/generate-audio`, 'POST', { replace: true })
    assert.equal(failure.status, 400)
    assert.doesNotMatch(await failure.text(), /key=secret/)
    assert.equal(read(sb.id).audioUrl, data.audio_url)
  } finally { globalThis.fetch = original }
})

test('invalid dialogue makes no API call; concurrent requests and reset during generation are safe', async () => {
  const sb = shot()
  const original = globalThis.fetch
  let unblock!: () => void
  let requested!: () => void
  const started = new Promise<void>(resolve => { requested = resolve })
  const pending = new Promise<void>(resolve => { unblock = resolve })
  globalThis.fetch = async () => { requested(); await pending; return timedAudioSample() }
  try {
    const first = json(`/storyboards/${sb.id}/generate-audio`, 'POST', { replace: false })
    await started
    assert.equal((await json(`/storyboards/${sb.id}/generate-audio`, 'POST', { replace: false })).status, 409)
    await json(`/storyboards/${sb.id}`, 'PUT', { dialogue: '' })
    unblock()
    assert.equal((await first).status, 400)
    assert.equal(read(sb.id).audioUrl, null)
    globalThis.fetch = async () => { throw new Error('must not call provider') }
    assert.equal((await json(`/storyboards/${sb.id}/generate-audio`, 'POST', { replace: false })).status, 400)
  } finally { unblock(); globalThis.fetch = original }
})

test('economy mode persists, blocks ElevenLabs and builds the same audio directions for video and PDF', async () => {
  assert.equal((await json(`/episodes/${episode.id}`, 'PUT', { audio_mode: 'native' })).status, 200)
  const ep = db.select().from(schema.episodes).where(eq(schema.episodes.id, episode.id)).get()!
  assert.equal(ep.audioMode, 'native')
  const sb = shot()
  assert.equal((await json(`/storyboards/${sb.id}/generate-audio`, 'POST', { replace: false })).status, 400)
  const prompt = nativeAudioPrompt(sb, [{ name: 'Rani', voiceDirection: 'Hangat dan lembut.' }], 'id')
  assert.match(prompt, /Rani: Hangat dan lembut/)
  assert.match(prompt, /EXACT DIALOGUE/)
  assert.match(prompt, /Rani: \[calm\] Halo/)
  assert.match(nativeAudioPrompt({ dialogue: '' }, [], 'id'), /NO SPEECH/)
  assert.equal(supportsNativeAudio('runpod', 'runpod-comfyui'), false)
  assert.equal(supportsNativeAudio('volcengine', 'doubao-seedance-2-0-260128'), true)
  assert.equal(supportsNativeAudio('minimax', 'MiniMax-H3'), true)
  assert.equal((await json(`/episodes/${episode.id}`, 'PUT', { audio_mode: 'invalid' })).status, 400)
})

test('economy video submission includes voice directions and dialogue without requiring reference audio', async () => {
  const config = db.insert(schema.aiServiceConfigs).values({ serviceType: 'video', name: 'Native test', provider: 'minimax',
    baseUrl: 'https://example.test', apiKey: 'fake-video-key', model: JSON.stringify(['MiniMax-H3']), createdAt: ts, updatedAt: ts }).returning().get()
  const sb = shot()
  const original = globalThis.fetch
  let received: any
  globalThis.fetch = async (_input, init) => { received = JSON.parse(init!.body as string); return Response.json({ error: 'test provider stopped' }, { status: 400 }) }
  try {
    const response = await json('/tasks', 'POST', { type: 'video', storyboard_id: sb.id, config_id: config.id,
      prompt: '#Rani walks in a garden.', model: 'MiniMax-H3', reference_audio_urls: ['static/missing-audio.wav'], generate_audio: false })
    assert.equal(response.status, 201, await response.clone().text())
    const data = (await response.json()).data
    for (let attempt = 0; attempt < 50; attempt++) {
      const task = db.select().from(schema.sysTask).where(eq(schema.sysTask.id, data.id)).get()!
      if (task.status !== 'processing') break
      await new Promise(resolve => setTimeout(resolve, 20))
    }
    assert.ok(received, 'provider request was built')
    const text = received.content.find((item: any) => item.type === 'text').text
    assert.match(text, /NATIVE VIDEO AUDIO/)
    assert.match(text, /Suara hangat, artikulasi jelas/)
    assert.match(text, /Rani: \[calm\] Halo/)
    assert.doesNotMatch(text, /#Rani/)
    assert.equal(received.content.some((item: any) => item.type === 'audio_url'), false)
  } finally { globalThis.fetch = original }
})

test('unsupported economy video providers fail before creating a paid task', async () => {
  const config = db.insert(schema.aiServiceConfigs).values({ serviceType: 'video', name: 'RunPod test', provider: 'runpod',
    baseUrl: 'https://example.test', apiKey: 'fake-key', model: JSON.stringify(['runpod-comfyui']), createdAt: ts, updatedAt: ts }).returning().get()
  const before = db.select().from(schema.sysTask).all().length
  const response = await json('/tasks', 'POST', { type: 'video', storyboard_id: shot().id, config_id: config.id, prompt: 'Garden view' })
  assert.equal(response.status, 400)
  assert.match(await response.text(), /Mode hemat/)
  assert.equal(db.select().from(schema.sysTask).all().length, before)
})

test.after(async () => {
  db.$client.close()
  assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep))
  await fs.rm(root, { recursive: true, force: true })
})
