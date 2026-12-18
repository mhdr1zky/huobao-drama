/**
 * Agent 聊天路由 — 非流式版本
 */
import { eq } from 'drizzle-orm'
import { db, schema } from '../db/index.js'
import { Hono } from 'hono'
import { validAgentTypes } from '../agents/index.js'
import { buildAgentRequestContext } from '../agents/context.js'
import { mastra } from '../mastra/index.js'
import { success, badRequest } from '../utils/response.js'
import { logTaskError, logTaskPayload, logTaskProgress, logTaskStart, logTaskSuccess } from '../utils/task-logger.js'
import { createStoryboardDraft, finalizeStoryboardDraft } from '../services/storyboard-draft.js'

const app = new Hono()

// Mastra v1.17 的 ToolCallChunk / ToolResultChunk 结构：
// { type: 'tool-call', payload: { toolCallId, toolName, args } }
// { type: 'tool-result', payload: { toolCallId, toolName, result, isError } }
function normalizeToolName(entry: any) {
  return entry?.payload?.toolName
    || entry?.toolName
    || entry?.tool?.toolName
    || entry?.tool?.id
    || entry?.name
    || entry?.type
    || null
}

function getToolResult(entry: any) {
  return entry?.payload?.result ?? entry?.result ?? entry?.payload?.output ?? entry?.output ?? entry?.data ?? null
}

function normalizeToolResult(entry: any) {
  const result = getToolResult(entry)
  return typeof result === 'string' ? result : JSON.stringify(result)
}

function parseToolResult(entry: any) {
  const result = getToolResult(entry)
  if (typeof result !== 'string') return result
  try { return JSON.parse(result) } catch { return null }
}

// POST /agent/:type/chat — 非流式 Agent 对话
app.post('/:type/chat', async (c) => {
  const agentType = c.req.param('type')
  if (!validAgentTypes.includes(agentType)) {
    return badRequest(c, `无效的 Agent 类型：${agentType}`)
  }

  const body = await c.req.json()
  const { message, drama_id, episode_id } = body

  logTaskStart('Agent', agentType, {
    dramaId: drama_id,
    episodeId: episode_id,
    message,
  })
  logTaskPayload('Agent', `${agentType} input`, body)

  if (!episode_id || !drama_id) {
    logTaskError('Agent', agentType, { reason: 'missing drama_id or episode_id' })
    return badRequest(c, '需要 drama_id 与 episode_id')
  }

  if (agentType === 'script_rewriter') {
    const ep = db.select().from(schema.episodes).where(eq(schema.episodes.id, episode_id)).get()
    if (!ep?.videoLanguage && !ep?.scriptContent?.trim()) return badRequest(c, 'Pilih bahasa video terlebih dahulu.')
  }
  const agent = mastra.getAgent(agentType)
  if (!agent) {
    logTaskError('Agent', agentType, { reason: 'agent not found' })
    return badRequest(c, 'Agent 不存在')
  }

  const startTime = performance.now()
  try {
    const storyboardDraft = agentType === 'storyboard_breaker'
      ? await createStoryboardDraft({ episodeId: episode_id, dramaId: drama_id })
      : undefined
    const requestContext = buildAgentRequestContext({
      episodeId: episode_id,
      dramaId: drama_id,
      modelOverride: body.model || undefined,
      textConfigId: body.config_id || undefined,
      language: body.language || undefined,
      storyboardDraft,
    })
    const result = await agent.generate(
      [{ role: 'user', content: message }],
      { maxSteps: agentType === 'storyboard_breaker' ? 40 : 20, requestContext },
    )

    const elapsed = ((performance.now() - startTime) / 1000).toFixed(1)
    if (agentType === 'script_rewriter') {
      const results = result.steps?.flatMap(step => step.toolResults || []) ?? result.toolResults ?? []
      const saved = results.some(entry =>
        ['save_script', 'saveScript'].includes(normalizeToolName(entry))
        && getToolResult(entry)?.message === 'Script saved')
      if (!saved) {
        logTaskError('Agent', agentType, { elapsedSeconds: elapsed, reason: 'no successful save_script' })
        const failed = results.filter(entry => ['save_script', 'saveScript'].includes(normalizeToolName(entry))).at(-1)
        const reason = failed && getToolResult(failed)?.error
        return badRequest(c, typeof reason === 'string' ? 'Naskah belum tersimpan. ' + reason
          : 'Naskah belum tersimpan. Jalankan ulang rewrite untuk menyimpan hasil lengkap.')
      }
    }
    if (storyboardDraft && !storyboardDraft.finalized) {
      const results = result.steps?.flatMap(step => step.toolResults || []) ?? result.toolResults ?? []
      const lastFinalize = [...results].reverse().find(entry =>
        ['finalize_storyboards', 'finalizeStoryboards'].includes(normalizeToolName(entry)))
      const reason = parseToolResult(lastFinalize)?.error
        || 'Draf storyboard belum lengkap. Jalankan ulang Generate Storyboard.'
      logTaskError('Agent', agentType, { elapsedSeconds: elapsed, reason: 'storyboard draft not finalized', detail: reason })
      return badRequest(c, reason)
    }

    // 收集所有 tool calls 和 results
    const toolCalls = result.toolCalls || []
    const toolResults = result.toolResults || []
    const normalizedToolCalls = toolCalls.map((tc: any) => ({
      toolName: normalizeToolName(tc),
      args: tc?.payload?.args ?? tc?.args ?? tc?.input ?? null,
    }))
    const normalizedToolResults = toolResults.map((tr: any) => ({
      toolName: normalizeToolName(tr),
      result: normalizeToolResult(tr),
    }))

    logTaskProgress('Agent', 'tool-summary', {
      agentType,
      toolCalls: normalizedToolCalls.map((tc: any) => tc.toolName),
      toolResults: normalizedToolResults.map((tr: any) => tr.toolName),
    })
    logTaskPayload('Agent', `${agentType} tool-results`, normalizedToolResults)

    if (storyboardDraft) finalizeStoryboardDraft(storyboardDraft)
    logTaskSuccess('Agent', agentType, { elapsedSeconds: elapsed })

    return success(c, {
      type: 'done',
      text: result.text || '',
      toolCalls: normalizedToolCalls,
      toolResults: normalizedToolResults,
    })
  } catch (err: any) {
    const elapsed = ((performance.now() - startTime) / 1000).toFixed(1)
    logTaskError('Agent', agentType, { elapsedSeconds: elapsed, error: err.message })
    console.error(err.stack || err)
    return badRequest(c, err.message || 'Agent 执行失败')
  }
})

// GET /agent/:type/debug
app.get('/:type/debug', async (c) => {
  const agentType = c.req.param('type')
  if (!validAgentTypes.includes(agentType)) return badRequest(c, '无效的 Agent 类型')
  return success(c, { agent_type: agentType, valid: true })
})

export default app
