export function isNarratorCharacter(character) {
  const text = `${character?.name || ''} ${character?.role || ''}`.toLowerCase()
  return ['旁白', '画外音', 'narrator', 'ナレーター', 'ナレーション', '내레이션', '해설'].some(name => text.includes(name))
}

export function matchShotAssetMentions(prompt, names, replace) {
  const candidates = [...new Set(names.filter(Boolean))].sort((a, b) => b.length - a.length)
  if (!candidates.length) return prompt
  const escaped = candidates.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const mentions = new RegExp(`(?<![\\p{L}\\p{N}_])@(${escaped.join('|')})(?![\\p{L}\\p{N}_])`, 'gu')
  return prompt.replace(mentions, (_, name) => replace(name))
}

export function selectShotReferences(shot, { characters, scenes, props }) {
  const mentioned = new Set()
  const names = [...characters.map(item => item.name), ...scenes.map(item => item.location), ...props.map(item => item.name)]
  matchShotAssetMentions(shot.videoPrompt, names, name => {
    mentioned.add(name)
    return '@'
  })
  const scene = scenes.find(item => item.id === shot.sceneId)
  const candidates = scenes.filter(item => mentioned.has(item.location) || (shot.location && item.location === shot.location))
  const shotTime = shot.time?.trim().toLowerCase()
  const timeMatches = candidates.filter(item => shotTime && item.time?.trim().toLowerCase() === shotTime)
  return {
    scene: scene || (candidates.length === 1 ? candidates[0] : timeMatches.length === 1 ? timeMatches[0] : null),
    characters: characters.filter(item => shot.characterIds.includes(item.id) || mentioned.has(item.name)),
    props: props.filter(item => shot.propIds.includes(item.id) || mentioned.has(item.name)),
  }
}
