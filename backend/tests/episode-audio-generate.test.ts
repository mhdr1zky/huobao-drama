import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { splitDialogueTakes } from '../src/services/elevenlabs-dialogue.js'
import { alignEpisodeDialogue } from '../src/services/episode-dialogue-alignment.js'

test('a missing reply requires complete, non-overlapping timing evidence and 85% word agreement', () => {
  const lines = ['A: Aku sudah tahu kamu akan datang besok.', 'B: Iya.']
  const words = 'Aku sudah tahu kamu akan datang besok'.split(' ').map((text, i) =>
    ({ type: 'word', text, start: i / 10, end: i / 10 + 0.09 }))
  const first = { startMs: 0, endMs: 700, words: [] }
  const second = { startMs: 800, endMs: 950, words: [] }
  for (const timings of [undefined, [first], [first, { ...second, startMs: 600 }], [first, { ...second, endMs: 1100 }]]) {
    assert.throws(() => alignEpisodeDialogue(lines, words, 1000, 'id', timings), /Giliran 2.*Iya/)
  }
  assert.throws(() => alignEpisodeDialogue(lines, words.slice(1), 1000, 'id', [first, second]), /85%/)
})

test('splits Text to Dialogue requests at turn boundaries and prevalidates an oversized turn', () => {
  const inputs = [1200, 900, 1100, 700].map((size, index) => ({
    text: 'x'.repeat(size), voice_id: index % 2 ? 'b' : 'a',
  }))
  assert.deepEqual(splitDialogueTakes(inputs), [[inputs[0]], [inputs[1], inputs[2]], [inputs[3]]])
  assert.deepEqual(splitDialogueTakes(Array.from({ length: 11 }, (_, index) => ({
    voice_id: String(index), text: 'hi',
  }))).map(batch => batch.length), [10, 1])
  assert.throws(() => splitDialogueTakes([{ voice_id: 'a', text: 'x'.repeat(2001) }]), /Giliran dialog 1/)
})

test('generates one take, measures the final WAV, and keeps a revision if verification fails', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'huobao-aligned-audio-'))
  process.env.SQLITE_PATH = path.join(root, 'test.sqlite3')
  process.env.STORAGE_PATH = path.join(root, 'static')
  process.env.HUOBAO_DATA_DIR = root
  process.env.MYSQL_AUTO_IMPORT = 'false'
  let close: (() => void) | undefined
  t.after(async () => {
    close?.()
    await fs.rm(root, { recursive: true, force: true })
  })
  const { checkFfmpegSuite, ffmpeg } = await import('../src/utils/ffmpeg.js')
  const suite = await checkFfmpegSuite()
  if (!suite.ffmpeg || !suite.ffprobe) return t.skip('FFmpeg and FFprobe are required')
  const { db, schema } = await import('../src/db/index.js')
  close = () => db.$client.close()
  const { addElevenLabsApiKeys, getElevenLabsSettings, removeElevenLabsApiKey, setElevenLabsPrimaryKey } = await import('../src/services/elevenlabs.js')
  const { setGeminiTtsKey } = await import('../src/services/gemini-tts.js')
  const { default: route } = await import('../src/routes/episode-audio.js')
  const { localShotTimings } = await import('../src/services/episode-audio.js')
  const { shotLipSyncPrompt } = await import('../src/services/shot-lip-sync.js')
  const app = new Hono().route('/episodes/:id/audio-master', route)
  const timestamp = new Date().toISOString()
  const timestamps = { createdAt: timestamp, updatedAt: timestamp }
  const episode = db.insert(schema.episodes).values({
    ...timestamps, dramaId: 1, episodeNumber: 1, title: 'Test',
  }).returning().get()
  for (const name of ['A', 'B']) {
    const actor = db.insert(schema.characters).values({ ...timestamps, dramaId: 1, name, voiceId: `voice-${name}` }).returning().get()
    db.insert(schema.episodeCharacters).values({ episodeId: episode.id, characterId: actor.id, createdAt: timestamp }).run()
  }
  db.insert(schema.storyboards).values([
    { ...timestamps, episodeId: episode.id, storyboardNumber: 1, dialogue: 'A: [calm] Halo.' },
    { ...timestamps, episodeId: episode.id, storyboardNumber: 2, duration: 1,
      soundEffect: '[SFX 0.300-0.800] Helmet buckle clicks.' },
    { ...timestamps, episodeId: episode.id, storyboardNumber: 3, dialogue: 'B: Selamat datang.' },
  ]).run()
  setElevenLabsPrimaryKey('fixture-api-key')
  addElevenLabsApiKeys(['fixture-backup-key'])

  const take = path.join(root, 'take.wav')
  await new Promise<void>((resolve, reject) => {
    ffmpeg('sine=frequency=450:duration=3:sample_rate=48000').inputFormat('lavfi')
      .audioFilters("volume=0:enable='between(t,1,2)'").audioCodec('pcm_s16le')
      .output(take).on('end', () => resolve()).on('error', reject).run()
  })
  const audio = (await fs.readFile(take)).toString('base64')
  const effect = path.join(root, 'effect.wav')
  const finish = (command: ReturnType<typeof ffmpeg>) => new Promise<void>((resolve, reject) => {
    command.on('end', () => resolve()).on('error', reject).run()
  })
  await finish(ffmpeg('sine=frequency=720:duration=0.5:sample_rate=48000').inputFormat('lavfi').output(effect))
  const effectBytes = await fs.readFile(effect)
  let ttsCalls = 0
  let sfxCalls = 0
  let scribeCalls = 0
  let mismatched = false
  let longShot = false
  let omitEighth = false
  const replies = ['Aku', 'sudah', 'tahu', 'kamu', 'akan', 'datang', 'besok']
  let rejectDialogue = true
  const geminiTurns: { text: string; voice: string; style: string }[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url === 'https://generativelanguage.googleapis.com/v1beta/interactions') {
      assert.equal(new Headers(init.headers).get('x-goog-api-key'), 'gemini-fixture-key')
      const request = JSON.parse(init.body as string)
      assert.equal(request.model, 'gemini-3.8-flash-tts')
      const [line] = request.input[0].content
      geminiTurns.push({ text: line.text, voice: request.generation_config.speech_config[0].voice,
        style: line.annotations[0].style })
      return Response.json({ steps: [{ type: 'model_output', content: [{ type: 'audio', data: effectBytes.toString('base64') }] }] })
    }
    if (url.includes('/text-to-dialogue/')) {
      ttsCalls++
      const inputs: { voice_id: string; text: string }[] = JSON.parse(init.body as string).inputs
      if (!longShot && inputs.length === 1) return Response.json({ audio_base64: audio })
      if (omitEighth) {
        assert.equal(inputs.length, 8)
        return Response.json({ audio_base64: audio, voice_segments: inputs.map((input, i) => ({
          dialogue_input_index: i, voice_id: input.voice_id,
          start_time_seconds: i === 7 ? 2.12 : i / 10,
          end_time_seconds: i === 7 ? 2.6 : i / 10 + 0.09,
        })) })
      }
      assert.ok(inputs.reduce((size, input) => size + input.text.length, 0) <= 2000)
      assert.deepEqual(inputs.map(input => input.voice_id), longShot
        ? [ttsCalls === 1 ? 'voice-A' : 'voice-B'] : ['voice-A', 'voice-B'])
      if (rejectDialogue) {
        return new Headers(init.headers).get('xi-api-key') === 'fixture-api-key'
          ? Response.json({ detail: { code: 'insufficient_credits' } }, { status: 402 })
          : Response.json({ detail: { code: 'voice_access_denied' } }, { status: 403 })
      }
      return Response.json({ audio_base64: audio })
    }
    if (url.includes('/sound-generation')) {
      sfxCalls++
      assert.equal(JSON.parse(init.body as string).duration_seconds, 0.5)
      return new Response(new Uint8Array(effectBytes), { headers: { 'content-type': 'audio/wav' } })
    }
    assert.match(url, /\/speech-to-text$/)
    scribeCalls++
    const form = init.body as FormData
    assert.equal(form.get('model_id'), 'scribe_v2')
    assert.equal(form.get('timestamps_granularity'), 'word')
    assert.ok(form.get('file') instanceof Blob)
    if (omitEighth) return Response.json({ words: replies.map((text, i) => ({
      type: 'word', text, start: i / 10, end: i / 10 + 0.09,
    })) })
    if (longShot) return Response.json({ words: [
      { type: 'word', text: 'Halo', start: 0.25, end: 0.65 },
      { type: 'word', text: 'Selamat', start: 3.40, end: 3.60 },
      { type: 'word', text: 'datang', start: 3.62, end: 3.82 },
    ] })
    const offset = scribeCalls === 1 ? 0 : 1
    return Response.json({ words: [
      { type: 'word', text: 'Halo', start: 0.25, end: 0.65 },
      { type: 'word', text: mismatched ? 'Salah' : 'Selamat', start: 2.12 + offset, end: 2.34 + offset },
      { type: 'word', text: 'datang', start: 2.36 + offset, end: 2.6 + offset },
    ] })
  })

  const base = `/episodes/${episode.id}/audio-master`
  const send = (route: string, data: object) => app.request(base + route, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data),
  })
  const denied = await send('/generate', { include_sfx: true })
  assert.equal(denied.status, 400)
  const { message } = await denied.json()
  assert.match(message, /^Pembuatan dialog \(bagian 1\/1\) gagal\./)
  assert.match(message, /Key utama — kredit tidak mencukupi/)
  assert.match(message, /Key cadangan 1 — ElevenLabs \(403\)\. API key ini tidak punya izin mengakses Voice ID tersimpan/)
  assert.equal(ttsCalls, 2)
  assert.equal(scribeCalls, 0)
  assert.equal(sfxCalls, 0)
  rejectDialogue = false
  ttsCalls = 0

  const response = await send('/generate', { include_sfx: true })
  const generated = await response.json()
  assert.equal(response.status, 200, JSON.stringify(generated))
  assert.equal(ttsCalls, 1)
  assert.equal(scribeCalls, 2)
  assert.equal(sfxCalls, 1)
  const state = generated.data
  const [first, silent, third] = state.revision.timeline
  assert.ok(first.endMs > 1000 && first.endMs < 2000)
  assert.equal(silent.endMs - silent.startMs, 1000)
  const { resolveMediaAbsPath } = await import('../src/services/ffmpeg-audio-mix.js')
  const peak = async (start: number) => {
    const clip = path.join(root, `effect-${start}.pcm`)
    await finish(ffmpeg(resolveMediaAbsPath(silent.audioUrl)).setStartTime(start).setDuration(0.1)
      .audioChannels(1).audioCodec('pcm_s16le').format('s16le').output(clip))
    const samples = await fs.readFile(clip)
    let max = 0
    for (let i = 0; i + 1 < samples.length; i += 2) max = Math.max(max, Math.abs(samples.readInt16LE(i)))
    return max
  }
  assert.equal(await peak(0.1), 0)
  assert.ok(await peak(0.4) > 100)
  assert.deepEqual(third.turns[0].words.map((word: { startMs: number }) => word.startMs), [3120, 3360])
  assert.match(shotLipSyncPrompt(third.dialogue, {
    timings: localShotTimings(third), segment: { startSec: 0, endSec: 5 },
  }), /Word timing: Selamat/)

  mismatched = true
  const rejected = await send('/verify', { version: state.version })
  assert.equal(rejected.status, 400)
  assert.equal((await (await app.request(base)).json()).data.revision.id, state.revision.id)
  mismatched = false
  const rechecked = await send('/verify', { version: state.version })
  assert.equal(rechecked.status, 200)
  assert.equal((await rechecked.json()).data.revision.audioUrl, state.revision.audioUrl)
  assert.equal(ttsCalls, 1)

  const current = (await (await app.request(base)).json()).data
  assert.equal((await send('/release', { version: current.version })).status, 200)
  const { version } = (await (await app.request(base)).json()).data
  const prepare = async (turn: number, replace = false) => {
    const response = await send('/dialogue-turn', { version, turn, replace })
    const result = await response.json()
    assert.equal(response.status, 200, JSON.stringify(result))
    return result.data
  }
  ttsCalls = scribeCalls = 0
  const clips = [await prepare(0), await prepare(1)]
  assert.deepEqual(await prepare(0), clips[0])
  assert.equal(ttsCalls, 2)
  await prepare(1, true)
  assert.equal(ttsCalls, 3)
  const build = () => send('/generate', { include_sfx: false, timeline: { version, clips } })
  assert.equal((await build()).status, 400)
  clips[1] = await prepare(1)
  const assembled = await build()
  const master = await assembled.json()
  assert.equal(assembled.status, 200, JSON.stringify(master))
  assert.deepEqual(master.data.revision.timeline.map((shot: any) => shot.turns), [
    [{ startMs: 0, endMs: 3000 }], [], [{ startMs: 4000, endMs: 7000 }],
  ])
  assert.equal(ttsCalls, 3)
  assert.equal(scribeCalls, 0)
  assert.equal((await send('/release', { version: master.data.version })).status, 200)
  scribeCalls = 0
  mismatched = true
  assert.equal((await send('/generate', { include_sfx: false })).status, 400)
  assert.equal(scribeCalls, 1)
  assert.equal((await (await app.request(base)).json()).data.revision, null)

  omitEighth = true
  db.update(schema.storyboards).set({ dialogue: replies.map(word => `A: ${word}`).join('\n') })
    .where(eq(schema.storyboards.id, first.shotId)).run()
  db.update(schema.storyboards).set({ dialogue: 'B: Iya.' }).where(eq(schema.storyboards.id, third.shotId)).run()
  const recovered = await send('/generate', { include_sfx: false })
  const result = await recovered.json()
  assert.equal(recovered.status, 200, JSON.stringify(result))
  assert.equal(result.data.revision.timeline[0].turns.length, 7)
  assert.equal(result.data.revision.timeline[0].turns[6].words[0].text, 'besok')
  assert.deepEqual(result.data.revision.timeline[2].turns, [{ startMs: 3120, endMs: 3600, words: [] }])
  assert.equal((await send('/release', { version: result.data.version })).status, 200)
  omitEighth = false

  longShot = true
  ttsCalls = 0
  scribeCalls = 0
  const tag = `[${'delivery '.repeat(140)}]`
  db.update(schema.storyboards).set({ dialogue: `A: ${tag} Halo.\nB: ${tag} Selamat datang.` })
    .where(eq(schema.storyboards.id, first.shotId)).run()
  db.update(schema.storyboards).set({ dialogue: '' }).where(eq(schema.storyboards.id, third.shotId)).run()
  const multiResponse = await send('/generate', { include_sfx: false })
  const multi = await multiResponse.json()
  assert.equal(multiResponse.status, 200, JSON.stringify(multi))
  assert.equal(ttsCalls, 2)
  assert.equal(scribeCalls, 2)
  assert.deepEqual(multi.data.revision.timeline[0].turns.map((turn: { startMs: number }) => turn.startMs), [250, 3400])

  assert.equal((await send('/release', { version: multi.data.version })).status, 200)
  setGeminiTtsKey('gemini-fixture-key')
  ttsCalls = scribeCalls = sfxCalls = 0
  const geminiResponse = await send('/generate', { provider: 'gemini', include_sfx: true })
  const gemini = await geminiResponse.json()
  assert.equal(geminiResponse.status, 200, JSON.stringify(gemini))
  assert.equal(gemini.data.revision.audioName, 'audio-induk-gemini.wav')
  assert.deepEqual(geminiTurns.map(turn => turn.text), ['Halo.', 'Selamat datang.'])
  assert.notEqual(geminiTurns[0].voice, geminiTurns[1].voice)
  assert.match(geminiTurns[0].style, /delivery/)
  assert.deepEqual(gemini.data.revision.timeline[0].turns, [{ startMs: 0, endMs: 500 }, { startMs: 500, endMs: 1000 }])
  assert.equal(sfxCalls, 1)
  assert.equal(ttsCalls, 0)
  assert.equal(scribeCalls, 0)

  assert.equal((await send('/release', { version: gemini.data.version })).status, 200)
  for (const key of getElevenLabsSettings().keys) removeElevenLabsApiKey(key.id)
  const requestedSfx = await send('/generate', { provider: 'gemini', include_sfx: true })
  assert.equal(requestedSfx.status, 400)
  assert.match((await requestedSfx.json()).message, /Efek suara memerlukan API key ElevenLabs/)
  assert.equal(geminiTurns.length, 2)
  const dialogueOnly = await send('/generate', { provider: 'gemini', include_sfx: false })
  assert.equal(dialogueOnly.status, 200, await dialogueOnly.text())
  assert.equal(geminiTurns.length, 4)
  assert.equal(sfxCalls, 1)
})
