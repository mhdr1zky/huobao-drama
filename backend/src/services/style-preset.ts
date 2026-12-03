/**
 * 风格预设服务 — 将项目绑定的视觉风格解析为英文提示词片段
 * dramas.style 存 style_presets.value；查不到/已停用时返回空串（调用方走兜底）
 */
import { and, eq } from 'drizzle-orm'
import { db, schema } from '../db/index.js'

/** 查询项目绑定的风格预设英文提示词片段；查不到返回 '' */
export async function getDramaStylePrompt(dramaId: number | null | undefined): Promise<string> {
  if (!dramaId) return ''
  const [drama] = await db.select().from(schema.dramas).where(eq(schema.dramas.id, dramaId))
  return getActiveStylePrompt(drama?.style)
}

async function getActiveStylePrompt(style: string | null | undefined): Promise<string> {
  if (!style) return ''
  const [preset] = await db.select().from(schema.stylePresets)
    .where(and(eq(schema.stylePresets.value, style), eq(schema.stylePresets.isActive, true)))
  return preset?.prompt || ''
}

export async function getDramaDirection(dramaId: number | null | undefined, includeVisualStyle = true): Promise<string> {
  if (!dramaId) return ''
  const [drama] = await db.select().from(schema.dramas).where(eq(schema.dramas.id, dramaId))
  if (!drama) return ''
  const fields = [
    ['Format', drama.productionFormat],
    ['Genre', drama.genre],
    ['Mood', drama.mood],
    ['Visual style', includeVisualStyle ? await getActiveStylePrompt(drama.style) : ''],
  ]
  return fields
    .filter(([, value]) => value?.trim())
    .map(([label, value]) => `${label}: ${value!.trim()}`)
    .join('\n')
}
