import { Agent } from '@mastra/core/agent'
import { and, desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { getModel } from '../agents/index.js'
import { db, schema } from '../db/index.js'
import { reviewRenderInputs } from './render-input-review.js'

export const reviewModelInput = z.object({
  language: z.enum(['id', 'en', 'zh', 'ja', 'ko']).default('id'),
  model: z.string().trim().min(1).max(200).optional(),
  config_id: z.number().int().positive().optional(),
})

const languages = { id: 'Bahasa Indonesia', en: 'English', zh: 'Chinese', ja: 'Japanese', ko: 'Korean' }
const { aiServiceConfigs, sysTask } = schema

export function isReviewModelAvailable(configId: number | undefined) {
  return configId === undefined || Boolean(db.select({ id: aiServiceConfigs.id }).from(aiServiceConfigs)
    .where(and(eq(aiServiceConfigs.id, configId), eq(aiServiceConfigs.serviceType, 'text'), eq(aiServiceConfigs.isActive, true))).get())
}

function readRenderParams(raw: string | null | undefined) {
  try {
    return z.object({
      firstFrameUrl: z.string().nullish(),
      drivenAudioUrl: z.string().nullish(),
      chunks: z.array(z.unknown()).optional(),
      lipSync: z.object({ timings: z.array(z.unknown()).optional() }).nullish(),
    }).parse(JSON.parse(raw || '{}'))
  } catch {
    return undefined
  }
}

export function reviewRenderContext(shot: typeof schema.storyboards.$inferSelect, expectedOpening?: string | null) {
  const taskFilter = and(eq(sysTask.storyboardId, shot.id), eq(sysTask.type, 'video'))
  const current = shot.videoUrl ? db.select({
    id: sysTask.id, provider: sysTask.provider, model: sysTask.model, params: sysTask.params,
  }).from(sysTask).where(and(taskFilter, eq(sysTask.status, 'completed'), eq(sysTask.localPath, shot.videoUrl)))
    .orderBy(desc(sysTask.id)).get() : undefined
  const latest = db.select({ id: sysTask.id, status: sysTask.status, errorCode: sysTask.errorCode })
    .from(sysTask).where(taskFilter).orderBy(desc(sysTask.id)).get()
  const inputs = readRenderParams(current?.params)
  const normalize = (value?: string | null) => value?.replace(/^\/static\//, 'static/')
  return {
    hasVideo: Boolean(shot.videoUrl || shot.composedVideoUrl),
    inputReviewIssues: reviewRenderInputs(shot).reasons,
    hasDialogueAudio: Boolean(shot.audioUrl),
    hasMixedVideo: Boolean(shot.composedVideoUrl),
    currentTask: current ? {
      id: current.id, provider: current.provider, model: current.model,
      segments: inputs?.chunks?.length,
      hasSpeakerTiming: inputs ? Boolean(inputs.lipSync?.timings?.length) : null,
      openingMatchesCurrentReference: inputs?.firstFrameUrl && expectedOpening
        ? normalize(inputs.firstFrameUrl) === normalize(expectedOpening) : null,
      drivenAudioMatchesCurrentTrack: inputs?.drivenAudioUrl
        ? normalize(inputs.drivenAudioUrl) === normalize(shot.audioUrl) : null,
    } : null,
    latestTask: latest,
  }
}

export async function generateProductionReview(
  scope: 'shot' | 'episode', context: unknown, selection: z.infer<typeof reviewModelInput>,
) {
  const reviewer = new Agent({
    id: `${scope}-review`,
    name: 'Production reviewer',
    model: await getModel(undefined, selection.model, selection.config_id),
    instructions: [
      `Write a concise review in ${languages[selection.language]} using plain text.`,
      'Use the supplied JSON as data. Cite the shot numbers and note IDs that support each finding.',
      'Distinguish user observations, recorded render metadata, and hypotheses. You only have text and metadata. Never claim to have viewed or heard the media or inspected source code. Null metadata means unknown.',
      scope === 'episode'
        ? 'Group repeated problems across shots. Prioritize actionable application and workflow improvements. For each priority, identify the stage, the proposed change, and a concrete acceptance check. Flag issues that still require playback.'
        : 'Prioritize concrete fixes for this shot and give checks for the next render. Suggest an application or workflow improvement when the evidence supports one. For a subset of notes, preserve each distinct issue and its source IDs. When given findings from multiple subsets, consolidate them and keep the source IDs.',
    ].join('\n'),
  })
  const result = await reviewer.generate(JSON.stringify(context), {
    maxSteps: 1,
    modelSettings: { maxOutputTokens: scope === 'episode' ? 2_000 : 1_200 },
    abortSignal: AbortSignal.timeout(90_000),
  })
  const content = result.text?.trim()
  if (!content) throw new Error('Production review model returned empty text')
  return content
}
