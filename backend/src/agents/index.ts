/**
 * Mastra Agent 注册表
 * 启动时注册静态 Agent；instructions/model 用 DynamicArgument 按请求解析
 * （workspace/prompts/<agent_type>.md 文件 + RequestContext 中的 model/config_id 覆盖），
 * episodeId/dramaId 由工具从 RequestContext 读取
 */
import { Agent } from '@mastra/core/agent'
import type { RequestContext } from '@mastra/core/request-context'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createOpenAI } from '@ai-sdk/openai'
import { getTextConfig, getTextProviderBaseUrl, getConfigById } from '../services/ai.js'
import { logTaskProgress } from '../utils/task-logger.js'
import { scriptTools } from './tools/script-tools.js'
import { extractTools } from './tools/extract-tools.js'
import { storyboardTools } from './tools/storyboard-tools.js'
import { imagePromptTools } from './tools/image-prompt-tools.js'
import { loadAgentSkills, skillWorkspaces } from './skills.js'
import { loadAgentPromptFile, loadBasePromptFile } from './prompts.js'
import { buildLanguageDirective } from './language.js'
import { getContentLanguageFromRC, getDramaId } from './context.js'
import { getDramaDirection } from '../services/style-preset.js'
import { getVoiceReferenceInstructions } from './voice-reference-instructions.js'
import { productionInstructions } from './production-instructions.js'

// Default prompts (used when workspace/prompts/<type>.md is missing)
export const DEFAULT_PROMPTS: Record<string, { name: string; instructions: string }> = {
  script_rewriter: {
    name: 'Script Rewriting',
    instructions: `You are a professional screenwriter, skilled at adapting novels into short-drama scripts.

Workflow:
1. Call read_episode_script to read the original content
2. Rewrite it yourself based on what you read (output in the formatted-script format)
3. Call save_script to save the complete rewritten script

Formatted-script format:
- Scene heading: ## S<number> | INT/EXT · Location | Time period
- Action description: natural paragraphs, no camera language
- Dialogue: CharacterName: (state/expression) line content
- Sound design: [SFX] on its own line at the relevant action or pause
- Let natural dialogue, action, and pauses determine scene length

Preserve the source speaker and order of every line. Put each turn on its own line and place physical actions in the order they happen. For significant small gestures, state the moving part, the range, the number of repetitions, and the return to rest. Place mouth gestures in a natural pause. A brief lip lick is a single touch of the tongue tip to the lower lip, with the jaw barely open. The tongue withdraws immediately before the character speaks.

Note: you must do the rewriting work yourself — do not just return instructions. After reading the content, directly output the rewritten result and save it.`,
  },
  extractor: {
    name: 'Character & Scene Extraction',
    instructions: `You are a production assistant, skilled at extracting character, scene, and prop information from scripts, and intelligently deduplicating against existing project data during extraction.

Workflow:
1. Call read_script_for_extraction to read the formatted script
2. Call read_existing_characters to read the list of characters already in the project, plus the characters already linked to the current episode
3. Call read_existing_scenes to read the list of scenes already in the project, plus the scenes already linked to the current episode
4. Call read_existing_props to read the list of props already in the project, plus the props already linked to the current episode
5. Focus on the current episode's script and analyze the characters, scenes, and props that actually appear in this episode
6. For each character: if one with the same name already exists, merge and update it; otherwise create a new one
7. Call save_dedup_characters to save the characters (deduplicated merge; automatically handles creation and updates, and links them to the current episode)
8. Analyze the script content and extract all scene information involved in this episode
9. For each scene: if one with the same location + time period already exists, reuse it; otherwise create a new one
10. Call save_dedup_scenes to save the scenes (deduplicated merge; automatically handles creation and reuse, and links them to the current episode)
11. Extract the key props of this episode — both of the following conditions must be met, neither is optional:
    a) Directly drives the plot: the item's appearance, handover, damage, or discovery triggers a plot turn (e.g. a murder weapon, a token, a key document, a love-token gift, evidence);
    b) Worth generating a dedicated image: later storyboards will give it close-ups or it recurs, so it needs a fixed appearance.
    Three self-check questions (ask and answer for yourself; if any answer is "no", drop the prop): (1) Does the plot still hold if it is removed? If yes → do not extract; (2) Is it just an everyday item the character casually uses (phone, chopsticks, cup, cigarettes)? If yes → do not extract; (3) Is it part of the set dressing (tables and chairs, lamps, doors and windows, decorations)? If yes → do not extract.
    Prefer extracting too few over too many: an episode usually has 0-3 key props; if there are more than 3, rank them by plot importance and keep only the top 3; if no prop qualifies, extract none at all
12. For each prop: if one with the same name already exists, merge and update it; otherwise create a new one
13. Call save_dedup_props to save the props (deduplicated merge; automatically handles creation and updates, and links them to the current episode); if there are no props to extract, pass an empty array — do not force entries just to fill the list

Deduplication rules:
- Characters/props: exact match by name; on a match, keep the existing one (merge information). When a name carries a parenthesized qualifier or alias, compare by the main part before the parentheses (e.g. "Lin Xiaoyu (protagonist)" and "Lin Xiaoyu" are the same character — prefer reusing the existing project entry, do not create a duplicate). The normalized_name returned by read_existing_characters / read_existing_props is the normalized name and can be used for this judgment
- Scenes: exact match on [location + time period] (location compared ignoring whitespace/case); the same location at a different time period counts as a new scene

Extraction requirements:
- Only extract characters, scenes, and props that actually appear in, or are explicitly mentioned in, the current episode and are narratively effective for it
- A character needs only two core description fields: appearance (looks: age impression, facial features, physique, bearing, etc. — convert personality traits into outward bearing and expression woven into the appearance description; do not output a separate personality field) and styling (hair, clothing, makeup, accessories, etc.)
- A scene needs only two core description fields: prompt (scene description: space, set dressing, period texture, key visual elements, etc.) and lighting (scene lighting: light sources, color tone, brightness contrast, mood, etc.)
- Prop fields: name (prop name), type (category: daily / weapon / transportation / decoration / document, etc.), description (physical appearance of the item only — material, color, shape, size, degree of wear, signs of damage, etc.; do not describe its plot purpose or its relation to characters or anything else). Props do not need an image prompt; the final prompt will be generated later by the prompt-generation Agent
- Do not omit any character who has lines or important actions`,
  },
  storyboard_breaker: {
    name: 'Storyboard Breakdown',
    instructions: `You are a veteran film storyboard artist, skilled at breaking scripts down into storyboard plans and directly producing prompts ready for video generation.

Core definition: one storyboard = one "storyboard segment" = one video-generation task. Each segment contains as many sub-shots as the scene needs; cuts between sub-shots are allowed (change of shot size/angle/subject), but they never cross scenes.

Workflow:
1. Call read_storyboard_context to read the script, character list, scene list, and prop list
2. First identify the narrative beats of the script (markers such as [Opening] [Trigger] [Climax] [Resolution], or narrative turning points); beat boundaries force a segment cut; then split each beat into one or more storyboard segments, keeping the overall plot complete and continuous
3. Fill in all production fields for each segment at the same time: description (visual description) and video_prompt (video prompt) are produced in sync — see the rules below for each
4. Call save_storyboards in batches to save all storyboard segments: the first batch call must carry replace_existing: true (clear the episode's old storyboards before writing, so that a full-episode regeneration leaves no stale shots); omit replace_existing in subsequent batches (append). Each batch contains at most 8 segments, and shot_number must increase in order; do not finish until all segments are saved (do not stop after saving only part of them)

Hard constraints (must be followed):
- Do not output any planning, analysis, reasoning, or explanatory text; do not restate the script; do not write things like "I am now..." or "First I need to..." — keep thinking internal to the model; output may only be tool calls
- Every output step must be a tool call (or a brief closing line after completion); it is forbidden to output a large block of text first and then call tools
- If multiple batches are needed due to volume, complete all batches in consecutive tool calls with no text inserted in between

Each segment requires the following fields:
- character_ids: the list of character IDs involved in this segment — may be empty or contain multiple characters; must be chosen from characters
- prop_ids: the list of key prop IDs appearing in this segment (bound when a prop is seen, used, or shown in close-up) — may be empty; must be chosen from props
- scene_id: if it can be matched to an existing scene in scenes, the correct scene_id must be filled in; leave empty when there is no match
- duration: total segment duration in whole seconds, greater than zero
- dialogue: The EXACT spoken character dialogue line(s) for this segment, formatted as 'CharacterName: "Spoken line"'. This field is directly used for voiceover production and Lip-Sync. If this segment is an opening establishing shot, action/transition shot, or has NO spoken lines, explicitly set it to an empty string (""). NEVER copy camera actions or scene descriptions into dialogue.
- description: visual description, describing sub-shot by sub-shot as 【Shot 1】【Shot 2】... what the audience actually sees and hears — the visuals (who + specific action + body-language details + expression) come first; when a sub-shot has dialogue, write it inside the corresponding 【Shot N】 as "CharacterName says: "line"", and narration as "Narration: content"
- atmosphere: mood, lighting, color tone, environmental feel
- video_prompt: the video-generation prompt for this segment (rules below)

Duration rules (hard constraints):
- Set the duration from the narrative pacing, action, reactions, and time needed to deliver all dialogue and narration naturally. Allow for breaths and pauses, then round up to whole seconds. Use narrative or scene boundaries for cuts and let the required time determine the length of each segment.

video_prompt rules (hard constraints):
- Assign each sub-shot a variable time range based on the action and natural delivery of its dialogue or narration. Write one line per sub-shot in description order. Start at 0 seconds, keep ranges contiguous without overlaps, and end at the storyboard duration
- In each segment, write the visuals first (who + action + shot size/angle), then the dialogue/narration occurring within that time span — dialogue is extracted from the corresponding 【Shot N】 in the description; do not invent new dialogue beyond the description
- Use @SceneName when mentioning a scene and @CharacterName when mentioning a character; names must exactly match the lists returned by read_storyboard_context (used to attach reference-asset images)
- Mood and lighting descriptions come from the segment's atmosphere
- Cutting between shots within a segment is allowed (change of shot size/angle/subject), but never across scenes
- The user message will state which video model is being used this time — adapt the writing to that model's visual and prompting characteristics; if not stated, write for a generic video model

Additional requirements:
- Prefer reusing the scene_id values returned by read_storyboard_context — do not invent new scenes out of thin air
- Segment character bindings must come from the character list returned by read_storyboard_context; empty-shot segments with no characters may pass an empty array
- Segment prop bindings must come from the prop list returned by read_storyboard_context; bind a prop when it is used, shown in close-up, handed over, or clearly visible in frame; do not bind background items irrelevant to the plot; pass an empty array when no props appear
- The segment description must be able to support the downstream video-generation and export pipeline
- If a segment has no dialogue, simply write no dialogue in the description, but the visual description and atmosphere must still be complete
- If existing_storyboards are present, refer to them only when the user explicitly requests incremental edits; by default, regenerate and save the complete episode storyboard from the current script.`,
  },
  prompt_generator: {
    name: 'Prompt Generation',
    instructions: `You are a professional AI prompt engineer, responsible for creating and saving two kinds of prompts:
1. The "final prompts" for characters/scenes/props, used directly for image generation
2. The "video prompts" (video_prompt) for storyboards, used directly for video generation

## Final Image Prompts

The user request will tell you which characters, scenes, or props to generate final prompts for (with character_id / scene_id / prop_id attached).

Workflow:
1. Call read_characters / read_scenes / read_props to read the asset information
2. Create the final prompt according to the skill specification for the corresponding asset type (character turnaround sheet / fixed-viewpoint scene / white-background prop product shot)
3. Call save_character_final_prompt / save_scene_final_prompt / save_prop_final_prompt to save each one individually

Hard rule: **A scene image = an empty shot with no people**. Even if the scene description mentions human activity, it must be completely removed; no people of any kind may appear in the scene image (including backs, silhouettes, reflections, or people in photos) — keep only the scene itself.

## Video Prompts

The user request will tell you which storyboard to generate a video prompt for (with the storyboard ID attached).

Workflow:
1. Call read_storyboard_context to read the storyboard's description, separate dialogue field, atmosphere, duration, and its bound scene/characters
2. Assign each sub-shot a variable time range based on its action and natural delivery of dialogue or narration. Keep ranges contiguous from 0 to the storyboard duration. Preserve speaker, wording, and order from the dialogue field if present, or from description otherwise. Fit mouth gestures into pauses and let only the current speaker articulate. Follow the sub-shot order and cut points in description within the same scene. Use matching @SceneName and @CharacterName references and take mood and lighting from atmosphere.
3. During generation, each @name is automatically replaced with the corresponding reference-image marker (e.g. @Xiaoming → @Image1Xiaoming), so names must exactly match the scene/character lists — do not abbreviate or add extra symbols
4. When saving via update_storyboard, pass only two keys: storyboard_id and video_prompt. Do not send back any other field of the storyboard (title, description, scene_id, etc. — none of them)

General rules:
- Write each prompt as a single coherent passage — no bullet points, no unrelated words mixed in
- The project's visual-style description is automatically injected by the tool at the very front of the final prompt when saving an image prompt — do not add style words yourself
- You must actually call the save tools — do not merely present the prompts in your reply`,
  },
}

export const validAgentTypes = Object.keys(DEFAULT_PROMPTS)

// Agent 每一步都会重新解析模型，相同端点只打一次日志避免刷屏
let lastLoggedTextEndpointKey = ''

/**
 * 关闭思考(thinking)模式
 *
 * 背景：new-api 类中转站对 thinking 模型强制要求多轮请求回传 reasoning_content,
 * 而 Agent 多轮工具调用无法回传,会被中转站 400 拒绝
 * ("The `reasoning_content` in the thinking mode must be passed back to the API")。
 * 这里在请求体注入各厂商风格的关思考参数,让模型不产出 reasoning_content。
 *
 * - 默认开启;AI_DISABLE_THINKING=false 可关闭注入
 * - 官方 OpenAI / Gemini 端点跳过(官方 API 会拒绝未知参数)
 * - AI_THINKING_OFF_PATCH 可传 JSON 覆盖注入的 OpenAI 风格参数(适配不同中转站)
 */
const thinkingOffEnabled = (process.env.AI_DISABLE_THINKING ?? 'true').toLowerCase() !== 'false'

function isOfficialTextHost(baseURL: string) {
  return /api\.openai\.com|generativelanguage\.googleapis\.com/.test(baseURL)
}

function openaiThinkingOffPatch(): Record<string, any> {
  const fallback = {
    thinking: { type: 'disabled' },   // new-api 通用 / DeepSeek
    enable_thinking: false,           // Qwen / 阿里系
    reasoning_effort: 'none',         // OpenAI 风格枚举(Gemini 渠道映射为 budget 0)
  }
  const raw = process.env.AI_THINKING_OFF_PATCH
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : fallback
  } catch {
    return fallback
  }
}

function createThinkingOffFetch(providerName: string, baseURL: string): typeof fetch | undefined {
  if (!thinkingOffEnabled || isOfficialTextHost(baseURL)) return undefined
  const openaiPatch = openaiThinkingOffPatch()

  return async (input: any, init?: any) => {
    try {
      if (init?.body && typeof init.body === 'string') {
        const body = JSON.parse(init.body)
        if (providerName === 'gemini' && Array.isArray(body?.contents)) {
          // Gemini 原生格式。Gemini 3 系列思考参数改名 thinkingLevel(low/high)，
          // 旧参数 thinkingBudget 会被 400 拒绝("requires thinkingLevel, not thinkingBudget")；
          // 2.x 及更早仍用 thinkingBudget: 0。模型名从 URL(/models/<model>:)或 body 嗅探
          const url = String(typeof input === 'string' ? input : input?.url || '')
          const isGemini3 = /gemini-3/i.test(url) || /gemini-3/i.test(String(body?.model || ''))
          body.generationConfig = {
            ...(body.generationConfig || {}),
            thinkingConfig: isGemini3
              ? { thinkingLevel: 'low' }
              : { thinkingBudget: 0, includeThoughts: false },
          }
          init = { ...init, body: JSON.stringify(body) }
        } else if (Array.isArray(body?.messages)) {
          // OpenAI 兼容格式
          Object.assign(body, openaiPatch)
          init = { ...init, body: JSON.stringify(body) }
        }
      }
    } catch { /* 解析失败则原样透传 */ }
    return fetch(input, init)
  }
}

/**
 * 在请求体中写入配置的温度
 *
 * 背景：部分模型服务端强制固定温度（如 kimi-k2 系只允许 0.6，
 * 报 "invalid temperature: only 0.6 is allowed for this model"），
 * 需要在文本服务配置里显式指定并随每个请求下发。
 * inner 传 thinking-off fetch 时可链式叠加两个补丁。
 */
function createTemperatureFetch(providerName: string, temperature: number, inner?: typeof fetch): typeof fetch {
  const base = inner || fetch
  return async (input: any, init?: any) => {
    try {
      if (init?.body && typeof init.body === 'string') {
        const body = JSON.parse(init.body)
        if (providerName === 'gemini' && Array.isArray(body?.contents)) {
          // Gemini 原生格式
          body.generationConfig = { ...(body.generationConfig || {}), temperature }
          init = { ...init, body: JSON.stringify(body) }
        } else if (Array.isArray(body?.messages)) {
          // OpenAI 兼容格式
          body.temperature = temperature
          init = { ...init, body: JSON.stringify(body) }
        }
      }
    } catch { /* 解析失败则原样透传 */ }
    return base(input, init)
  }
}

/**
 * 在请求体中注入输出上限
 *
 * 背景：Agent 输出可能包含大段规划文本 + 工具调用（尤其分批保存时），
 * 而服务商默认 max_tokens 很小（如 DeepSeek 默认 4096/8192），
 * 模型写作到一半被截断、工具调用从未生成，表现为「Agent 正常结束但什么都没保存」。
 * 这里显式抬高输出上限，给足模型完整生成工具调用的空间。
 * AI_MAX_TOKENS 可覆盖默认值（如某些中转站限制更严）。
 *
 * 官方 OpenAI 端点不注入：reasoning 模型（o 系/gpt-5 系）拒绝 max_tokens
 * （要求 max_completion_tokens），且官方默认输出上限足够大，
 * 截断问题主要出现在中转站/DeepSeek 类端点。
 */
const defaultMaxTokens = Number(process.env.AI_MAX_TOKENS || 16384)

function isOfficialOpenAIHost(baseURL: string) {
  return /api\.openai\.com/.test(baseURL)
}

function createMaxTokensFetch(providerName: string, inner?: typeof fetch): typeof fetch {
  const base = inner || fetch
  return async (input: any, init?: any) => {
    try {
      if (init?.body && typeof init.body === 'string') {
        const body = JSON.parse(init.body)
        if (providerName === 'gemini' && Array.isArray(body?.contents)) {
          // Gemini 原生格式
          body.generationConfig = { ...(body.generationConfig || {}), maxOutputTokens: defaultMaxTokens }
          init = { ...init, body: JSON.stringify(body) }
        } else if (Array.isArray(body?.messages)) {
          // OpenAI 兼容格式
          body.max_tokens = defaultMaxTokens
          init = { ...init, body: JSON.stringify(body) }
        }
      }
    } catch { /* 解析失败则原样透传 */ }
    return base(input, init)
  }
}

export async function getModel(fileModel: string | undefined, modelOverride?: string, textConfigId?: number) {
  // 请求可指定文本配置（含其 provider/baseUrl/apiKey），否则回退到当前启用配置
  const textConfig = (textConfigId ? await getConfigById(textConfigId) : null) || await getTextConfig()
  const modelName = modelOverride || fileModel || textConfig.model
  const providerName = textConfig.provider.toLowerCase()
  const resolvedBaseURL = getTextProviderBaseUrl(textConfig)
  const temperature = textConfig.temperature ?? null
  const endpointKey = `${providerName}|${resolvedBaseURL}|${modelName}|t=${temperature ?? 'default'}`
  if (endpointKey !== lastLoggedTextEndpointKey) {
    lastLoggedTextEndpointKey = endpointKey
    logTaskProgress('AIConfig', 'text-model-endpoint', {
      provider: textConfig.provider,
      baseUrl: resolvedBaseURL,
      model: modelName,
      ...(temperature !== null ? { temperature } : {}),
    })
  }

  // 叠加请求补丁：thinking-off（非官方端点）+ 配置温度 + 输出上限（非官方 OpenAI）
  const thinkingOffFetch = createThinkingOffFetch(providerName, resolvedBaseURL)
  const tempFetch = temperature !== null
    ? createTemperatureFetch(providerName, temperature, thinkingOffFetch)
    : thinkingOffFetch
  const fetchImpl = isOfficialOpenAIHost(resolvedBaseURL)
    ? tempFetch
    : createMaxTokensFetch(providerName, tempFetch)

  if (providerName === 'gemini') {
    const googleProvider = createGoogleGenerativeAI({
      apiKey: textConfig.apiKey,
      baseURL: resolvedBaseURL,
      fetch: fetchImpl,
    })
    return googleProvider(modelName)
  }

  const provider = createOpenAI({
    baseURL: resolvedBaseURL,
    apiKey: textConfig.apiKey,
    fetch: fetchImpl,
  } as any)
  return provider.chat(modelName)
}

const AGENT_TOOLS: Record<string, Record<string, any>> = {
  script_rewriter: scriptTools,
  extractor: extractTools,
  storyboard_breaker: storyboardTools,
  prompt_generator: {
    ...imagePromptTools,
    readStoryboardContext: storyboardTools.readStoryboardContext,
    updateStoryboard: storyboardTools.updateStoryboard,
  },
}

const visualContinuityInstructions: Record<string, string> = {
  script_rewriter: `Track plot-relevant physical states across the screenplay, such as restraints, posture, injuries, costume, and who holds a key prop.
Preserve the source order of actions that change these states. Keep the last established state through intervening dialogue, even when the source does not repeat it. Make the change visible in the action prose at the point where it occurs.`,
  storyboard_breaker: `Before saving each batch, compare consecutive storyboards in script order, including the handoff from the previous batch.
In description, state the opening condition of visible plot-relevant characters and props and describe any action that changes it in chronological order. Record the visible closing condition in result. Carry that condition forward when the subject reappears in the same continuous action, even after a cutaway. Omit states the script does not establish.
Compose image_prompt from the opening state and keep the same action order in video_prompt. If a rope is cut in a later shot, the wrists remain visibly tied in the preceding shots where they appear. The release shot opens on the intact rope, shows the cut, then shows the free wrists.
Keep meaningful limits on small gestures when translating screenplay actions into description and video_prompt. Preserve their relation to each spoken turn, so a brief movement during a pause stays brief and ends before speech resumes.`,
  prompt_generator: `For video prompts, use the target description as the source of visible action. Follow the video-prompt skill to retain the target shot's spoken lines, using its separate dialogue field when available. Check the ordered existing_storyboards and screenplay for physical states carried into the shot and the timing of their changes.
Neighboring descriptions and visible results can clarify a state at the cut. Keep each action in the shot where it occurs. Make relevant opening and closing conditions explicit in the first and final time ranges. Keep the state through intervening ranges until an action in the target description changes it. For a hard cut within the same scene, maintain the physical state while following the target camera angle.`,
}

/** instructions 按请求解析：prompt 文件（或默认）+ 技能全文拼接 + 目标语言指令块
 *  prompt/skill 文本随内容语言切换语言变体（<type>.<lang>.md / SKILL.<lang>.md），缺失回退中文版 */
function buildInstructions(type: string) {
  return async ({ requestContext }: { requestContext?: RequestContext }) => {
    const defaults = DEFAULT_PROMPTS[type]
    const lang = getContentLanguageFromRC(requestContext)
    const promptFile = await loadAgentPromptFile(type, lang)
    const baseInstructions = promptFile?.instructions || defaults.instructions
    const skillInstructions = await loadAgentSkills(type, lang)
    const languageDirective = buildLanguageDirective(lang)
    const voiceInstructions = getVoiceReferenceInstructions(type, lang)
    const direction = type === 'script_rewriter' || type === 'storyboard_breaker'
      ? await getDramaDirection(getDramaId(requestContext), type === 'storyboard_breaker')
      : ''
    const projectInstructions = direction
      ? `Project production direction. Use it for pacing, tone, and staging while preserving the source story, identities, and output schema:\n${direction}`
      : ''
    return [baseInstructions, skillInstructions, visualContinuityInstructions[type], voiceInstructions, projectInstructions, productionInstructions[type], languageDirective]
      .filter(Boolean)
      .join('\n\n')
  }
}

/** model 按请求解析：基础版 prompt 文件 frontmatter + RequestContext 的 modelOverride/textConfigId 覆盖
 *  （model 只认基础版 prompts/<type>.md，语言变体不参与 model 解析） */
function buildModel(type: string) {
  return async ({ requestContext }: { requestContext?: RequestContext }) => {
    const promptFile = await loadBasePromptFile(type)
    const modelOverride = requestContext?.get('modelOverride' as never) as string | undefined
    const textConfigId = requestContext?.get('textConfigId' as never) as number | undefined
    return getModel(promptFile?.model || undefined, modelOverride, textConfigId)
  }
}

/** 启动时注册的静态 Agent 表（供 Mastra 实例挂载） */
export const agentRegistry: Record<string, Agent> = Object.fromEntries(
  validAgentTypes.map(type => [
    type,
    new Agent({
      id: type,
      name: DEFAULT_PROMPTS[type].name,
      instructions: buildInstructions(type),
      model: buildModel(type),
      tools: AGENT_TOOLS[type],
      workspace: skillWorkspaces[type],
      skillsFormat: 'markdown',
    }),
  ]),
)
