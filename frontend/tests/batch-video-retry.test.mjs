import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const episode = readFileSync(new URL('../app/views/drama/episode.vue', import.meta.url), 'utf8')
const executeBatch = episode.slice(episode.indexOf('async function executeBatchVideoTargets(')).split('\n}')[0] + '\n}'
const batch = executeBatch + '\n' + episode.slice(episode.indexOf('async function confirmBatchVideos()')).split('\n}')[0] + '\n}'
const poll = episode.slice(episode.indexOf('async function pollVideoGeneration(')).split('\n}')[0] + '\n}'
const messages = JSON.parse(readFileSync(new URL('../app/locales/id.json', import.meta.url), 'utf8'))

async function runBatch(scenarios, keyframesConfirmed = true) {
  const events = []
  const notifications = []
  const errors = []
  const statuses = new Map()
  let taskId = 0
  const context = {
    batchVideoTargets: { value: [1, 2, 3].map(id => ({ id, storyboard_number: id })) },
    batchVideoConfirm: { value: { prompts: false } },
    batchVideoSubmitting: { value: false },
    confirmKeyframesForRender: async () => keyframesConfirmed,
    nativeRenderUnavailable: { value: false },
    selectedVideoConfig: { value: { provider: 'aliyun', id: 5 } },
    videoModel: { value: '' },
    h3Workflow: { value: 'h3_audio_driven' },
    bareModelName: value => value,
    vastAutoConfigId: { value: null },
    isComfyPodVideo: { value: false },
    episodeViewClosed: false,
    epId: { value: 42 },
    pendingVideoIds: { value: [] },
    failedVideoMessages: { value: {} },
    isPendingVideo: () => false,
    ApiError: class extends Error {},
    genVid: async shot => {
      events.push(`submit ${shot.id}`)
      statuses.set(++taskId, scenarios.shift())
      return taskId
    },
    waitForBatchBackend: operation => operation(),
    taskAPI: {
      get: async id => {
        const result = statuses.get(id).shift()
        events.push(`task ${id} ${result.status}`)
        return result
      },
      recover: async id => {
        events.push(`recover ${id}`)
        statuses.set(id, scenarios.shift())
      },
    },
    loadGenTasks: async () => {},
    refresh: async () => {},
    sleep: async () => {},
    trackRenderNotification: () => {},
    t: (key, params = {}) => {
      const message = key.split('.').reduce((object, part) => object?.[part], messages) || key
      return message.replace(/\{(\w+)\}/g, (_, name) => params[name])
    },
    mapError: () => 'Render gagal',
    toast: { error: title => errors.push(title), success: () => {} },
    $renderNotifications: {
      requestPermission: () => {},
      show: message => notifications.push(message),
    },
  }
  await runInNewContext(`${batch}\n${poll}\nconfirmBatchVideos()`, context)
  assert.equal(context.batchVideoSubmitting.value, false)
  return { events, errors, notifications }
}

const completed = { status: 'completed' }
const failed = { status: 'failed', errorCode: 'generation_failed' }

test('declining to render with unapproved keyframes leaves the batch untouched', async () => {
  const result = await runBatch([], false)
  assert.deepEqual(result.events, [])
  assert.deepEqual(result.errors, [])
})

test('an episode waits for a shot, then retries a failed shot before advancing', async () => {
  const result = await runBatch([
    [{ status: 'processing' }, completed],
    [failed], [completed], [completed],
  ])
  assert.deepEqual(result.events, [
    'submit 1', 'task 1 processing', 'task 1 completed',
    'submit 2', 'task 2 failed', 'submit 2', 'task 3 completed', 'submit 3', 'task 4 completed',
  ])
  assert.equal(result.notifications.length, 0)
})

test('a second failure stops the episode and reports the shot in the browser', async () => {
  const result = await runBatch([[completed], [failed], [failed]])
  assert.deepEqual(result.events, [
    'submit 1', 'task 1 completed', 'submit 2', 'task 2 failed', 'submit 2', 'task 3 failed',
  ])
  assert.equal(result.errors.length, 1)
  assert.equal(result.notifications.length, 1)
  assert.match(result.notifications[0].body, /shot 2/)
})

test('delivery failure retries the existing video task', async () => {
  const result = await runBatch([
    [{ status: 'failed', errorCode: 'delivery_failed', resultUrl: 'video.mp4' }],
    [completed], [completed], [completed],
  ])
  assert.deepEqual(result.events.slice(0, 5), [
    'submit 1', 'task 1 failed', 'recover 1', 'task 1 completed', 'submit 2',
  ])
})

test('an unconfirmed submission stops the episode to avoid a duplicate render', async () => {
  const result = await runBatch([[{ status: 'failed', errorCode: 'submission_unknown' }]])
  assert.deepEqual(result.events, ['submit 1', 'task 1 failed'])
  assert.equal(result.notifications.length, 1)
})
