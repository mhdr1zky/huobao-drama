import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

type Node = { class_type: string; inputs: Record<string, unknown> }
export type PostGraph = Record<string, Node>

function loadVideo(video: string, start = 0, count = 0): Node {
  return { class_type: 'VHS_LoadVideo', inputs: {
    video, force_rate: 0, custom_width: 0, custom_height: 0, frame_load_cap: count,
    skip_first_frames: start, select_every_nth: 1,
  } }
}

function saveVideo(images: [string, number], prefix: string): Node {
  return { class_type: 'VHS_VideoCombine', inputs: {
    images, frame_rate: 60, loop_count: 0, filename_prefix: prefix, format: 'video/h264-mp4',
    pix_fmt: 'yuv420p', crf: 14, save_metadata: false, trim_to_audio: false, pingpong: false, save_output: true,
  } }
}

export function rifeGraph(video: string, start: number, count: number, prefix: string): PostGraph {
  return {
    '1': loadVideo(video, start, count),
    '2': { class_type: 'RIFE VFI', inputs: {
      frames: ['1', 0], ckpt_name: 'rife47.pth', clear_cache_after_n_frames: 10, multiplier: 5,
      fast_mode: true, ensemble: false, scale_factor: 1, dtype: 'float16', torch_compile: false, batch_size: 4,
    } },
    '3': { class_type: 'VHS_SelectEveryNthImage', inputs: { images: ['2', 0], select_every_nth: 2, skip_first_images: 0 } },
    '6': saveVideo(['3', 0], prefix),
  }
}

export function dlssGraph(video: string, start: number, count: number, prefix: string): PostGraph {
  return {
    '1': loadVideo(video, start, count),
    '8': { class_type: 'CreateVideo', inputs: { images: ['1', 0], fps: 60 } },
    '5': { class_type: 'RH_DLSS5Enhance', inputs: {
      video: ['8', 0], upscaling_mode: '2x (Performance)', style: 'default', preset: 0, intensity: 1,
      tone: 1, structure: 0.5, skin: 0.25, auto_mask: 'on', motion: 'auto', scene_change_threshold: 0.24,
      batch_mode: 'temporal sequence', warmup_frames: 1, keep_audio: 'on', backend: 'auto',
      channel_order: 'auto', hdr: 'off', global_tone: -1, detail: 1, color: 1,
      runtime_dir: '', wine_prefix: '/workspace/dlss5/prefix',
    } },
    '7': { class_type: 'GetVideoComponents', inputs: { video: ['5', 1] } },
    '6': saveVideo(['7', 0], prefix),
  }
}

export async function faceRefineGraph(video: string, image: string, prefix: string, seed: number, fps = 24): Promise<PostGraph> {
  const folder = process.env.HUOBAO_COMFY_WORKFLOWS_DIR
    || fileURLToPath(new URL('../../workspace/workflows/', import.meta.url))
  const graph = JSON.parse(await fs.readFile(path.join(folder, 'h3_facerefine.json'), 'utf8')) as PostGraph
  graph['1'] = loadVideo(video)
  Object.assign(graph['2'].inputs, {
    detector: 'face_yolov8m.pt', fallback_detector: 'none', cut_detection: 'auto (pyscenedetect)',
    select: 'largest_face', select_index: 0, identity_track: true, identity_model: 'insightface', identity_reference: ['6', 0],
  })
  graph['4'].inputs.vae_name = 'minimax_h3_video_vae_int8_convrot.safetensors'
  graph['6'].inputs.image = image
  graph['108'].inputs.unet_name = 'PRISM_DMAD_PDMD_int8.safetensors'
  Object.assign(graph['12'].inputs, { lora_name: 'h3-realism-people-t2v-i2v-r2v.safetensors', strength_model: 0.5 })
  graph['120'] = { class_type: 'MiniMaxH3SigmaShift', inputs: { model: ['12', 0], shift_video: 12, shift_audio: 3 } }
  graph['13'].inputs.model = ['120', 0]
  graph['109'] = { class_type: 'MolmoH3EncoderLoader', inputs: {} }
  const { width, height, length } = graph['9'].inputs
  graph['9'] = { class_type: 'MolmoH3ReferenceToVideo', inputs: {
    clip: ['109', 0], vae: ['4', 0], audio_vae: ['5', 0], width, height, length,
    prompt: 'r34l1sm\nPreserve the face in <Picture 1> with natural skin, the original pose, expression, mouth motion, and lighting.',
    ref_image_size: 'match', 'ref_images.ref_image_1': ['6', 0], 'ref_audios.ref_audio_1': ['1', 2],
  } }
  graph['15'].inputs.sampler_name = 'euler'
  Object.assign(graph['16'].inputs, { scheduler: 'beta', steps: 8, denoise: 0.4 })
  graph['17'].inputs.noise_seed = seed
  graph['23'].inputs.filename_prefix = prefix
  graph['23'].inputs.frame_rate = fps
  return graph
}

export function rifeChunks(frames: number) {
  return Array.from({ length: Math.max(1, Math.ceil((frames - 1) / 50)) }, (_, index) => {
    const start = index * 50
    const count = Math.min(51, frames - start)
    return { start, count, outputFrames: start + count >= frames ? Math.round((frames - start) * 2.5) : 125 }
  })
}

export function dlssChunks(frames: number) {
  return Array.from({ length: Math.ceil(frames / 100) }, (_, index) => ({
    start: index * 100, count: Math.min(100, frames - index * 100),
  }))
}
