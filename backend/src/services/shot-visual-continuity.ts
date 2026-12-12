import { z } from 'zod'

export const shotVisualContinuityInput = z.object({
  start: z.string().trim().max(500).default(''),
  change: z.string().trim().max(500).default(''),
  end: z.string().trim().max(500).default(''),
  customOpening: z.boolean().default(false),
})

export type ShotVisualContinuity = z.infer<typeof shotVisualContinuityInput>

export function shotVisualContinuityPrompt(state?: ShotVisualContinuity | null) {
  if (!state) return ''
  const { start, change, end } = state
  if (!start && !change && !end) return ''
  return [
    start && `Opening visual state from the first frame: ${start}`,
    change
      ? `Visible change during this shot: ${change} Keep the opening state until the specified change occurs. Show the change before its result.`
      : 'Maintain the stated visual conditions throughout this shot.',
    end && `Visual state in the final frame: ${end}`,
  ].filter(Boolean).join('\n')
}

export function customOpeningMessage(shotNumber: number) {
  return `Shot ${shotNumber} memerlukan gambar pembuka khusus. Pilih gambar yang menunjukkan kondisi awal shot.`
}
