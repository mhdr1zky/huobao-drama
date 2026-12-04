import { test } from 'node:test'
import assert from 'node:assert/strict'
import { db, schema } from '../src/db/index.js'
import { eq } from 'drizzle-orm'
import { importStoryboardsForEpisode } from '../src/services/storyboard-import.js'
import { sanitizeShotTags } from '../src/agents/tools/storyboard-tools.js'
import { now } from '../src/utils/response.js'

test('Storyboard import service normalizes and inserts shots with character/scene bindings', async () => {
  const ts = now()
  // 1. Buat drama & episode dummy untuk testing
  const [drama] = await db.insert(schema.dramas).values({
    title: 'Drama Test Storyboard Import',
    type: 'modern',
    status: 'draft',
    createdAt: ts,
    updatedAt: ts,
  }).returning()

  const [ep] = await db.insert(schema.episodes).values({
    dramaId: drama.id,
    episodeNumber: 1,
    title: 'Episode 1 Test Storyboard',
    content: 'Teks naskah original',
    scriptContent: '## S01 | Ruang Tamu | Malam\nRangga: Halo dunia',
    createdAt: ts,
    updatedAt: ts,
  }).returning()

  // 2. Buat karakter & scene di database
  const [charRangga] = await db.insert(schema.characters).values({
    dramaId: drama.id,
    name: 'Rangga',
    role: 'Protagonis',
    createdAt: ts,
    updatedAt: ts,
  }).returning()

  const [sceneRuangTamu] = await db.insert(schema.scenes).values({
    dramaId: drama.id,
    location: 'Ruang Tamu',
    time: 'Malam',
    prompt: 'Interior ruang tamu minimalis modern',
    createdAt: ts,
    updatedAt: ts,
  }).returning()

  // 3. Import payload storyboard
  const payload = {
    replace_existing: true,
    storyboards: [
      {
        shot_number: 1,
        title: 'Pembuka - Rangga Tiba',
        location: 'Ruang Tamu',
        time: 'Malam',
        shot_type: 'Wide Shot',
        angle: 'Eye-level',
        movement: 'Slow zoom in',
        characters: ['Rangga'],
        description: 'Rangga melangkah masuk ke ruang tamu yang gelap gulita.',
        dialogue: 'Rangga: "Ada orang?"',
        sound_effect: '0–2 dtk: langkah sepatu di lantai kayu.',
        bgm_prompt: 'NO_MUSIC',
        atmosphere: 'Dingin dan misterius',
        image_prompt: 'Cinematic film still, wide shot of handsome man stepping into dark modern room',
        video_prompt: 'Slow camera push in as man enters dark room, cinematic lighting',
        duration: 4,
      },
      {
        shot_number: 2,
        title: 'Ekspresi Tajam',
        location: 'Ruang Tamu',
        time: 'Malam',
        shot_type: 'Close-up',
        angle: 'Low angle',
        movement: 'Static',
        characters: ['Rangga'],
        description: 'Kamera menyorot wajah Rangga yang penuh amarah.',
        atmosphere: 'Tegang dramatis',
        image_prompt: 'Cinematic close-up portrait of angry man, sharp jawline, 8k',
        video_prompt: 'Static close-up of man staring angrily, intense eye movement',
        duration: 5,
      },
    ],
  }

  const result = await importStoryboardsForEpisode(ep.id, payload)

  assert.equal(result.created, 2)
  assert.equal(result.totalDuration, 9)
  assert.equal(result.characterLinksCreated, 2)

  // Verifikasi baris di tabel storyboards
  const savedSbs = await db.select().from(schema.storyboards)
    .where(eq(schema.storyboards.episodeId, ep.id))
  assert.equal(savedSbs.length, 2)

  const shot1 = savedSbs.find(s => s.storyboardNumber === 1)
  assert.ok(shot1)
  assert.equal(shot1.title, 'Pembuka - Rangga Tiba')
  assert.equal(shot1.sceneId, sceneRuangTamu.id)
  assert.equal(shot1.duration, 4)
  assert.equal(shot1.dialogue, 'Rangga: "Ada orang?"')
  assert.equal(shot1.soundEffect, '0–2 dtk: langkah sepatu di lantai kayu.')
  assert.equal(shot1.bgmPrompt, 'NO_MUSIC')

  // Verifikasi relasi karakter
  const shot1CharLinks = await db.select().from(schema.storyboardCharacters)
    .where(eq(schema.storyboardCharacters.storyboardId, shot1.id))
  assert.equal(shot1CharLinks.length, 1)
  assert.equal(shot1CharLinks[0].characterId, charRangga.id)

  // Verifikasi relasi episodeCharacters
  const epCharLinks = await db.select().from(schema.episodeCharacters)
    .where(eq(schema.episodeCharacters.episodeId, ep.id))
  assert.ok(epCharLinks.some(l => l.characterId === charRangga.id))
})

test('sanitizeShotTags converts Chinese shot tags to Shot tags', () => {
  const input = '【镜头1】 Dust particles dance in the sunlight. 【镜头2】 Sun Jiao stands over him. 【镜头3】 Close-up on cold face.'
  const sanitized = sanitizeShotTags(input, 'id')
  assert.equal(sanitized, '【Shot 1】 Dust particles dance in the sunlight. 【Shot 2】 Sun Jiao stands over him. 【Shot 3】 Close-up on cold face.')

  // Mempertahankan jika bahasa zh
  const zhOutput = sanitizeShotTags(input, 'zh')
  assert.equal(zhOutput, input)

  // Variasi bracket siku [镜头1] dan 镜头1:
  assert.equal(sanitizeShotTags('[镜头1] Aksi', 'en'), '【Shot 1】 Aksi')
  assert.equal(sanitizeShotTags('镜头2: Suara', 'en'), 'Shot 2: Suara')
})
