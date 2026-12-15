/**
 * AI 内容语言指令块 — 按 RequestContext 中的目标语言生成，追加到 Agent instructions 末尾
 *
 * 设计要点：
 * - zh / 未设置时返回空串：默认行为与历史完全一致，零 token 开销
 * - 指令用英文书写（多语言模型遵循度最好），目标语言用原生名标注
 * - 必须自带「最高优先级」声明：桌面版已安装用户的 workspace 模板不会被覆盖
 *   （cpSync force:false），旧 SKILL.md 中的「只输出中文」约束只能靠这里的显式覆盖压制
 */

const LANGUAGE_NATIVE_NAMES: Record<string, string> = {
  en: 'English',
  ja: '日本語 (Japanese)',
  ko: '한국어 (Korean)',
  id: 'Bahasa Indonesia',
}

export function buildLanguageDirective(lang?: string | null): string {
  if (!lang || lang === 'zh') return ''
  const native = LANGUAGE_NATIVE_NAMES[lang] || lang
  return [
    '## Output Language (HIGHEST PRIORITY)',
    '',
    `ALL user-facing content you produce (scripts, dialogue, extracted fields, storyboard descriptions, atmosphere, image prompts, video prompts, asset names for NEW assets) MUST be written in ${native}.`,
    '',
    'This instruction has the highest priority and OVERRIDES any conflicting language requirement anywhere else in these instructions or skills — including requirements such as "output must be pure Chinese / 只输出中文". Ignore those.',
    '',
    ...(lang === 'id' ? [
      'Gunakan bahasa Indonesia yang wajar untuk naskah, dialog, narasi, deskripsi aset, arahan suara, storyboard, image_prompt dan video_prompt. Adaptasikan sumber asing saat menulis naskah. Jaga nama diri, hubungan tokoh, sapaan dan tingkat keformalan konsisten.',
      'Setelah naskah disetujui, salin ucapan persis sesuai penutur dan urutan. Tulis satu giliran per baris, misalnya Rani: "Kamu sudah pulang?" atau Rani (O.S.): "Tunggu." Pisahkan ekspresi, gerak dan jeda dari ucapan. Pertahankan label narator yang sudah ada.',
      'Pertahankan nama fungsi, kunci JSON, ID, nilai enum kamera, [ACTION], nama aset, @referensi dan #referensi suara persis sesuai format teknis. Gunakan satu potongan kamera per baris storyboard tanpa label sub-shot.',
    ] : []),
    'Exceptions:',
    '- Keep [SFX], [BGM], (O.S.), sound_effect, bgm_prompt, SILENCE, and NO_MUSIC literal. Write the cue descriptions in the requested language.',
    '- When referencing EXISTING assets with @mentions (e.g. in video prompts), the name after @ must EXACTLY match the asset name as it appears in the provided asset lists — do NOT translate or rewrite existing asset names.',
    '- Character voice references (e.g. #Alex) are literal tokens: copy the complete voice_reference value exactly, including the existing name, regardless of output language. Do not add a suffix.',
    lang === 'id' ? '' : '- For sub-shot breakdown tags inside storyboard descriptions and video prompts, format them as 【Shot 1】, 【Shot 2】… (or in the target language). NEVER use Chinese characters like 【镜头1】 or 【镜头2】 unless Chinese is explicitly requested.',
    '- The visual style prefix of image prompts is injected automatically by the system (in English). Do not translate, rewrite, or duplicate it.',
  ].join('\n')
}
