export function isNarratorCharacter(character: { name?: string | null; role?: string | null }): boolean
export function matchShotAssetMentions(prompt: string, names: string[], replace: (name: string) => string): string
export function selectShotReferences<
  Character extends { id: number; name: string }, Scene extends { id: number; location: string; time?: string | null },
  Prop extends { id: number; name: string },
>(shot: {
  videoPrompt: string; sceneId?: number | null; location?: string | null; time?: string | null;
  characterIds: number[]; propIds: number[];
}, catalog: { characters: Character[]; scenes: Scene[]; props: Prop[] }): {
  scene: Scene | null; characters: Character[]; props: Prop[];
}
