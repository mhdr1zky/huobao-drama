import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const src = readFileSync(new URL('../app/views/drama/episode.vue', import.meta.url), 'utf8')
test('episode navigation consistently puts audio before visual production', () => {
  for (const name of ['prodTabDefs', 'mainStageDefs', 'sidebarSections', 'mainProgressSteps']) {
    const section = src.split('const ' + name + ' =')[1].split('\n]')[0]
    const items = [...section.matchAll(/(?:id|key): '(?:prod:)?(audio|assets|keyframes|videos)'/g)]
    assert.deepEqual(items.map(item => item[1]), ['audio', 'assets', 'keyframes', 'videos'])
  }
})

test('audio opens after saving and preparing, then reuses existing shots', async () => {
  const calls = []
  const ref = value => ({ value })
  const ctx = {
    ref, panel: ref('script'), prodTab: ref(''), epId: ref(42), sbs: ref([]),
    localScript: ref('Rani: Halo'), scriptContent: ref('old'),
    saveScr: async () => { calls.push('save'); ctx.scriptContent.value = ctx.localScript.value },
    episodeAPI: { prepareAudio: async id => { calls.push(id); return { created: 1 } } },
    refresh: async () => { calls.push('refresh'); ctx.sbs.value = [{ id: 1 }] },
    toast: { success() {} }, t: key => key, toastError: assert.fail,
  }
  runInNewContext(src.slice(src.indexOf('const preparingAudio ='), src.indexOf('async function skipRewrite(')), ctx)
  await ctx.openAudio()
  assert.equal(ctx.panel.value, 'production')
  assert.equal(ctx.prodTab.value, 'audio')
  await ctx.openAudio()
  assert.deepEqual(calls, ['save', 42, 'refresh'])
})
