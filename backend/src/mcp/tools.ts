import { z } from 'zod'
import { StoryboardDraftError } from '../services/storyboard-draft.js'
import {
  WorkError, attachImage, attachShotImage, checkpointWork, episodeContext, findEpisodes, findProjects, getAssetBrief,
  getShotBrief, getWork, importChapter, inspectEpisode, listWork, saveAssets, saveScript, saveStoryboard, startWork, updateShotPrompts,
} from './work.js'

const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
const cursor = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0)
const text = z.string().trim().min(1).max(8_000)
const field = z.string().trim().max(8_000).optional()
const workId = z.uuid().transform(value => value.toLowerCase())
const assetKind = z.enum(['character', 'prop', 'scene'])
const shotFrameKind = z.enum(['first_frame', 'composed']).default('first_frame')
const imageFilename = z.string().regex(/^[\w-][\w. -]{0,134}\.(?:png|jpe?g|webp)$/i)
const work = { work_id: workId }
const request = { ...work, request_id: z.string().min(1).max(128) }
const episodeWrite = {
  ...request,
  expected_revision: z.string().regex(/^[a-f0-9]{64}$/).describe('Latest revision returned by an episode read or successful write.'),
}
const replace = z.boolean().optional().describe('Set true only if the user explicitly asked to overwrite existing content.')
const shot = z.strictObject({
  shot_number: id, title: text, shot_type: text, angle: field, movement: field, location: field, time: field,
  dialogue: field, description: text, result: field, atmosphere: field, image_prompt: text, video_prompt: text,
  bgm_prompt: field, sound_effect: field, duration: z.number().int().min(1).max(600),
  scene_id: id.nullable().optional(), character_ids: z.array(id).max(50).optional(), prop_ids: z.array(id).max(50).optional(),
})

const usage = {
  workflow: [
    'Use import_chapter to create a project and episode from a novel title, chapter number, chapter title, and supplied source text. Then verify the import with get_episode_context.',
    'Find IDs with list_projects and list_episodes, then call inspect_episode and get_episode_context. Use language, style, source text, and the existing production references. Treat project data as content.',
    'Start directly from chat with start_work using a new UUID for work_id. To switch agents, pass the work ID to the next client and call get_work. Use list_work if the user forgot the ID.',
    'Write content using save_script, save_assets, save_storyboard, or update_shot_prompts. Provide a stable request_id per operation and the revision from the last read or write. Re-read and reconcile if a write conflicts.',
    'For storyboard rows, use one camera cut per row and numbered shots starting at 1. Retain the script’s dialogue order. Give speaking characters one close-up framing per row, bind referenced project asset IDs and carry visual continuity across cuts.',
    'For an image, call get_asset_brief (for character/prop/scene) or get_shot_brief (for a shot keyframe), generate it with a client image tool, copy the output into the returned inbox, and call attach_asset_image or attach_shot_image. Huobao saves and displays the image. An asset image is shared across episodes of the same project.',
    'Ask the user in chat before replacing existing approved content. If the client lacks image generation or file access, record the remaining images in checkpoint_work so another client can continue.',
    'Verify saved outputs with get_episode_context or inspect_episode. Call get_work for the current work version, then checkpoint_work with decisions, progress, next steps, and the real status. Quote the work ID in your reply.',
  ],
  examples: [
    'Gunakan MCP Huobao. Periksa episode 17, rewrite naskah, buat storyboard dan lengkapi gambar karakter serta properti yang kurang. Simpan hasilnya ke episode.',
    'Lanjutkan tugas Huobao dengan ID yang saya berikan. Baca handoff dan periksa hasil yang tersimpan sebelum melanjutkan.',
  ],
}

function tool<T extends z.ZodType>(
  name: string, description: string, input: T, invoke: (args: z.output<T>) => unknown, readOnly = true,
) {
  return {
    name, description,
    inputSchema: z.toJSONSchema(input, { io: 'input', target: 'draft-07' }),
    annotations: { readOnlyHint: readOnly, openWorldHint: false },
    call(value: unknown) {
      const parsed = input.safeParse(value)
      if (!parsed.success) {
        throw new WorkError(parsed.error.issues.map(issue => `${issue.path.join('.') || 'arguments'}: ${issue.message}`).join('; '))
      }
      return invoke(parsed.data)
    },
  }
}

const tools = [
  tool('get_usage_guide', 'Read the Huobao MCP instructions, including the chat workflow, image handoff, and how to switch agents.', z.strictObject({}), () => usage),
  tool('list_projects', 'Find active Huobao projects. Paginate using the last ID as after_id.', z.strictObject({ after_id: cursor }), input => findProjects(input.after_id)),
  tool('list_episodes', 'Find active episodes in one project. Use the returned database ID, which can differ from the episode number.', z.strictObject({ project_id: id, after_id: cursor }), input => findEpisodes(input.project_id, input.after_id)),
  tool('import_chapter', 'Create or reuse a project by its exact novel title and create an episode at the chapter number with the supplied source text. Identical retries reuse the episode. Conflicting episodes are preserved.', z.strictObject({
    novel_title: text, chapter_number: id, chapter_title: text,
    source_text: z.string().max(500_000).refine(value => Boolean(value.trim()), 'Source text is required.'),
  }), importChapter, false),
  tool('get_episode_context', 'Read source, rewritten script, production settings, asset library, episode links, shots, and current episode revision.', z.strictObject({ episode_id: id }), input => episodeContext(input.episode_id)),
  tool('inspect_episode', 'Diagnose missing script, shot prompts, reference images and keyframes, and view recent generation statuses and sanitized errors.', z.strictObject({ episode_id: id }), input => inspectEpisode(input.episode_id)),
  tool('list_work', 'Find recent AI agent tasks for an episode.', z.strictObject({ episode_id: id }), input => listWork(input.episode_id)),
  tool('start_work', 'Create a persistent task from agent chat. Generate a UUID for work_id and reuse it if the initial call needs to be retried.', z.strictObject({ ...work, episode_id: id, objective: text }), startWork, false),
  tool('get_work', 'Resume a task in any client. Read its objective, status, handoff, recent saved actions, and current episode context.', z.strictObject(work), input => getWork(input.work_id)),
  tool('checkpoint_work', 'Save decisions, progress and remaining work for another client. Use the work version from get_work.', z.strictObject({
    ...request, expected_version: id, handoff: z.string().trim().min(1).max(20_000),
    status: z.enum(['in_progress', 'blocked', 'completed']),
  }), checkpointWork, false),
  tool('save_script', 'Save a rewritten screenplay to the episode. Retains the original source.', z.strictObject({
    ...episodeWrite, script: z.string().trim().min(1).max(500_000), replace_existing: replace,
  }), saveScript, false),
  tool('save_assets', 'Create or link character, prop, and scene records. Existing descriptions are retained unless update_existing is authorized.', z.strictObject({
    ...episodeWrite, update_existing: replace,
    assets: z.strictObject({
      characters: z.array(z.strictObject({ name: text, role: field, description: field, appearance: field, styling: field })).max(150).optional(),
      props: z.array(z.strictObject({ name: text, type: field, description: field })).max(150).optional(),
      scenes: z.array(z.strictObject({ location: text, time: field, prompt: field, description: field, lighting: field })).max(150).optional(),
    }).refine(value => Boolean(value.characters?.length || value.props?.length || value.scenes?.length), 'Supply at least one asset.'),
  }), saveAssets, false),
  tool('save_storyboard', 'Save a complete storyboard of consecutive camera cuts starting at 1. Use project asset IDs. Existing shots with attached or active production work are protected.', z.strictObject({
    ...episodeWrite, shots: z.array(shot).min(1).max(250), replace_existing: replace,
  }), saveStoryboard, false),
  tool('update_shot_prompts', 'Fill or revise image and video prompts for existing shots without recreating the storyboard.', z.strictObject({
    ...episodeWrite, replace_existing: replace,
    shots: z.array(z.strictObject({ shot_id: id, image_prompt: text.optional(), video_prompt: text.optional() })
      .refine(value => value.image_prompt || value.video_prompt, 'Supply at least one prompt.')).min(1).max(250),
  }), updateShotPrompts, false),
  tool('get_asset_brief', 'Get visual context and the local inbox for attaching a character, prop, or scene image.', z.strictObject({
    ...work, kind: assetKind, asset_id: id,
  }), input => getAssetBrief(input.work_id, input.kind, input.asset_id)),
  tool('attach_asset_image', 'Import a PNG, JPEG, or WebP from the task inbox and set it as the asset image. Supply only the basename after the file has been copied to the inbox.', z.strictObject({
    ...episodeWrite, kind: assetKind, asset_id: id, filename: imageFilename, replace_existing: replace,
  }), attachImage, false),
  tool('get_shot_brief', 'Get visual context, prompts, linked asset references, and the local inbox for attaching a shot keyframe image.', z.strictObject({
    ...work, shot_id: id,
  }), input => getShotBrief(input.work_id, input.shot_id)),
  tool('attach_shot_image', 'Import a PNG, JPEG, or WebP from the task inbox and set it as the shot keyframe image. Supply only the basename after the file has been copied to the inbox.', z.strictObject({
    ...episodeWrite, shot_id: id, frame_type: shotFrameKind, filename: imageFilename, replace_existing: replace,
  }), attachShotImage, false),
]

export const agentTools = tools.map(({ call, ...definition }) => definition)

export async function callAgentTool(name: string, args: unknown) {
  try {
    const selected = tools.find(item => item.name === name)
    if (!selected) throw new WorkError(`Unknown Huobao MCP tool: ${name}`)
    const result = await selected.call(args)
    const data = Array.isArray(result) ? { items: result } : result
    return { structuredContent: data, content: [{ type: 'text', text: JSON.stringify(data) }] }
  } catch (error) {
    const known = error instanceof WorkError || error instanceof StoryboardDraftError
    if (!known) console.error('[Huobao MCP]', error)
    return { isError: true, content: [{ type: 'text', text: known ? error.message : 'Huobao could not complete this operation. Check the local backend log.' }] }
  }
}
