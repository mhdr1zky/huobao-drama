import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { db, schema } from '../db/index.js'
import { checkFfmpegSuite, ffmpeg } from '../utils/ffmpeg.js'
import { STORAGE_ROOT } from '../utils/paths.js'
import { now } from '../utils/response.js'
import { alignFrameCount17kPlus5 } from './audio-chunking.js'
import { parseDialogueLine } from './elevenlabs-dialogue.js'
import { cutWav, getEpisodeAudioRevision, matchesLockedShot } from './episode-audio.js'
import { resolveMediaAbsPath } from './ffmpeg-audio-mix.js'
import { canContinueScene, previousSceneShot } from './scene-anchor.js'
import { dialogueLines } from './shot-lip-sync.js'
import { validateDialogueFraming } from './storyboard-draft.js'
import { cameraDirection, customCamera } from '../../../shared/camera-framing.mjs'
import { checkShotActionTiming, offsetShotActionTimings } from './shot-action-timing.js'
import { customOpeningMessage, shotVisualContinuityPrompt } from './shot-visual-continuity.js'

export const MULTISHOT_FPS = 24
export const MULTISHOT_MAX_FRAMES = 345
export type MultishotOpening = 'keyframe' | 'continue'

const { episodes, storyboards, characters, storyboardCharacters, sysTask } = schema
const nameKey = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase()
const seconds = (ms: number) => (ms / 1000).toFixed(3)
const promptTime = (ms: number) => `00:${seconds(ms).padStart(6, '0')}`
const neutralizeReferences = (text: string) => text.replace(/(?:@图片|<Picture\s+)\d+>?/gi, '').trim()

function multishotContext(episodeId: number) {
  const episode = db.select().from(episodes).where(and(eq(episodes.id, episodeId), isNull(episodes.deletedAt))).get()
  const revision = getEpisodeAudioRevision(episodeId)
  if (!episode || episode.audioMode === 'native' || !revision) throw new Error('Kunci Audio Induk dalam mode audio terpisah terlebih dahulu.')
  const all = db.select().from(storyboards).where(and(eq(storyboards.episodeId, episodeId), isNull(storyboards.deletedAt)))
    .orderBy(asc(storyboards.storyboardNumber), asc(storyboards.id)).all()
  return { episode, revision, all }
}

function clipFrameCount(startMs: number, endMs: number) {
  return alignFrameCount17kPlus5((endMs - startMs) / 1000, MULTISHOT_FPS)
}

export function suggestDialogueMultishot(episodeId: number, focusShotId: number) {
  const { all, revision } = multishotContext(episodeId)
  const focus = all.findIndex(shot => shot.id === focusShotId)
  if (focus < 0) return null
  const timeline = new Map(revision.timeline.map(item => [item.shotId, item]))
  const shots = all.map(shot => {
    const timing = timeline.get(shot.id)
    const speakers = new Set(dialogueLines(shot.dialogue ?? '').flatMap(line => {
      const turn = parseDialogueLine(line)
      return turn && !turn.offscreen ? [nameKey(turn.speaker)] : []
    }))
    return { shot, timing: matchesLockedShot(shot, timing) ? timing : undefined, speakers }
  })
  if (!shots[focus].timing) throw new Error('Potongan kamera ini berubah. Kunci ulang Audio Induk.')

  for (let start = 0; start <= focus; start++) {
    const first = shots[start]
    if (!first.timing || first.speakers.size !== 1) continue
    const speakers = new Set(first.speakers)
    let lastSpeech = start
    for (let end = start + 1; end < shots.length; end++) {
      const previous = shots[end - 1]
      const next = shots[end]
      if (!next.timing || next.speakers.size > 1 || next.timing.startMs !== previous.timing?.endMs
        || !canContinueScene(previous.shot, next.shot)
        || clipFrameCount(first.timing.startMs, next.timing.endMs) > MULTISHOT_MAX_FRAMES) break
      if (!next.speakers.size) continue
      lastSpeech = end
      for (const speaker of next.speakers) speakers.add(speaker)
    }
    if (speakers.size < 2) continue
    if (lastSpeech < focus) {
      start = lastSpeech
      continue
    }
    const opening: MultishotOpening = first.shot.firstFrameImage ? 'keyframe' : 'continue'
    if (opening === 'continue' && first.shot.visualContinuity?.customOpening) {
      throw new Error(customOpeningMessage(first.shot.storyboardNumber))
    }
    if (opening === 'continue' && !previousSceneShot(first.shot)?.lastFrameImage) {
      throw new Error(`Siapkan gambar pembuka pada potongan kamera ${first.shot.storyboardNumber}.`)
    }
    const shotIds = all.slice(start, lastSpeech + 1).map(shot => shot.id)
    return { selection: { shotIds, opening }, plan: planMultishot(episodeId, shotIds, opening) }
  }
  return null
}

export function planMultishot(episodeId: number, shotIds: number[], opening: MultishotOpening) {
  const { episode, revision, all } = multishotContext(episodeId)
  const index = all.findIndex(shot => shot.id === shotIds[0])
  const selected = index < 0 ? [] : all.slice(index, index + shotIds.length)
  if (selected.length < 2 || selected.length !== shotIds.length || selected.some((shot, i) => shot.id !== shotIds[i])) {
    throw new Error('Pilih setidaknya dua shot berurutan dalam episode ini.')
  }
  if (selected.some((shot, i) => i && !canContinueScene(selected[i - 1], shot))) {
    throw new Error('Pilih shot dari satu adegan. Mulai klip baru saat pindah lokasi atau waktu.')
  }
  const timelineById = new Map(revision.timeline.map(item => [item.shotId, item]))
  const timeline = selected.map(shot => {
    const item = timelineById.get(shot.id)
    if (!item || !matchesLockedShot(shot, item)) throw new Error(`Shot ${shot.storyboardNumber} berubah. Kunci ulang Audio Induk.`)
    return item
  })
  if (timeline.some((item, i) => i && timeline[i - 1].endMs !== item.startMs)) {
    throw new Error('Rentang audio shot harus tersambung. Kunci ulang Audio Induk setelah mengubah urutan shot.')
  }
  const startMs = timeline[0].startMs
  const endMs = timeline[timeline.length - 1].endMs
  const frameCount = clipFrameCount(startMs, endMs)
  if (frameCount > MULTISHOT_MAX_FRAMES) throw new Error('Klip melebihi 345 frame. Pilih batas klip di jeda sebelumnya.')

  const first = selected[0]
  for (const [i, shot] of selected.entries()) {
    if (shot.visualContinuity?.customOpening && (!shot.firstFrameImage || (i === 0 && opening !== 'keyframe'))) {
      throw new Error(customOpeningMessage(shot.storyboardNumber))
    }
  }
  if (opening === 'continue' && first.firstFrameImage) {
    throw new Error('Shot pertama sudah punya still pembuka. Pilih still tersebut atau hapus acuannya untuk melanjutkan dari frame akhir.')
  }
  const predecessor = opening === 'continue' ? previousSceneShot(first) : undefined
  const openingUrl = opening === 'keyframe' ? first.firstFrameImage : predecessor?.lastFrameImage
  if (!openingUrl) throw new Error(opening === 'continue'
    ? 'Frame akhir shot sebelumnya belum tersedia. Pilih still pembuka atau siapkan frame akhir.'
    : 'Tetapkan still pembuka pada shot pertama sebelum membuat pratinjau multishot.')
  const openingSource = predecessor ? { shotId: predecessor.id, video: predecessor.videoUrl || predecessor.composedVideoUrl } : undefined

  const cast = db.select().from(characters).where(and(eq(characters.dramaId, episode.dramaId), isNull(characters.deletedAt)))
    .orderBy(asc(characters.id)).all()
  const bound = db.select().from(storyboardCharacters).where(inArray(storyboardCharacters.storyboardId, shotIds)).all()
  const used = new Set<number>()
  const shots = timeline.map((item, i) => {
    const shot = selected[i]
    const shotType = shot.shotType?.trim() || (item.dialogue.trim() ? 'Medium Close-up' : null)
    validateDialogueFraming({ shot_number: shot.storyboardNumber ?? i + 1,
      shot_type: shotType ?? undefined, dialogue: item.dialogue, video_prompt: shot.videoPrompt ?? undefined })
    const actionIssue = checkShotActionTiming(shot.videoPrompt, shot.storyboardNumber, item)
    if (actionIssue) throw new Error(actionIssue)
    const turns = dialogueLines(item.dialogue).map((line, index) => {
      const turn = parseDialogueLine(line)
      if (!turn || !item.turns[index]) throw new Error(`Dialog shot ${shot.storyboardNumber} berubah. Kunci ulang Audio Induk.`)
      if (!turn.offscreen) {
        const matches = cast.filter(character => nameKey(character.name) === nameKey(turn.speaker))
        if (matches.length !== 1) throw new Error(`Cocokkan penutur ${turn.speaker} dengan satu karakter proyek.`)
        used.add(matches[0].id)
      }
      const timing = item.turns[index]
      return { speaker: turn.speaker, text: turn.text, offscreen: turn.offscreen,
        startMs: timing.startMs - startMs, endMs: timing.endMs - startMs,
        words: timing.words?.map(word => ({ text: word.text, startMs: word.startMs - startMs, endMs: word.endMs - startMs })) }
    })
    const visual = offsetShotActionTimings(
      neutralizeReferences(shot.videoPrompt || shot.description || shot.title || ''), item.startMs - startMs,
    )
    if (!visual && !turns.length) throw new Error(`Tambahkan arahan visual pada shot ${shot.storyboardNumber}.`)
    const startFrame = Math.round((item.startMs - startMs) * MULTISHOT_FPS / 1000)
    const endFrame = Math.round((item.endMs - startMs) * MULTISHOT_FPS / 1000)
    if (endFrame <= startFrame) throw new Error(`Durasi shot ${shot.storyboardNumber} lebih pendek dari satu frame.`)
    return { shotId: shot.id, number: shot.storyboardNumber, startMs: item.startMs - startMs, endMs: item.endMs - startMs,
      startFrame, endFrame, audioUrl: item.audioUrl, turns, visual, facialContinuity: shot.facialContinuity,
      firstFrameUrl: shot.firstFrameImage, shotType, angle: shot.angle, sourceVideoUrl: shot.videoUrl,
      ...(shot.visualContinuity ? { visualContinuity: shot.visualContinuity } : {}) }
  })
  const refs = [{ url: openingUrl, label: 'Still pembuka' }]
  const castById = new Map(cast.map(character => [character.id, character]))
  for (const link of bound) if (castById.has(link.characterId)) used.add(link.characterId)
  for (const id of used) {
    const character = castById.get(id)!
    const face = character.faceImageUrl || character.imageUrl
    if (!face) throw new Error(`Tambahkan acuan wajah untuk ${character.name}.`)
    if (refs.some(ref => ref.url === face)) throw new Error(`Pilih acuan wajah tersendiri untuk ${character.name}.`)
    refs.push({ url: face, label: character.name })
  }
  for (const shot of shots.slice(1)) {
    if (shot.firstFrameUrl && !refs.some(ref => ref.url === shot.firstFrameUrl)) {
      refs.push({ url: shot.firstFrameUrl, label: `Still shot ${shot.number}` })
    }
  }
  if (refs.length > 9) throw new Error('Klip H3 mendukung maksimal 9 gambar. Kurangi shot atau acuan yang dipakai.')

  const prompt = [
    'r34l1sm',
    'Use <Picture 1> for the opening positions, screen direction and visible props. Preserve hair, face, wardrobe and props across camera cuts.',
    'Lip-sync to <Audio 1>. Each on-screen speaker articulates the words at the given times. Listening faces rest during the other voice and during pauses.',
    'Keep body gestures in speech pauses. Match eyelines to the conversation partner or the relevant prop. Use a single frontal view of each seated speaker for side-by-side conversations.',
    ...refs.slice(1).map((ref, i) => `<Picture ${i + 2}>: ${ref.label}.`),
    ...shots.map((shot, i) => {
      const refIndex = i ? refs.findIndex(ref => ref.url === shot.firstFrameUrl) : 0
      const camera = i ? 'Cut to' : 'Open on'
      const framing = [shot.shotType, shot.angle].filter(Boolean).join(', ') || (shot.turns.length ? 'a medium close-up' : 'the action')
      return [
        `[Shot ${i + 1}] At ${promptTime(shot.startMs)} ${camera} ${customCamera(selected[i].videoPrompt) ? 'the requested composition' : framing}.`,
        refIndex >= 0 ? `Frame composition follows <Picture ${refIndex + 1}>.` : '',
        cameraDirection(selected[i]),
        shot.visual, shot.facialContinuity, shotVisualContinuityPrompt(shot.visualContinuity),
        ...shot.turns.flatMap(turn => [
          `${promptTime(turn.startMs)}–${promptTime(turn.endMs)} ${turn.speaker}${turn.offscreen ? ' (off-screen)' : ''}: <d>${turn.text}</d>`,
          turn.words?.length ? `Word timing: ${turn.words.map(word => `${word.text} [${promptTime(word.startMs)}–${promptTime(word.endMs)}]`).join(', ')}` : '',
        ]),
      ].filter(Boolean).join('\n')
    }),
  ].join('\n\n')
  const plan = { episodeId, dramaId: episode.dramaId, configId: episode.videoConfigId, resolution: episode.resolution,
    revisionId: revision.id, masterAudioUrl: revision.audioUrl, startMs, endMs, frameCount, opening, openingSource, refs, shots, prompt }
  const version = createHash('sha256').update(JSON.stringify({ ...plan, revisionId: undefined, configId: undefined })).digest('hex')
  return { ...plan, version }
}

export type MultishotPlan = ReturnType<typeof planMultishot>

export async function reviewMultishotCuts(episodeId: number, taskId: number) {
  const task = db.select().from(sysTask).where(and(eq(sysTask.id, taskId), eq(sysTask.status, 'completed'))).get()
  const plan: MultishotPlan | undefined = JSON.parse(task?.params || '{}').multishot
  if (plan?.episodeId !== episodeId || !task?.localPath) throw new Error('Video multishot selesai belum tersedia.')
  if (!(await checkFfmpegSuite()).ffmpeg) throw new Error('Pemeriksaan potongan memerlukan FFmpeg.')
  const detected: number[] = []
  await new Promise<void>((resolve, reject) => {
    ffmpeg(resolveMediaAbsPath(task.localPath!), { timeout: 45 })
      .noAudio().videoFilters("select='gt(scene,0.2)',showinfo").format('null').output('-')
      .on('stderr', line => {
        const time = line.match(/\bpts_time:([\d.]+)/)?.[1]
        if (time) detected.push(Math.round(Number(time) * 1000))
      })
      .on('error', reject).on('end', () => resolve()).run()
  }).catch(() => { throw new Error('Potongan video gagal diukur. Periksa berkas render lokal.') })
  const available = new Set(detected)
  const cuts = plan.shots.slice(1).map(shot => {
    const match = [...available].sort((a, b) => Math.abs(a - shot.startMs) - Math.abs(b - shot.startMs))[0]
    const actualMs = match !== undefined && Math.abs(match - shot.startMs) <= 450 ? match : null
    if (actualMs !== null) available.delete(actualMs)
    return { shotNumber: shot.number, expectedMs: shot.startMs, actualMs }
  })
  return { cuts, extraCutsMs: [...available] }
}

export async function verifyMultishotMedia(plan: MultishotPlan) {
  const suite = await checkFfmpegSuite()
  if (!suite.ffmpeg || !suite.ffprobe) throw new Error('Multishot memerlukan FFmpeg dan FFprobe.')
  const files = [plan.masterAudioUrl, ...plan.shots.map(shot => shot.audioUrl), ...plan.refs.map(ref => ref.url)]
  for (const file of new Set(files)) {
    if (/^https?:\/\//i.test(file) || file.startsWith('data:image/')) continue
    const stat = await fs.stat(resolveMediaAbsPath(file)).catch(() => undefined)
    if (!stat?.isFile()) throw new Error('Berkas audio atau gambar multishot hilang. Periksa kembali aset dalam pratinjau.')
  }
}

export function pendingVideoForShots(shotIds: number[], exceptTaskId?: number) {
  return db.select({ id: sysTask.id }).from(sysTask).where(and(eq(sysTask.type, 'video'), eq(sysTask.status, 'processing'),
    exceptTaskId === undefined ? undefined : sql`${sysTask.id} <> ${exceptTaskId}`,
    sql`(${inArray(sysTask.storyboardId, shotIds)} OR EXISTS (
      SELECT 1 FROM json_each(CASE WHEN json_valid(${sysTask.params}) THEN ${sysTask.params} END, '$.multishot.shots') AS member
      WHERE ${inArray(sql`json_extract(member.value, '$.shotId')`, shotIds)}
    ))`)).get()
}

export async function prepareMultishotAudio(plan: MultishotPlan, folder: string) {
  const target = path.join(folder, 'audio-master-cut.wav')
  await cutWav(resolveMediaAbsPath(plan.masterAudioUrl), target, plan.startMs, plan.endMs)
  return target
}

export async function splitMultishotVideo(video: string, plan: MultishotPlan, basename: string) {
  const outputs: { shot: MultishotPlan['shots'][number]; url: string }[] = []
  try {
    for (const shot of plan.shots) {
      const url = `static/videos/${basename}-shot-${shot.shotId}.mp4`
      outputs.push({ shot, url })
      const output = path.join(STORAGE_ROOT, 'videos', path.basename(url))
      await new Promise<void>((resolve, reject) => {
        ffmpeg(video).input(resolveMediaAbsPath(shot.audioUrl))
          .videoFilters([`fps=${MULTISHOT_FPS}`, `trim=start_frame=${shot.startFrame}:end_frame=${shot.endFrame}`, 'setpts=PTS-STARTPTS'])
          .outputOptions(['-map 0:v:0', '-map 1:a:0', '-c:v libx264', '-preset fast', '-crf 18', '-pix_fmt yuv420p', '-c:a aac', '-movflags +faststart'])
          .output(output).on('end', () => resolve()).on('error', reject).run()
      })
    }
  } catch (error) {
    await Promise.all(outputs.map(({ url }) => fs.unlink(resolveMediaAbsPath(url)).catch(() => {})))
    throw error
  }
  return outputs
}

function planIsCurrent(plan: MultishotPlan) {
  try { return planMultishot(plan.episodeId, plan.shots.map(shot => shot.shotId), plan.opening).version === plan.version }
  catch { return false }
}

export function finishMultishot(task: typeof sysTask.$inferSelect, plan: MultishotPlan,
  fullUrl: string, params: Record<string, unknown>, outputs: Awaited<ReturnType<typeof splitMultishotVideo>>) {
  const timestamp = now()
  db.update(sysTask).set({ localPath: fullUrl,
    params: JSON.stringify({ ...params, multishotReview: planIsCurrent(plan) ? 'ready' : 'stale',
      multishotOutputs: outputs.map(({ url }) => url), resultDuration: (plan.endMs - plan.startMs) / 1000 }),
    status: 'completed', stage: 'completed', errorCode: null, errorMsg: null, completedAt: timestamp, updatedAt: timestamp,
  }).where(eq(sysTask.id, task.id)).run()
}

export async function approveMultishot(episodeId: number, taskId: number) {
  const task = db.select().from(sysTask).where(and(eq(sysTask.id, taskId), eq(sysTask.status, 'completed'))).get()
  const params = JSON.parse(task?.params || '{}')
  const plan: MultishotPlan | undefined = params.multishot
  if (!task || plan?.episodeId !== episodeId) throw new Error('Hasil multishot tidak ditemukan pada episode ini.')
  if (params.multishotApplied) return []
  const outputs: string[] = params.multishotOutputs || []
  if (outputs.length !== plan.shots.length || params.multishotReview !== 'ready') {
    throw new Error('Acuan klip berubah sebelum review. Buat pratinjau baru untuk merender ulang.')
  }
  for (const url of outputs) await fs.access(resolveMediaAbsPath(url))

  return db.transaction(tx => {
    const latest = tx.select({ params: sysTask.params }).from(sysTask).where(eq(sysTask.id, taskId)).get()
    if (latest?.params !== task.params) {
      if (JSON.parse(latest?.params || '{}').multishotApplied) return []
      throw new Error('Tugas multishot berubah. Muat ulang riwayat render.')
    }
    if (!planIsCurrent(plan) || pendingVideoForShots(plan.shots.map(shot => shot.shotId))) {
      throw new Error('Aset, storyboard, atau audio berubah, atau ada render lain yang masih berjalan.')
    }
    const timestamp = now()
    for (const [index, shot] of plan.shots.entries()) {
      const url = outputs[index]
      tx.update(storyboards).set({ videoUrl: url, composedVideoUrl: null, lipSyncVideoUrl: null,
        lastFrameImage: null, updatedAt: timestamp }).where(eq(storyboards.id, shot.shotId)).run()
      const firstFrameUrl = index ? shot.firstFrameUrl : plan.refs[0].url
      tx.insert(sysTask).values({
        type: 'video', storyboardId: shot.shotId, dramaId: plan.dramaId, provider: task.provider, model: task.model,
        configId: task.configId, configBaseUrl: task.configBaseUrl, prompt: task.prompt, localPath: url,
        status: 'completed', stage: 'completed', createdAt: timestamp, updatedAt: timestamp, completedAt: timestamp,
        params: JSON.stringify({ parentMultishotTaskId: task.id, firstFrameUrl,
          openingReference: index === 0 ? { frame: firstFrameUrl, source: plan.openingSource } : undefined,
          referenceImageUrls: plan.refs.filter((ref, refIndex) => refIndex > 0 || index === 0).map(ref => ref.url),
          dialogueAudioVersion: shot.audioUrl, resultDuration: (shot.endMs - shot.startMs) / 1000 }),
      }).run()
    }
    tx.update(sysTask).set({ params: JSON.stringify({ ...params, multishotApplied: true, multishotReview: 'applied' }),
      updatedAt: timestamp }).where(eq(sysTask.id, taskId)).run()
    return plan.shots.map((shot, index) => ({ shotId: shot.shotId, url: outputs[index] }))
  })
}
