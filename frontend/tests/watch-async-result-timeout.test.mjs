import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const src = read('../app/views/drama/episode.vue')

// #136：资产制作中同时点击多个生成，最后一个一直显示「生成中，没有图片生成」。
// 根因：watchAsyncResult(check, attempts, delay) 轮询耗尽（attempts 用完）后
// 没有任何清理。pendingCharImageIds / pendingSceneImageIds / pendingPropImageIds
// / pendingVideoIds 这 4 个 ref 仍挂着那些 ID，对应的卡片一直显示「生成中」。
// 还顺手发现：原版 await refresh() 没有 try/catch，一次网络错误就让轮询
// 整体跳出（return 即结束），同样会卡 pending。
//
// 修复：watchAsyncResult 加可选 onTimeout 回调；await refresh() 包 try/catch；
// 所有调用点都传 onTimeout 把本次挂
// 的 ID 移出 pending 列表。

// 1) 函数签名多了第 4 个参数 onTimeout
test('watchAsyncResult signature accepts onTimeout callback', () => {
  assert.match(src, /function watchAsyncResult\(\s*check\s*,\s*attempts\s*=\s*24\s*,\s*delay\s*=\s*2500\s*,\s*onTimeout\s*\)/)
})

// 2) 轮询主体包了 try/catch 在 refresh 上
test('watchAsyncResult swallows refresh errors so polling does not abort', () => {
  // refresh() 前后有 try/catch
  assert.match(src, /try \{\s*await refresh\(\)\s*\} catch\s*\{/)
})

// 3) attempts 用完后调用 onTimeout
test('watchAsyncResult invokes onTimeout after attempts exhausted', () => {
  // 跳出 for 循环后调用 onTimeout?.()
  assert.match(src, /onTimeout\?\.\(\)/)
})

test('image jobs clear pending IDs on completion, failure, and timeout', async () => {
  const fn = src.slice(src.indexOf('async function createAssetImages('), src.indexOf('function genCharImg('))
  for (const outcomes of [
    [{ status: 'completed' }, { status: 'completed' }],
    [new Error('submission failed'), { status: 'failed' }],
    [undefined, { status: 'completed' }],
  ]) {
    const pending = { value: [99] }
    const results = []
    const context = {
      assetImageOptions: () => ({ pending, api: { generateImage: async id => {
        if (outcomes[id - 1] instanceof Error) throw outcomes[id - 1]
        return { image_generation_id: id }
      } } }),
      startAiFeedback: () => ({
        success: () => results.push('success'), failure: () => results.push('failed'),
        warning: () => results.push('unknown'),
      }),
      bareModelName: () => '', ownerConfigId: () => 0, imageModel: { value: '' }, imageModelOptions: { value: [] },
      epId: { value: 1 }, chatModelOverride: () => '', chatConfigId: () => 0,
      waitForAiTask: async id => outcomes[id - 1], refresh: async () => {},
    }
    await runInNewContext(`${fn}\ncreateAssetImages('scene', [1, 2])`, context)
    assert.deepEqual([...pending.value], [99])
    assert.deepEqual(results, [outcomes[0] instanceof Error ? 'failed' : outcomes[0] ? 'success' : 'unknown'])
  }
})

test('video requests clear their pending IDs and track running tasks', () => {
  assert.match(src, /pendingVideoIds\.value = pendingVideoIds\.value\.filter\(item => item !== storyboardId\)/)
  assert.match(src, /pendingVideoIds\.value = pendingVideoIds\.value\.filter\(item => item !== sb\.id\)/)
  assert.match(src, /watch\(genTaskActiveCount,[\s\S]*?await refresh\(\)/)
})

// 5) 每个 watchAsyncResult 调用都传入超时回调。
//    每个都接 onTimeout 4th 参数。直接在源码里统计 "), N, M, () => {"
//    形态的出现次数（多行调用都用这种 attempts/delay/onTimeout 换行写法）
test('every watchAsyncResult call site has an onTimeout argument', () => {
  const patterns = [
    /, 24, 2500, \(\) =>/g,
    /, 36, 2500, \(\) =>/g,
    /, 60, 4000, \(\) =>/g,
  ]
  let total = 0
  for (const p of patterns) {
    const matches = src.match(p)
    if (matches) total += matches.length
  }
  const callSites = [...src.matchAll(/watchAsyncResult\(/g)].length - 1
  assert.equal(total, callSites)
})

// 6) 反向断言：函数定义里有 onTimeout 形参引用
test('onTimeout parameter is actually used in the function body', () => {
  // 函数体内必须调用 onTimeout
  assert.match(src, /onTimeout\?\.\(\)/)
})
