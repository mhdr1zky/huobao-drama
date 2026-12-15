interface Scene { duration?: number | null; dialogue?: string | null }
interface Plan { seconds: number; suggested: number; crowded: boolean }
export function nativeScene(shot: Scene): Plan
export function nativeTimeline(shots: Scene[]): Array<Plan & {start: number; end: number}>
export function sceneKey(shot: Scene): string
export function checkTake(params: Record<string, unknown>, mode: string | null | undefined, shot: Scene): string
export function prismMediaError(media: { hasAudio: boolean; duration: number; videoDuration?: number }, frames: number): string
