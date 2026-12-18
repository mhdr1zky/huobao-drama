type Framing = 'ECU' | 'CU' | 'MCU' | 'MS' | 'WS' | 'TWO' | 'OTS'
export function speakersFirst<T extends { name: string }>(characters: T[], dialogue?: string | null): T[]
export function normalizeShotFraming(shotType?: string | null): {
  raw: string; explicit: boolean; canonical: Framing | null; found: Framing[]; ambiguous: boolean
}
export function customCamera(prompt?: string | null): string
interface CameraShot {
  videoPrompt?: string | null; video_prompt?: string | null; imagePrompt?: string | null; image_prompt?: string | null
  dialogue?: string | null; shotType?: string | null; shot_type?: string | null; angle?: string | null
  blenderBlockingUrl?: string | null; blender_blocking_url?: string | null
  atmosphere?: string | null
}
export function keyframeCamera(shot: CameraShot, source?: string | null): string
export function cameraDirection(shot: CameraShot, medium?: 'image' | 'video', prompt?: string | null): string
