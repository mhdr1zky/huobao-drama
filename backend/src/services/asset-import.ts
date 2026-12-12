/**
 * Aset Import Service — Modular deduplication & bulk import for characters, scenes, and props
 */
import { and, eq } from 'drizzle-orm'
import { db, getInsertId, schema } from '../db/index.js'
import { now } from '../utils/response.js'
import { logTaskSuccess } from '../utils/task-logger.js'

export function normalizeName(name: string): string {
  return (name || '')
    .replace(/[（(][^（()）]*[）)]/g, '') // remove paired brackets
    .replace(/[（(].*$/, '')              // fallback unclosed bracket
    .replace(/[\s　]+/g, '')             // remove whitespace
    .toLowerCase()
    .trim()
}

export function normalizeLocation(loc: string): string {
  return (loc || '').replace(/[\s　]+/g, '').toLowerCase().trim()
}

export function linkCharToEpisode(episodeId: number, characterId: number) {
  const ts = now()
  const existing = db.select().from(schema.episodeCharacters)
    .where(and(eq(schema.episodeCharacters.episodeId, episodeId), eq(schema.episodeCharacters.characterId, characterId))).get()
  if (!existing) {
    db.insert(schema.episodeCharacters).values({ episodeId, characterId, createdAt: ts }).run()
  }
}

export function linkSceneToEpisode(episodeId: number, sceneId: number) {
  const ts = now()
  const existing = db.select().from(schema.episodeScenes)
    .where(and(eq(schema.episodeScenes.episodeId, episodeId), eq(schema.episodeScenes.sceneId, sceneId))).get()
  if (!existing) {
    db.insert(schema.episodeScenes).values({ episodeId, sceneId, createdAt: ts }).run()
  }
}

export function linkPropToEpisode(episodeId: number, propId: number) {
  const ts = now()
  const existing = db.select().from(schema.episodeProps)
    .where(and(eq(schema.episodeProps.episodeId, episodeId), eq(schema.episodeProps.propId, propId))).get()
  if (!existing) {
    db.insert(schema.episodeProps).values({ episodeId, propId, createdAt: ts }).run()
  }
}

export interface ImportCharacterInput {
  name: string
  role?: string
  description?: string
  appearance?: string
  styling?: string
}

export interface ImportSceneInput {
  location: string
  time?: string
  prompt?: string
  description?: string
  lighting?: string
}

export interface ImportPropInput {
  name: string
  type?: string
  description?: string
}

export interface ImportAllResult {
  characters: { created: number; merged: number }
  scenes: { created: number; reused: number }
  props: { created: number; merged: number }
}

export function importCharacters(dramaId: number, episodeId: number, characters: ImportCharacterInput[], updateExisting = true) {
  const ts = now()
  const results = { created: 0, merged: 0 }
  if (!Array.isArray(characters) || !characters.length) return results

  for (const char of characters) {
    const rawName = String(char?.name || '').trim()
    if (!rawName) continue

    const charsInProject = (db.select().from(schema.characters)
      .where(eq(schema.characters.dramaId, dramaId)).all())
      .filter(c => !c.deletedAt)

    const exact = charsInProject.find(c => c.name === rawName)
    const normName = normalizeName(rawName)
    const existing = exact || (normName ? charsInProject.find(c => c.name && normalizeName(c.name) === normName) : undefined)

    if (existing) {
      if (updateExisting) db.update(schema.characters).set({
        role: char.role || existing.role,
        description: char.description || existing.description,
        appearance: char.appearance || existing.appearance,
        styling: char.styling || char.description || existing.styling,
        updatedAt: ts,
      }).where(eq(schema.characters.id, existing.id)).run()
      linkCharToEpisode(episodeId, existing.id)
      results.merged++
    } else {
      const res = db.insert(schema.characters).values({
        name: rawName,
        role: char.role || '',
        description: char.description || '',
        appearance: char.appearance || '',
        styling: char.styling || char.description || '',
        dramaId,
        createdAt: ts,
        updatedAt: ts,
      }).run()
      const charId = getInsertId(res)
      linkCharToEpisode(episodeId, charId)
      results.created++
    }
  }
  return results
}

export function importScenes(dramaId: number, episodeId: number, scenes: ImportSceneInput[], updateExisting = true) {
  const ts = now()
  const results = { created: 0, reused: 0 }
  if (!Array.isArray(scenes) || !scenes.length) return results

  for (const scene of scenes) {
    const location = String(scene?.location || '').trim()
    if (!location) continue
    const time = String(scene?.time || '').trim()

    const scenesInProject = (db.select().from(schema.scenes)
      .where(eq(schema.scenes.dramaId, dramaId)).all())
      .filter(s => !s.deletedAt)

    const normLocation = normalizeLocation(location)
    const existing = scenesInProject.find(s => s.location === location && s.time === time)
      || (normLocation ? scenesInProject.find(s => normalizeLocation(s.location) === normLocation && s.time === time) : undefined)

    if (existing) {
      if (updateExisting) db.update(schema.scenes).set({
        prompt: scene.prompt || scene.description || existing.prompt,
        lighting: scene.lighting || existing.lighting,
        updatedAt: ts,
      }).where(eq(schema.scenes.id, existing.id)).run()
      linkSceneToEpisode(episodeId, existing.id)
      results.reused++
    } else {
      const res = db.insert(schema.scenes).values({
        dramaId,
        location,
        time,
        prompt: scene.prompt || scene.description || location,
        lighting: scene.lighting || '',
        createdAt: ts,
        updatedAt: ts,
      }).run()
      const sceneId = getInsertId(res)
      linkSceneToEpisode(episodeId, sceneId)
      results.created++
    }
  }
  return results
}

export function importProps(dramaId: number, episodeId: number, props: ImportPropInput[], updateExisting = true) {
  const ts = now()
  const results = { created: 0, merged: 0 }
  if (!Array.isArray(props) || !props.length) return results

  for (const prop of props) {
    const rawName = String(prop?.name || '').trim()
    if (!rawName) continue

    const propsInProject = (db.select().from(schema.props)
      .where(eq(schema.props.dramaId, dramaId)).all())
      .filter(p => !p.deletedAt)

    const exact = propsInProject.find(p => p.name === rawName)
    const normName = normalizeName(rawName)
    const existing = exact || (normName ? propsInProject.find(p => p.name && normalizeName(p.name) === normName) : undefined)

    if (existing) {
      if (updateExisting) db.update(schema.props).set({
        type: prop.type || existing.type,
        description: prop.description || existing.description,
        updatedAt: ts,
      }).where(eq(schema.props.id, existing.id)).run()
      linkPropToEpisode(episodeId, existing.id)
      results.merged++
    } else {
      const res = db.insert(schema.props).values({
        name: rawName,
        type: prop.type || '',
        description: prop.description || '',
        dramaId,
        createdAt: ts,
        updatedAt: ts,
      }).run()
      const propId = getInsertId(res)
      linkPropToEpisode(episodeId, propId)
      results.created++
    }
  }
  return results
}

export function importAllAssets(dramaId: number, episodeId: number, data: { characters?: ImportCharacterInput[]; scenes?: ImportSceneInput[]; props?: ImportPropInput[] }, updateExisting = true): ImportAllResult {
  return db.transaction(() => {
    const charRes = importCharacters(dramaId, episodeId, data.characters || [], updateExisting)
    const sceneRes = importScenes(dramaId, episodeId, data.scenes || [], updateExisting)
    const propRes = importProps(dramaId, episodeId, data.props || [], updateExisting)

    logTaskSuccess('AssetImport', 'all', { episodeId, dramaId, charRes, sceneRes, propRes })
    return {
      characters: charRes,
      scenes: sceneRes,
      props: propRes,
    }
  })
}
