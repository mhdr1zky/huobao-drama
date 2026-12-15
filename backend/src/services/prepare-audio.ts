import { and, eq, isNull } from 'drizzle-orm'
import { db, getInsertId, schema } from '../db/index.js'
import { now } from '../utils/response.js'
import { parseDialogueLine } from './elevenlabs-dialogue.js'
import { importScenes } from './asset-import.js'

type AudioShot = {
  location: string
  time: string
  description: string
  dialogue: string
  speaker?: string
  offscreen?: boolean
  duration: number
  soundEffect: string
  bgmPrompt: string
}

export function splitAudioScript(script: string) {
  const shots: AudioShot[] = []
  let location = '', time = ''
  let action: string[] = [], effects: string[] = [], music: string[] = []
  let structured = false
  function flush(turn?: NonNullable<ReturnType<typeof parseDialogueLine>>, label = '') {
    if (!turn && !action.length && !effects.length && !music.length) return
    const text = turn?.text || ''
    const duration = text ? Math.max(2, Math.ceil(Math.max(text.split(/\s+/).length / 2.5, text.length / 15) + 0.5)) : 3
    shots.push({
      location, time, description: action.join('\n') || turn?.speaker || location,
      speaker: turn?.speaker, offscreen: turn?.offscreen, duration,
      dialogue: turn ? label + ': "' + text + '"' : '',
      soundEffect: effects.join('\n'), bgmPrompt: music.join('\n'),
    })
    action = []; effects = []; music = []
  }
  for (const raw of script.split(/\r?\n/)) {
    const line = raw.trim().replace(/\*\*/g, '')
    if (!line) continue
    const scene = line.match(/^#{0,3}\s*S\d+\s*\|\s*(?:INT(?:\/EXT)?|EXT)\s*[·.-]?\s*([^|]+)\|\s*(.+)$/i)
    if (scene) {
      flush()
      structured = true
      location = scene[1].trim()
      time = scene[2].trim()
      continue
    }
    if (line.startsWith('#') || line.startsWith('```')) continue
    const cue = line.match(/^\[(SFX|BGM)\]\s*:?\s*(.+)$/i)
    if (cue) {
      (cue[1].toUpperCase() === 'SFX' ? effects : music).push(cue[2])
      continue
    }
    const turn = parseDialogueLine(line)
    if (!turn || !/^[\p{L}][\p{L}\p{M}\d .’'-]{0,49}$/u.test(turn.speaker)
      || /^(aksi|action|lokasi|location|waktu|time|judul|title|SFX|BGM|scene|adegan|catatan|https?)$/i.test(turn.speaker)) {
      action.push(line)
      continue
    }
    const direction = turn.text.match(/^\(([^)]+)\)\s*(.+)$/)
    if (direction) {
      action.push(turn.speaker + ' (' + direction[1] + ')')
      turn.text = direction[2].replace(/^["“](.*)["”]$/, '$1')
    }
    structured = true
    flush(turn, turn.speaker + (/\(O\.S\.\)\s*[:：]/i.test(line) ? ' (O.S.)' : ''))
  }
  flush()
  return structured ? shots : []
}

// A local, create-only pass. Reopening Audio must never invalidate recorded takes.
export function prepareAudio(episodeId: number) {
  return db.transaction(tx => {
    const ep = tx.select().from(schema.episodes).where(and(eq(schema.episodes.id, episodeId), isNull(schema.episodes.deletedAt))).get()
    if (!ep?.scriptContent?.trim()) throw new Error('Simpan naskah episode terlebih dahulu.')
    if (tx.select({ id: schema.storyboards.id }).from(schema.storyboards)
      .where(and(eq(schema.storyboards.episodeId, episodeId), isNull(schema.storyboards.deletedAt))).get()) return 0
    const shots = splitAudioScript(ep.scriptContent)
    if (!shots.length) return 0
    const stamp = now()
    const dramaId = ep.dramaId
    const cast = tx.select().from(schema.characters).where(and(eq(schema.characters.dramaId, dramaId), isNull(schema.characters.deletedAt))).all()
    const linked = new Set(tx.select().from(schema.episodeCharacters).where(eq(schema.episodeCharacters.episodeId, episodeId)).all().map(row => row.characterId))
    const scenes = new Map(shots.filter(s => s.location).map(s => [JSON.stringify([s.location, s.time]), { location: s.location, time: s.time }]))
    importScenes(dramaId, episodeId, [...scenes.values()], false)
    const locations = tx.select().from(schema.scenes).where(and(eq(schema.scenes.dramaId, dramaId), isNull(schema.scenes.deletedAt))).all()
    shots.forEach(({ speaker, offscreen, ...shot }, index) => {
      const scene = locations.find(s => s.location === shot.location && s.time === shot.time)
      const storyboardId = getInsertId(tx.insert(schema.storyboards).values({
        ...shot, episodeId, storyboardNumber: index + 1, sceneId: scene?.id,
        shotType: speaker && !offscreen ? 'Medium Close-up' : 'Medium Shot',
        createdAt: stamp, updatedAt: stamp,
      }).run())
      if (!speaker) return
      const matches = cast.filter(c => c.name.trim().toLowerCase() === speaker.toLowerCase())
      let actor = matches.find(c => linked.has(c.id)) || matches.find(c => c.voiceId) || matches[0]
      if (!actor) {
        actor = tx.insert(schema.characters).values({ dramaId, name: speaker, createdAt: stamp, updatedAt: stamp }).returning().get()
        cast.push(actor)
      }
      const characterId = actor.id
      if (!linked.has(characterId)) {
        tx.insert(schema.episodeCharacters).values({ episodeId, characterId, createdAt: stamp }).run()
        linked.add(characterId)
      }
      if (!offscreen) tx.insert(schema.storyboardCharacters).values({ storyboardId, characterId }).run()
    })
    const duration = Math.ceil(shots.reduce((sum, shot) => sum + shot.duration, 0) / 60)
    tx.update(schema.episodes).set({ duration, updatedAt: stamp }).where(eq(schema.episodes.id, episodeId)).run()
    return shots.length
  })
}
