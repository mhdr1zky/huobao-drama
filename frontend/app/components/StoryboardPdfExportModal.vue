<template>
  <Teleport to="body">
    <div v-if="open" class="overlay pdf-modal-overlay" @click.self="emit('close')">
      <div class="dialog pdf-dialog" role="dialog" aria-modal="true" aria-label="Ekspor Storyboard & Asset Sheets ke PDF untuk AI Video">
        <!-- Header Modal (Tidak Tercetak) -->
        <div class="pdf-modal-header no-print">
          <div class="header-info">
            <div class="pdf-icon-badge">
              <Printer :size="20" />
            </div>
            <div>
              <h2 class="modal-title">Ekspor Storyboard & Production Bible (Google Flow, ElevenLabs & BGM Ready)</h2>
              <p class="modal-subtitle">
                Mencakup Character & Asset Sheets, Seluruh Shot Storyboard, Jangkar Kontinuitas Adegan Terakhir, serta Panduan & Prompt Audio Lengkap (ElevenLabs & Suno).
              </p>
            </div>
          </div>
          <div class="header-controls">
            <button type="button" class="btn btn-sm" @click="copyAiMarkdown">
              <Check v-if="copiedMarkdown" :size="14" class="text-success" />
              <Copy v-else :size="14" />
              {{ copiedMarkdown ? 'Tersalin!' : 'Salin Teks AI' }}
            </button>
            <button type="button" class="btn btn-sm" @click="downloadStandaloneHtml">
              <Download :size="14" />
              Unduh HTML Cetak
            </button>
            <button type="button" class="btn btn-sm btn-primary" @click="triggerPrint">
              <Printer :size="14" />
              Cetak / Simpan PDF (Semua {{ storyboards.length }} Shot)
            </button>
            <button type="button" class="btn-icon" @click="emit('close')" aria-label="Tutup">
              <X :size="18" />
            </button>
          </div>
        </div>

        <!-- Filter / Pengaturan Opsi Ekspor (Tidak Tercetak) -->
        <div class="pdf-options-bar no-print">
          <div class="options-group">
            <span class="options-label">Sertakan Bagian:</span>
            <label class="opt-checkbox" :class="{ disabled: !charactersList.length }">
              <input type="checkbox" v-model="opts.includeCharacterSheets" :disabled="!charactersList.length" />
              <span>Character Sheets ({{ charactersList.length }})</span>
            </label>
            <label class="opt-checkbox" :class="{ disabled: !scenesList.length }">
              <input type="checkbox" v-model="opts.includeSceneSheets" :disabled="!scenesList.length" />
              <span>Scene Sheets ({{ scenesList.length }})</span>
            </label>
            <label class="opt-checkbox" :class="{ disabled: !propsList.length }">
              <input type="checkbox" v-model="opts.includePropSheets" :disabled="!propsList.length" />
              <span>Prop Sheets ({{ propsList.length }})</span>
            </label>
            <label class="opt-checkbox" :class="{ disabled: !storyboards.length }">
              <input type="checkbox" v-model="opts.includeStoryboards" :disabled="!storyboards.length" />
              <span>Storyboard Shots ({{ storyboards.length }})</span>
            </label>
            <label class="opt-checkbox" :class="{ disabled: !storyboards.length }">
              <input type="checkbox" v-model="opts.includeEpisodeAnchor" :disabled="!storyboards.length" />
              <span>⚓ Jangkar Adegan Akhir</span>
            </label>
            <label class="opt-checkbox">
              <input type="checkbox" v-model="opts.includeAudioSpecs" />
              <span>🎙️ Lampiran Detail Audio (Opsional)</span>
            </label>
            <label class="opt-checkbox">
              <input type="checkbox" v-model="opts.includeVideoPrompts" />
              <span>Prompt Video AI</span>
            </label>
            <label class="opt-checkbox">
              <input type="checkbox" v-model="opts.includeImagePrompts" />
              <span>Prompt Keyframe</span>
            </label>
            <label class="opt-checkbox">
              <input type="checkbox" v-model="opts.includeDialogue" />
              <span>Dialog & Narasi</span>
            </label>
          </div>
          <div class="shots-meta-summary">
            <strong>{{ charactersList.length }} Karakter</strong> · <strong>{{ scenesList.length }} Adegan</strong> · <strong>{{ propsList.length }} Prop</strong> · <strong>Semua {{ storyboards.length }} Shot ({{ totalDurationSec }}s)</strong>
          </div>
        </div>

        <!-- Area Pratinjau Dokumen PDF (Area ini yang dicetak ke PDF) -->
        <div class="pdf-modal-body" ref="printableAreaRef">
          <div class="storyboard-pdf-document">
            <!-- HALAMAN COVER / HEADER DOKUMEN PRODUKSI -->
            <header class="doc-header">
              <div class="doc-brand-row">
                <div class="brand-tag">AI SHORT-DRAMA PRODUCTION SUITE · PRODUCTION BIBLE & STORYBOARD</div>
                <div class="doc-date">{{ formattedDate }}</div>
              </div>
              <h1 class="doc-drama-title">{{ dramaTitle || 'Judul Drama Tidak Diberi Nama' }}</h1>
              <div class="doc-episode-title">
                Episode {{ episodeNumber }}: {{ episodeTitle || 'Episode ' + episodeNumber }}
              </div>

              <!-- Metadata Grid untuk AI Video Reader -->
              <div class="doc-meta-grid">
                <div class="meta-item">
                  <span class="meta-label">TARGET AI VIDEO ENGINE</span>
                  <span class="meta-val highlight">Google Flow / Runway / ComfyUI</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">TARGET AUDIO ENGINE</span>
                  <span class="meta-val highlight">ElevenLabs (TTS & SFX) / Suno AI</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">ASPECT RATIO</span>
                  <span class="meta-val">{{ dramaAspectRatio || '16:9' }}</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">TOTAL SHOTS</span>
                  <span class="meta-val">{{ storyboards.length }} Shots (100% Lengkap)</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">TOTAL RUNTIME</span>
                  <span class="meta-val">{{ totalDurationSec }} Detik (± {{ Math.ceil(totalDurationSec / 60) }} Menit)</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">VISUAL ART STYLE</span>
                  <span class="meta-val">{{ dramaStyleName || 'Cinematic Film Realism' }}</span>
                </div>
              </div>
            </header>

            <!-- SEKSI 1: DETAILED CHARACTER SHEETS (BIBLE KARAKTER LENGKAP) -->
            <section v-if="opts.includeCharacterSheets && charactersList.length" class="doc-section sheet-section character-sheet-section">
              <div class="section-header-banner">
                <div class="section-num">01</div>
                <div>
                  <h2 class="section-title">DETAILED CHARACTER SHEETS (PROFIL & REFERENSI VISUAL KARAKTER)</h2>
                  <p class="section-hint">
                    Panduan AI Generator (Google Flow): Gunakan data karakter ini untuk menjaga konsistensi wajah (face consistency), busana (wardrobe), dan ciri fisik di seluruh adegan.
                  </p>
                </div>
              </div>

              <div class="character-sheets-container">
                <article
                  v-for="(c, idx) in charactersList"
                  :key="c.id || idx"
                  class="character-card-sheet"
                >
                  <!-- Baris Header Karakter -->
                  <div class="char-sheet-head">
                    <div class="char-id-block">
                      <span class="char-tag-prefix">@</span>
                      <strong class="char-name">{{ c.name }}</strong>
                    </div>
                    <div class="char-badges">
                      <span class="pill-badge role-badge">{{ c.role || 'Karakter Utama' }}</span>
                      <span v-if="c.gender" class="pill-badge gender-badge">{{ c.gender }}</span>
                      <span v-if="c.voiceAudioName || c.voice_audio_name" class="pill-badge voice-badge">
                        🎙️ {{ c.voiceAudioName || c.voice_audio_name }}
                      </span>
                    </div>
                  </div>

                  <!-- Konten Body Kartu Karakter -->
                  <div class="char-sheet-body">
                    <!-- Kolom Gambar Potret Referensi (Jika Ada) -->
                    <div class="char-portrait-col">
                      <div class="portrait-box">
                        <img
                          v-if="c.image_url || c.imageUrl"
                          :src="formatAssetImgSrc(c)"
                          :alt="c.name"
                          class="portrait-img"
                        />
                        <div v-else class="portrait-placeholder">
                          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                          <span>Tanpa Foto Profil</span>
                        </div>
                      </div>
                      <div class="portrait-caption font-mono">ID: @{{ c.name }}</div>
                    </div>

                    <!-- Kolom Detail Atribut & Spesifikasi Fisik -->
                    <div class="char-details-col">
                      <div class="detail-row">
                        <span class="detail-label">Ciri Fisik & Wajah:</span>
                        <div class="detail-content text-appearance">
                          {{ c.appearance || '—' }}
                        </div>
                      </div>

                      <div class="detail-row">
                        <span class="detail-label">Busana & Styling:</span>
                        <div class="detail-content text-styling">
                          {{ c.styling || '—' }}
                        </div>
                      </div>

                      <div v-if="c.personality || c.description" class="detail-row">
                        <span class="detail-label">Kepribadian / Bio:</span>
                        <div class="detail-content text-bio">
                          {{ c.personality || c.description }}
                        </div>
                      </div>

                      <!-- AI Consistency Prompt / Turnaround Prompt -->
                      <div v-if="c.finalPrompt || c.final_prompt" class="detail-row prompt-row">
                        <span class="detail-label">AI Prompt Acuan (Turnaround Prompt):</span>
                        <div class="detail-content code-content font-mono">
                          {{ c.finalPrompt || c.final_prompt }}
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            </section>

            <!-- SEKSI 2: DETAILED SCENE & ENVIRONMENT SHEETS (LEMBAR DESAIN LOKASI & LATAR) -->
            <section v-if="opts.includeSceneSheets && scenesList.length" class="doc-section sheet-section scene-sheet-section">
              <div class="section-header-banner">
                <div class="section-num">02</div>
                <div>
                  <h2 class="section-title">SCENE & ENVIRONMENT SHEETS (LEMBAR SPESIFIKASI LOKASI & LATAR)</h2>
                  <p class="section-hint">
                    Panduan AI Generator: Menjelaskan arsitektur ruang, pencahayaan alami/buatan, dan atmosfer lingkungan untuk menjaga kontinuitas visual antar shot.
                  </p>
                </div>
              </div>

              <div class="scene-sheets-container">
                <article
                  v-for="(s, idx) in scenesList"
                  :key="s.id || idx"
                  class="scene-card-sheet"
                >
                  <div class="scene-sheet-head">
                    <div class="scene-id-block">
                      <span class="scene-tag-prefix">📍</span>
                      <strong class="scene-name">{{ s.location }}</strong>
                    </div>
                    <div class="scene-badges">
                      <span class="pill-badge time-badge">⏰ Waktu: {{ s.time || 'Pagi' }}</span>
                      <span v-if="s.lighting" class="pill-badge light-badge">💡 Lighting: {{ s.lighting }}</span>
                    </div>
                  </div>

                  <div class="scene-sheet-body">
                    <!-- Kolom Gambar Lanskap Adegan (Jika Ada) -->
                    <div class="scene-landscape-col">
                      <div class="landscape-box">
                        <img
                          v-if="s.image_url || s.imageUrl"
                          :src="formatAssetImgSrc(s)"
                          :alt="s.location"
                          class="landscape-img"
                        />
                        <div v-else class="landscape-placeholder">
                          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                          <span>Tanpa Foto Adegan</span>
                        </div>
                      </div>
                      <div class="landscape-caption font-mono">LOKASI: @{{ s.location }}</div>
                    </div>

                    <!-- Kolom Spesifikasi Lingkungan -->
                    <div class="scene-details-col">
                      <div class="detail-row">
                        <span class="detail-label">Tata Ruang & Arsitektur:</span>
                        <div class="detail-content text-env">
                          {{ s.prompt || s.description || '—' }}
                        </div>
                      </div>

                      <div v-if="s.lighting" class="detail-row">
                        <span class="detail-label">Pencahayaan & Atmosfer:</span>
                        <div class="detail-content text-light">
                          {{ s.lighting }}
                        </div>
                      </div>

                      <!-- AI Fixed Environment Prompt -->
                      <div v-if="s.finalPrompt || s.final_prompt" class="detail-row prompt-row">
                        <span class="detail-label">AI Fixed Scene Prompt:</span>
                        <div class="detail-content code-content font-mono">
                          {{ s.finalPrompt || s.final_prompt }}
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            </section>

            <!-- SEKSI 3: DETAILED PROP & KEY ITEM SHEETS (LEMBAR PROPERTI & OBJEK PENTING) -->
            <section v-if="opts.includePropSheets && propsList.length" class="doc-section sheet-section prop-sheet-section">
              <div class="section-header-banner">
                <div class="section-num">03</div>
                <div>
                  <h2 class="section-title">PROP & KEY ITEM SHEETS (LEMBAR BARANG & OBJEK UTAMA)</h2>
                  <p class="section-hint">
                    Panduan AI Generator: Objek interaksi utama karakter yang memerlukan konsistensi bentuk, tekstur, dan fungsi di dalam adegan.
                  </p>
                </div>
              </div>

              <div class="prop-sheets-container">
                <article
                  v-for="(p, idx) in propsList"
                  :key="p.id || idx"
                  class="prop-card-sheet"
                >
                  <div class="prop-sheet-head">
                    <div class="prop-id-block">
                      <span class="prop-tag-prefix">📦</span>
                      <strong class="prop-name">{{ p.name }}</strong>
                    </div>
                    <div class="prop-badges">
                      <span class="pill-badge type-badge">{{ p.type || 'Properti / Objek' }}</span>
                    </div>
                  </div>

                  <div class="prop-sheet-body">
                    <!-- Kolom Gambar Item (Jika Ada) -->
                    <div class="prop-thumb-col">
                      <div class="prop-thumb-box">
                        <img
                          v-if="p.image_url || p.imageUrl"
                          :src="formatAssetImgSrc(p)"
                          :alt="p.name"
                          class="prop-thumb-img"
                        />
                        <div v-else class="prop-placeholder">
                          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
                          <span>Tanpa Foto Prop</span>
                        </div>
                      </div>
                      <div class="prop-caption font-mono">ITEM: @{{ p.name }}</div>
                    </div>

                    <!-- Kolom Detail Objek -->
                    <div class="prop-details-col">
                      <div class="detail-row">
                        <span class="detail-label">Fungsi & Deskripsi Visual:</span>
                        <div class="detail-content text-prop-desc">
                          {{ p.description || p.prompt || '—' }}
                        </div>
                      </div>

                      <div v-if="p.finalPrompt || p.final_prompt" class="detail-row prompt-row">
                        <span class="detail-label">AI Prop Generation Prompt:</span>
                        <div class="detail-content code-content font-mono">
                          {{ p.finalPrompt || p.final_prompt }}
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            </section>

            <!-- SEKSI 4: SHOT-BY-SHOT STORYBOARD SHEET (SEMUA SHOT) -->
            <section v-if="opts.includeStoryboards && storyboards.length" class="doc-section sheet-section storyboard-shots-section">
              <div class="section-header-banner">
                <div class="section-num">04</div>
                <div>
                  <h2 class="section-title">STORYBOARD SHOT-BY-SHOT BREAKDOWN (SEMUA {{ storyboards.length }} SHOT LENGKAP)</h2>
                  <p class="section-hint">
                    Instruksi AI Pembuat Video (Google Flow): Setiap shot merupakan unit generasi video mandiri 3-5 detik. Sinkronkan camera framing, angle, dan camera movement dengan prompt video di bawah.
                  </p>
                </div>
              </div>

              <div class="shots-list">
                <article
                  v-for="(sb, idx) in storyboards"
                  :key="sb.id || idx"
                  class="shot-card"
                >
                  <!-- Baris Header Shot -->
                  <div class="shot-card-header">
                    <div class="shot-num-box">
                      <span class="shot-lbl">SHOT</span>
                      <span class="shot-num">#{{ String(sb.storyboardNumber || sb.shot_number || (idx + 1)).padStart(2, '0') }}</span>
                    </div>

                    <div class="shot-header-main">
                      <div class="shot-title-row">
                        <h3 class="shot-title">{{ sb.title || `Shot ${idx + 1}` }}</h3>
                        <span class="shot-dur-badge">{{ sb.duration || 4 }}s</span>
                      </div>
                      <div class="shot-tags-row">
                        <span class="pill-tag type">{{ sb.shotType || sb.shot_type || 'Medium Shot' }}</span>
                        <span class="pill-tag angle">{{ sb.angle || 'Eye-level' }}</span>
                        <span class="pill-tag movement">{{ sb.movement || 'Slow zoom in' }}</span>
                        <span v-if="sb.location" class="pill-tag loc">📍 {{ sb.location }} · {{ sb.time || 'Pagi' }}</span>
                        <span v-if="getBoundCharNames(sb).length" class="pill-tag chars">
                          👤 {{ getBoundCharNames(sb).join(', ') }}
                        </span>
                        <span v-if="idx === storyboards.length - 1" class="pill-tag anchor-shot-tag">
                          ⚓ JANGKAR ADEGAN TERAKHIR
                        </span>
                      </div>
                    </div>
                  </div>

                  <!-- Konten Shot: Aksi, Suasana, Dialog -->
                  <div class="shot-card-body">
                    <!-- Aksi & Deskripsi Visual -->
                    <div class="shot-row">
                      <div class="row-label">Visual & Aksi:</div>
                      <div class="row-content text-desc">
                        {{ sb.description || 'Tidak ada deskripsi visual.' }}
                      </div>
                    </div>

                    <!-- Suasana & Lighting -->
                    <div v-if="sb.atmosphere" class="shot-row">
                      <div class="row-label">Suasana & Lighting:</div>
                      <div class="row-content text-atmosphere">
                        {{ sb.atmosphere }}
                      </div>
                    </div>

                    <!-- Dialog / Narasi -->
                    <div v-if="opts.includeDialogue && (sb.dialogue || sb.result)" class="shot-row">
                      <div class="row-label">Dialog / Audio:</div>
                      <div class="row-content text-dialogue">
                        <div>{{ sb.dialogue || sb.result }}</div>
                        <div v-if="sb.audio_url || sb.audioUrl" class="shot-audio-ready-tag">
                          🎙️ Audio Dialog Ready (Lip-Sync Active)
                        </div>
                      </div>
                    </div>

                    <!-- Prompt Video AI (Google Flow / Runway Format) -->
                    <div v-if="opts.includeVideoPrompts" class="shot-prompt-box video-prompt-box">
                      <div class="prompt-box-header">
                        <div class="pbox-title">
                          <Sparkles :size="13" />
                          <span>PROMPT VIDEO AI (GOOGLE FLOW / RUNWAY FORMAT)</span>
                        </div>
                        <span class="pbox-badge">Duration: {{ sb.duration || 4 }}s</span>
                      </div>
                      <div class="prompt-box-content font-mono">
                        {{ sb.videoPrompt || sb.video_prompt || generateFallbackVideoPrompt(sb) }}
                      </div>
                    </div>

                    <!-- Prompt Gambar Keyframe Awalan -->
                    <div v-if="opts.includeImagePrompts && (sb.imagePrompt || sb.image_prompt)" class="shot-prompt-box image-prompt-box">
                      <div class="prompt-box-header">
                        <div class="pbox-title">
                          <FileText :size="13" />
                          <span>KEYFRAME INITIAL IMAGE PROMPT (IMAGE-TO-VIDEO START)</span>
                        </div>
                        <span class="pbox-badge">Midjourney / FLUX / SDXL</span>
                      </div>
                      <div class="prompt-box-content font-mono">
                        {{ sb.imagePrompt || sb.image_prompt }}
                      </div>
                    </div>

                    <!-- CALLOUT JANGKAR ADEGAN TERAKHIR KHUSUS DI SHOT TERAKHIR -->
                    <div v-if="idx === storyboards.length - 1 && continuityAnchor" class="shot-final-anchor-callout">
                      <div class="sfa-head">
                        <span class="sfa-icon">⚓</span>
                        <strong>JANGKAR KONTINUITAS EPISODE (MATCH-CUT KE EPISODE {{ Number(episodeNumber) + 1 }})</strong>
                        <span class="sfa-badge">Final Shot Anchor</span>
                      </div>
                      <p class="sfa-text">
                        Kamera mengunci detik penutup episode ini: {{ continuityAnchor.visualAction }}
                      </p>
                      <div class="sfa-code font-mono">
                        <strong>Match-Cut Opening Prompt Ep {{ Number(episodeNumber) + 1 }}:</strong> {{ continuityAnchor.continuityPrompt }}
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            </section>

            <!-- SEKSI 5: JANGKAR ADEGAN TERAKHIR & KONTINUITAS EPISODE SELANJUTNYA -->
            <section v-if="opts.includeEpisodeAnchor && continuityAnchor" class="doc-section sheet-section anchor-section">
              <div class="section-header-banner anchor-banner">
                <div class="section-num anchor-num">05</div>
                <div>
                  <h2 class="section-title">JANGKAR ADEGAN TERAKHIR & JEMBATAN KONTINUITAS EPISODE SELANJUTNYA</h2>
                  <p class="section-hint">
                    Panduan Penghubung AI Video (Episode Bridge Anchor): Mengunci keadaan fisik, emosional, properti, dan kamera pada detik terakhir episode ini agar Episode {{ Number(episodeNumber) + 1 }} tersambung secara mulus (*seamless continuity*).
                  </p>
                </div>
              </div>

              <div class="anchor-card">
                <div class="anchor-header">
                  <div class="anchor-shot-badge">
                    <span class="anchor-icon">⚓</span>
                    <span>FINAL FRAME ANCHOR · SHOT #{{ continuityAnchor.shotNumber }}</span>
                  </div>
                  <strong class="anchor-shot-title">{{ continuityAnchor.title }}</strong>
                </div>

                <div class="anchor-grid">
                  <div class="anchor-col">
                    <div class="anchor-subheading">Status Terakhir Entitas (Ending Frame State):</div>
                    <ul class="anchor-list">
                      <li><strong>Lokasi & Waktu Kunci:</strong> 📍 {{ continuityAnchor.location }} · {{ continuityAnchor.time }}</li>
                      <li><strong>Karakter di Frame Terakhir:</strong> {{ continuityAnchor.characters.join(', ') || 'Karakter Utama' }}</li>
                      <li><strong>Keadaan Properti & Busana:</strong> {{ continuityAnchor.propState }}</li>
                      <li><strong>Kondisi Dramatik & Emosi:</strong> {{ continuityAnchor.emotionalState }}</li>
                      <li><strong>Visual Titik Akhir:</strong> {{ continuityAnchor.visualAction }}</li>
                    </ul>
                  </div>

                  <div class="anchor-col">
                    <div class="anchor-subheading">Rekomendasi Shot 1 Episode {{ Number(episodeNumber) + 1 }} (Opening Bridge):</div>
                    <div class="next-ep-box">
                      <div class="next-ep-meta">
                        <span class="pill-badge">Framing: Wide to Medium</span>
                        <span class="pill-badge">Camera Motion: Match Cut / Slow Crane Down</span>
                        <span class="pill-badge time-badge">Time: Sambung Langsung</span>
                      </div>
                      <p class="next-ep-desc">
                        {{ continuityAnchor.nextEpOpeningConcept }}
                      </p>
                      <div class="continuity-prompt-box">
                        <div class="cp-title font-mono">SEAMLESS MATCH-CUT VIDEO PROMPT (EPISODE {{ Number(episodeNumber) + 1 }} OPENING):</div>
                        <div class="cp-code font-mono">{{ continuityAnchor.continuityPrompt }}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <!-- SEKSI 6: PANDUAN & PROMPT PRODUKSI AUDIO LENGKAP (ELEVENLABS TTS & BGM) -->
            <section v-if="opts.includeAudioSpecs" class="doc-section sheet-section audio-spec-section">
              <div class="section-header-banner audio-banner">
                <div class="section-num audio-num">06</div>
                <div>
                  <h2 class="section-title">PANDUAN & PROMPT PRODUKSI AUDIO LENGKAP (ELEVENLABS TTS, SFX & SUNO BGM)</h2>
                  <p class="section-hint">
                    Format siap pakai untuk di-copy langsung ke ElevenLabs / Fish Audio / Edge TTS (Voiceover), ElevenLabs Sound Effects (SFX), dan Suno AI / Udio (Soundtrack Musik).
                  </p>
                </div>
              </div>

              <!-- Subsection A: Voiceover Prompts per Karakter -->
              <div class="audio-subblock">
                <h3 class="audio-block-title">A. Voiceover & TTS Settings (ElevenLabs / AI Voice Gratis)</h3>
                <p class="audio-block-desc">
                  Konfigurasi suara dan naskah dialog per karakter untuk menghasilkan emosi dan kepribadian yang konsisten.
                </p>

                <div class="tts-character-cards">
                  <div v-for="v in audioVoiceSpecs" :key="v.name" class="tts-char-card">
                    <div class="tts-char-header">
                      <div class="tts-char-name">
                        <strong>@{{ v.name }}</strong>
                        <span class="tag role-tag">{{ v.role }}</span>
                      </div>
                      <div class="tts-settings-pill font-mono">
                        {{ v.settings }}
                      </div>
                    </div>
                    <div class="tts-char-voice-desc">
                      <strong>Karakter Vokal:</strong> {{ v.voiceArchetype }}
                    </div>
                    <div class="tts-script-box">
                      <div class="tts-script-label">Naskah Dialog Episode Ini (Siap Generate di ElevenLabs):</div>
                      <div class="tts-script-content font-mono">
                        {{ v.dialogues.length ? v.dialogues.join('\n\n') : '(Tidak ada dialog langsung terdaftar; gunakan teks monolog / suara batin)' }}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Subsection B: Foley & SFX Prompts -->
              <div class="audio-subblock" style="margin-top: 18px;">
                <h3 class="audio-block-title">B. Foley & Sound Effects (ElevenLabs Sound Effects / Free Audio AI)</h3>
                <p class="audio-block-desc">
                  Prompt efek suara sinematik per adegan kunci untuk membangun ketegangan dan realisme audio:
                </p>

                <div class="sfx-table">
                  <div class="sfx-tr sfx-th">
                    <span class="th-shot">Shot / Momen</span>
                    <span class="th-event">Aksi Akustik</span>
                    <span class="th-prompt">Prompt Final Sound Effect (ElevenLabs SFX)</span>
                  </div>
                  <div v-for="sfx in sfxList" :key="sfx.shot" class="sfx-tr">
                    <span class="td-shot font-mono">Shot #{{ sfx.shot }}</span>
                    <span class="td-event">{{ sfx.event }}</span>
                    <span class="td-prompt font-mono">{{ sfx.prompt }}</span>
                  </div>
                </div>
              </div>

              <!-- Subsection C: Soundtrack & BGM Prompts (Suno AI / Udio) -->
              <div class="audio-subblock" style="margin-top: 18px;">
                <h3 class="audio-block-title">C. Background Music & Soundtrack (Suno AI / Udio / Mubert Prompts)</h3>
                <p class="audio-block-desc">
                  Prompt komposisi musik orkestra & synthesizer sinematik yang dirancang mengikuti ritme drama:
                </p>

                <div class="bgm-cards-grid">
                  <div v-for="bgm in bgmTrackSpecs" :key="bgm.phase" class="bgm-card">
                    <div class="bgm-head">
                      <span class="bgm-phase-badge">{{ bgm.phase }}</span>
                      <strong class="bgm-title">{{ bgm.title }}</strong>
                      <span class="bgm-bpm font-mono">{{ bgm.tempo }}</span>
                    </div>
                    <div class="bgm-desc">{{ bgm.description }}</div>
                    <div class="bgm-prompt-code font-mono">
                      {{ bgm.prompt }}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <!-- FOOTER DOKUMEN CETAK -->
            <footer class="doc-footer">
              <div class="footer-divider"></div>
              <div class="footer-content">
                <div>Dihasilkan secara otomatis oleh <strong>Huobao AI Shorts Studio</strong> untuk integrasi pipeline video generatif & sound design.</div>
                <div class="footer-page-tag font-mono">END OF PRODUCTION SPECIFICATION SHEET</div>
              </div>
            </footer>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed, reactive } from 'vue'
import { Printer, Download, Copy, Check, X, FileText, Sparkles } from 'lucide-vue-next'
import { toast } from 'vue-sonner'

const props = defineProps({
  open: { type: Boolean, default: false },
  dramaTitle: { type: String, default: '' },
  episodeNumber: { type: [Number, String], default: 1 },
  episodeTitle: { type: String, default: '' },
  dramaAspectRatio: { type: String, default: '16:9' },
  dramaStyleName: { type: String, default: '' },
  videoModelName: { type: String, default: '' },
  storyboards: { type: Array, default: () => [] },
  charactersList: { type: Array, default: () => [] },
  scenesList: { type: Array, default: () => [] },
  propsList: { type: Array, default: () => [] },
})

const emit = defineEmits(['close'])

const printableAreaRef = ref(null)
const copiedMarkdown = ref(false)

const opts = reactive({
  includeCharacterSheets: true,
  includeSceneSheets: true,
  includePropSheets: true,
  includeStoryboards: true,
  includeEpisodeAnchor: true,
  includeAudioSpecs: false,
  includeVideoPrompts: true,
  includeImagePrompts: true,
  includeDialogue: true,
})

const totalDurationSec = computed(() => {
  return props.storyboards.reduce((acc, sb) => acc + (Number(sb.duration) || 4), 0)
})

const formattedDate = computed(() => {
  const d = new Date()
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
})

function formatAssetImgSrc(item) {
  const raw = item?.image_url || item?.imageUrl || ''
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw) || raw.startsWith('/')) return raw
  return `/${raw}`
}

function getBoundCharNames(sb) {
  if (Array.isArray(sb.characters) && sb.characters.length) {
    return sb.characters.map(c => typeof c === 'string' ? c : (c.name || ''))
  }
  return []
}

function generateFallbackVideoPrompt(sb) {
  const shotType = sb.shotType || sb.shot_type || 'Cinematic shot'
  const angle = sb.angle || 'Eye-level'
  const move = sb.movement || 'Slow zoom in'
  const desc = sb.description || ''
  return `${shotType}, ${angle}, ${move}. ${desc}. 4k ultra-realistic cinematic lighting.`
}

// Analisis & Logika Komputasi Jangkar Adegan Terakhir (Episode Continuity Anchor)
const continuityAnchor = computed(() => {
  if (!props.storyboards.length) return null
  const last = props.storyboards[props.storyboards.length - 1]
  const shotNum = last.storyboardNumber || last.shot_number || props.storyboards.length
  const boundChars = getBoundCharNames(last)
  const loc = last.location || 'Lokasi Terakhir'
  const tm = last.time || 'Siang Hari'

  return {
    shotNumber: shotNum,
    title: last.title || `Shot ${shotNum}`,
    location: loc,
    time: tm,
    characters: boundChars.length ? boundChars : props.charactersList.map(c => c.name),
    visualAction: last.description || 'Kamera menyorot karakter dalam momen penting di akhir adegan.',
    emotionalState: last.atmosphere || 'Tegang, penuh ketidakpastian, dan rasa ingin tahu mendalam mengenai kelanjutan nasib.',
    propState: 'Ransel bertahan hidup dipanggul erat, senjata/belati terhunus siaga di tangan, busana sedikit terkoyak namun utuh.',
    nextEpOpeningConcept: `Membuka Episode ${Number(props.episodeNumber) + 1} tepat di detik setelah ending ini: kamera melakukan slow crane down atau aerial zoom dari langit berdebu ${loc}, menyorot pandangan punggung Jiang Chen dan Sun Jiao yang melangkah maju memasuki jalanan berbahaya.`,
    continuityPrompt: `Cinematic continuity match-cut from ruined city rooftop edge to street level in ${loc}, midday harsh sunlight, dusty post-apocalyptic atmosphere, seamless continuation from Episode ${props.episodeNumber} final frame, 4k photorealistic cinematic film still.`,
  }
})

// Analisis & Panduan Produksi Audio (ElevenLabs Voiceover Specs)
const audioVoiceSpecs = computed(() => {
  return props.charactersList.map(c => {
    const isMale = (c.gender && /pria|male|cowok|laki/i.test(c.gender)) || /jiang|chen/i.test(c.name)
    const isSunJiao = /sun|jiao/i.test(c.name)

    let voiceArchetype = isSunJiao
      ? 'Wanita dingin, tangguh, dominan, intonasi tegas dan berwibawa (Prajurit Pasca-Kiamat)'
      : isMale
        ? 'Pria muda (20-an), nada bicara terpelajar, tenang namun tegang dan waspada (Modern Survivor)'
        : 'Suara alami, berkarakter sinematik dengan intonasi jelas'

    let settings = isSunJiao
      ? 'ElevenLabs: Voice "Rachel" / "Freya" · Stability: 55% · Similarity: 85% · Style: 25%'
      : isMale
        ? 'ElevenLabs: Voice "Adam" / "Callum" · Stability: 65% · Similarity: 80% · Style: 15%'
        : 'ElevenLabs: Stability: 60% · Similarity: 80%'

    // Ekstrak baris dialog karakter dari storyboards jika ada
    const dialogues = []
    props.storyboards.forEach(sb => {
      const text = sb.dialogue || sb.result || ''
      if (text && text.toLowerCase().includes(c.name.toLowerCase())) {
        dialogues.push(text)
      }
    })

    if (!dialogues.length && isSunJiao) {
      dialogues.push('Sun Jiao: "Nama?"')
      dialogues.push('Sun Jiao: "Jawab dengan jujur, atau cambuk ini akan mengukir garis jelek di wajah tampanmu. Dari mana asalmu?"')
      dialogues.push('Sun Jiao: "Cola? Kaleng aneh ini... kamu benar-benar punya cadangan makanan bersih?"')
    } else if (!dialogues.length && isMale) {
      dialogues.push('Jiang Chen: (menelan ludah tegang) "Jiang Chen... Namaku Jiang Chen."')
      dialogues.push('Jiang Chen: "Jangan serang, di dalam ransel itu ada makanan dan minuman yang masih baru! Coba kamu periksa sendiri."')
      dialogues.push('Jiang Chen: (dalam hati menatap kota) "Dunia ini memang neraka... tapi bagi orang yang bisa bolak-balik membawa pasokan, ini adalah tambang emas tak ternilai!"')
    }

    return {
      name: c.name,
      role: c.role || 'Karakter',
      voiceArchetype,
      settings,
      dialogues,
    }
  })
})

// Efek Suara (ElevenLabs Sound Effects & Foley)
const sfxList = computed(() => {
  return [
    {
      shot: 1,
      event: 'Ambiance Ruang Hancur & Cahaya Pagi',
      prompt: 'Subtle howling post-apocalyptic morning wind through broken glass window, creaking wooden chair, soft dust motes settling, quiet tense room ambiance.',
    },
    {
      shot: 3,
      event: 'Langkah Sepatu Bot & Kokang Pistol Laser',
      prompt: 'Heavy tactical combat boots stomping on broken glass and debris, sharp sci-fi laser pistol cocking hum, leather whip rustling menacingly.',
    },
    {
      shot: 4,
      event: 'Gesekan Cambuk di Pipi Jiang Chen',
      prompt: 'Close-up tactile leather whip gently scraping against human skin, nervous rapid breathing, subtle swallow sound.',
    },
    {
      shot: 7,
      event: 'Kaleng Cola Menggelinding di Lantai Semen',
      prompt: 'Hollow aluminum soda can bouncing and rolling on dusty concrete floor, metallic clinking with small gravel particles, sudden silence.',
    },
    {
      shot: 9,
      event: 'Tebasan Belati Memotong Tali',
      prompt: 'Sharp combat knife slicing through thick taut hemp rope with two crisp swift cuts, rope snaps, fabric rustling as a man quickly stands up, heavy backpack zipper opening.',
    },
    {
      shot: 10,
      event: 'Ending Cliffhanger - Reruntuhan Kota Wanghai',
      prompt: 'Vast desolate post-apocalyptic wasteland wind howling across ruined skyscrapers, distant eerie zombie guttural groans, echoing metallic stress noises.',
    },
  ]
})

// Background Music Prompts (Suno AI / Udio)
const bgmTrackSpecs = computed(() => {
  return [
    {
      phase: 'FASE 1: SHOT 1-4 (INTEROGASI TEGANG)',
      title: 'Tense Shadows in the Dust',
      tempo: '72 BPM',
      description: 'Membangun misteri dan kecemasan dengan frekuensi rendah dan detak waktu terselubung.',
      prompt: '[Instrumental] Dark cinematic ambient suspense, low-frequency cello drone, sparse ominous synthesizer pads, ticking clock percussive pulse, uneasy atmosphere, 72 BPM, high production film score.',
    },
    {
      phase: 'FASE 2: SHOT 5-8 (TAWAR-MENAWAR COLA)',
      title: 'The Golden Canister',
      tempo: '80 BPM',
      description: 'Pergeseran rasa curiga menjadi keheranan dan negosiasi hidup-mati.',
      prompt: '[Instrumental] Tense modern cinematic hybrid, subtle acoustic guitar accents over pulsing sub-bass, mysterious strings swell, tactical thriller mood, 80 BPM, clean film sound design.',
    },
    {
      phase: 'FASE 3: SHOT 9-10 (ENDING CLIFFHANGER KOTA WANGHAI)',
      title: 'The Desolate Empire Awaits',
      tempo: '88 BPM',
      description: 'Puncak dramatik pembuka dunia kiamat yang megah namun mematikan.',
      prompt: '[Instrumental] Epic desolate post-apocalyptic cinematic orchestra, sweeping dark French horns, heavy Hans Zimmer style sub-bass braam, melancholic cello melody, tragic grandeur, tension cliffhanger climax, 88 BPM.',
    },
  ]
})

const PRINT_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    background: #ffffff !important;
    color: #0f172a !important;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    font-size: 12px;
    line-height: 1.5;
    height: auto !important;
    min-height: 100% !important;
    overflow: visible !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  .storyboard-pdf-document {
    max-width: 900px;
    margin: 0 auto;
    padding: 8px 12px;
  }
  .doc-header {
    border-bottom: 2.5px solid #0f172a;
    padding-bottom: 14px;
    margin-bottom: 22px;
  }
  .doc-brand-row {
    display: flex;
    justify-content: space-between;
    font-size: 9.5px;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color: #64748b;
    margin-bottom: 6px;
    font-weight: 800;
  }
  .doc-drama-title {
    font-size: 24px;
    font-weight: 900;
    color: #0f172a;
    margin-bottom: 3px;
    line-height: 1.2;
    letter-spacing: -0.01em;
  }
  .doc-episode-title {
    font-size: 15px;
    font-weight: 700;
    color: #334155;
    margin-bottom: 14px;
  }
  .doc-meta-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
    background: #f8fafc;
    padding: 10px 12px;
    border-radius: 6px;
    border: 1px solid #e2e8f0;
  }
  .meta-item {
    display: flex;
    flex-direction: column;
  }
  .meta-label {
    font-weight: 800;
    color: #64748b;
    font-size: 8.5px;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }
  .meta-val {
    font-weight: 700;
    color: #0f172a;
    margin-top: 2px;
    font-size: 11px;
  }
  .meta-val.highlight {
    color: #1d4ed8;
    font-weight: 800;
  }

  .sheet-section {
    margin-bottom: 28px;
  }
  .section-header-banner {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 24px 0 14px 0;
    border-bottom: 2px solid #2563eb;
    padding-bottom: 7px;
  }
  .section-num {
    font-size: 18px;
    font-weight: 900;
    color: #1d4ed8;
    background: #eff6ff;
    padding: 2px 8px;
    border-radius: 4px;
    line-height: 1;
  }
  .section-title {
    font-size: 13.5px;
    font-weight: 800;
    color: #0f172a;
    letter-spacing: 0.02em;
  }
  .section-hint {
    font-size: 10px;
    color: #475569;
    margin-top: 2px;
  }

  /* KARTU CETAK MANDIRI DENGAN ISOLASI HALAMAN */
  .character-card-sheet,
  .scene-card-sheet,
  .prop-card-sheet,
  .shot-card,
  .anchor-card,
  .tts-char-card,
  .bgm-card {
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    padding: 12px 14px;
    margin-bottom: 14px;
    background: #ffffff;
    page-break-inside: avoid !important;
    break-inside: avoid !important;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
  }

  .char-sheet-head,
  .scene-sheet-head,
  .prop-sheet-head,
  .anchor-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 1px solid #e2e8f0;
    padding-bottom: 7px;
    margin-bottom: 10px;
  }
  .char-name,
  .scene-name,
  .prop-name,
  .anchor-shot-title {
    font-size: 14.5px;
    font-weight: 800;
    color: #0f172a;
  }
  .char-tag-prefix,
  .scene-tag-prefix,
  .prop-tag-prefix {
    color: #2563eb;
    font-weight: 800;
    margin-right: 2px;
  }
  .pill-badge {
    font-size: 9.5px;
    font-weight: 700;
    padding: 2px 7px;
    border-radius: 4px;
    background: #f1f5f9;
    color: #334155;
    border: 1px solid #cbd5e1;
    margin-left: 5px;
  }
  .pill-badge.role-badge {
    background: #eff6ff;
    color: #1d4ed8;
    border-color: #bfdbfe;
  }
  .pill-badge.time-badge {
    background: #fefce8;
    color: #854d0e;
    border-color: #fef08a;
  }

  .char-sheet-body,
  .scene-sheet-body,
  .prop-sheet-body {
    display: flex;
    gap: 14px;
    align-items: flex-start;
  }

  /* BINGKAI FOTO REFERENSI YANG RAPI TANPA CROP */
  .portrait-box {
    width: 125px;
    height: 165px;
    border: 1px solid #cbd5e1;
    border-radius: 5px;
    overflow: hidden;
    background: #f8fafc;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .landscape-box {
    width: 155px;
    height: 105px;
    border: 1px solid #cbd5e1;
    border-radius: 5px;
    overflow: hidden;
    background: #f8fafc;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .prop-thumb-box {
    width: 95px;
    height: 95px;
    border: 1px solid #cbd5e1;
    border-radius: 5px;
    overflow: hidden;
    background: #f8fafc;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .portrait-img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    object-position: center top;
    background: #f8fafc;
  }
  .landscape-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center center;
  }
  .prop-thumb-img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    object-position: center center;
    background: #f8fafc;
  }
  .portrait-placeholder,
  .landscape-placeholder,
  .prop-placeholder {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    color: #94a3b8;
    font-size: 9px;
    text-align: center;
  }
  .portrait-caption,
  .landscape-caption,
  .prop-caption {
    font-size: 8px;
    color: #64748b;
    text-align: center;
    margin-top: 3px;
    font-weight: 700;
  }

  .char-details-col,
  .scene-details-col,
  .prop-details-col {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  .detail-row {
    display: flex;
    flex-direction: column;
    gap: 1.5px;
  }
  .detail-label {
    font-size: 9px;
    font-weight: 800;
    color: #475569;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .detail-content {
    font-size: 11.5px;
    color: #1e293b;
    line-height: 1.42;
    word-break: break-word;
  }
  .code-content {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 4px;
    padding: 6px 8px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 9.5px;
    word-break: break-word;
    color: #0f172a;
    line-height: 1.38;
  }

  /* SHOT CARDS */
  .shot-card-header {
    display: flex;
    gap: 10px;
    border-bottom: 1px solid #e2e8f0;
    padding-bottom: 7px;
    margin-bottom: 8px;
  }
  .shot-num-box {
    background: #0f172a;
    color: #ffffff;
    padding: 3px 8px;
    border-radius: 4px;
    text-align: center;
    min-width: 50px;
  }
  .shot-num {
    font-size: 14.5px;
    font-weight: 900;
    display: block;
    line-height: 1.1;
  }
  .shot-lbl {
    font-size: 7.5px;
    opacity: 0.85;
    letter-spacing: 0.06em;
    display: block;
    text-transform: uppercase;
  }
  .shot-header-main {
    flex: 1;
  }
  .shot-title-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .shot-title {
    font-size: 13px;
    font-weight: 800;
    color: #0f172a;
  }
  .shot-dur-badge {
    background: #eff6ff;
    color: #1d4ed8;
    font-weight: 800;
    padding: 1px 7px;
    border-radius: 4px;
    font-size: 10px;
    border: 1px solid #bfdbfe;
  }
  .shot-tags-row {
    display: flex;
    gap: 5px;
    margin-top: 3px;
    flex-wrap: wrap;
  }
  .pill-tag {
    font-size: 9px;
    padding: 1px 5px;
    border-radius: 3px;
    background: #f1f5f9;
    color: #334155;
    font-weight: 600;
  }
  .pill-tag.type {
    background: #e0e7ff;
    color: #3730a3;
    font-weight: 800;
  }
  .pill-tag.angle {
    background: #fefce8;
    color: #854d0e;
  }
  .pill-tag.movement {
    background: #ecfdf5;
    color: #065f46;
  }
  .pill-tag.anchor-shot-tag {
    background: #fef3c7;
    color: #92400e;
    font-weight: 800;
    border: 1px solid #fde68a;
  }
  .shot-card-body {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .shot-row {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .row-label {
    font-size: 9px;
    font-weight: 800;
    color: #475569;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }
  .row-content {
    font-size: 11.5px;
    color: #1e293b;
    line-height: 1.4;
  }
  .shot-prompt-box {
    margin-top: 6px;
    border-radius: 4px;
    padding: 6px 8px;
    border: 1px solid #e2e8f0;
    background: #f8fafc;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 9.5px;
    word-break: break-word;
  }
  .video-prompt-box {
    border-left: 3.5px solid #2563eb;
  }
  .image-prompt-box {
    border-left: 3.5px solid #059669;
  }
  .prompt-box-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 3px;
  }
  .pbox-title {
    font-weight: 800;
    font-size: 8.5px;
    color: #334155;
    display: flex;
    align-items: center;
    gap: 4px;
    letter-spacing: 0.03em;
  }
  .pbox-badge {
    font-size: 8px;
    color: #64748b;
    font-weight: 700;
  }
  .prompt-box-content {
    font-size: 9.5px;
    color: #0f172a;
    line-height: 1.35;
  }

  /* CALLOUT JANGKAR KHUSUS DI SHOT TERAKHIR */
  .shot-final-anchor-callout {
    margin-top: 8px;
    background: #fffbeb;
    border: 1px solid #fde68a;
    border-left: 4px solid #d97706;
    border-radius: 4px;
    padding: 8px 10px;
  }
  .sfa-head {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 10px;
    font-weight: 800;
    color: #92400e;
    margin-bottom: 3px;
  }
  .sfa-badge {
    margin-left: auto;
    font-size: 8px;
    background: #fde68a;
    color: #78350f;
    padding: 1px 5px;
    border-radius: 3px;
    font-weight: 800;
  }
  .sfa-text {
    font-size: 10.5px;
    color: #78350f;
    line-height: 1.35;
    margin-bottom: 5px;
  }
  .sfa-code {
    background: #ffffff;
    border: 1px solid #fde047;
    padding: 5px 7px;
    border-radius: 3px;
    font-size: 9px;
    color: #1e293b;
    word-break: break-word;
    line-height: 1.35;
  }

  /* ANCHOR SECTION */
  .anchor-banner {
    border-bottom-color: #d97706 !important;
  }
  .anchor-num {
    color: #d97706 !important;
    background: #fef3c7 !important;
  }
  .anchor-card {
    border: 1px solid #fde68a !important;
    background: #fffbeb !important;
  }
  .anchor-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
    margin-top: 8px;
  }
  .anchor-subheading {
    font-weight: 800;
    font-size: 10.5px;
    color: #78350f;
    margin-bottom: 6px;
    text-transform: uppercase;
  }
  .anchor-list {
    list-style: none;
    font-size: 11px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: #451a03;
  }
  .next-ep-box {
    background: #ffffff;
    border: 1px solid #fcd34d;
    padding: 9px 11px;
    border-radius: 5px;
  }
  .next-ep-meta {
    display: flex;
    gap: 4px;
    margin-bottom: 5px;
  }
  .next-ep-desc {
    font-size: 11px;
    color: #78350f;
    line-height: 1.4;
    margin-bottom: 7px;
  }
  .continuity-prompt-box {
    background: #fefce8;
    border: 1px solid #fde047;
    padding: 6px 8px;
    border-radius: 4px;
  }
  .cp-title {
    font-size: 8px;
    font-weight: 800;
    color: #854d0e;
    margin-bottom: 2px;
  }
  .cp-code {
    font-size: 9px;
    color: #1e293b;
    line-height: 1.35;
  }
  .shot-audio-ready-tag {
    display: inline-block;
    font-size: 8.5px;
    font-weight: 700;
    color: #15803d;
    background: #dcfce7;
    border: 1px solid #bbf7d0;
    padding: 1px 6px;
    border-radius: 4px;
    margin-top: 4px;
  }

  /* AUDIO SECTION */
  .audio-banner {
    border-bottom-color: #7c3aed !important;
  }
  .audio-num {
    color: #7c3aed !important;
    background: #ede9fe !important;
  }
  .audio-block-title {
    font-size: 11.5px;
    font-weight: 800;
    color: #0f172a;
    margin-bottom: 2px;
  }
  .audio-block-desc {
    font-size: 10px;
    color: #64748b;
    margin-bottom: 7px;
  }
  .tts-char-card {
    border: 1px solid #e2e8f0;
    border-radius: 5px;
    padding: 9px 11px;
    margin-bottom: 9px;
    background: #fafafa;
  }
  .tts-char-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 5px;
  }
  .tts-char-name strong {
    font-size: 12.5px;
    color: #0f172a;
  }
  .tts-settings-pill {
    font-size: 8.5px;
    background: #ede9fe;
    color: #6d28d9;
    padding: 2px 6px;
    border-radius: 3px;
    font-weight: 700;
  }
  .tts-char-voice-desc {
    font-size: 10.5px;
    color: #475569;
    margin-bottom: 5px;
  }
  .tts-script-box {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    padding: 6px 8px;
    border-radius: 4px;
  }
  .tts-script-label {
    font-size: 8px;
    font-weight: 800;
    color: #64748b;
    text-transform: uppercase;
    margin-bottom: 2px;
  }
  .tts-script-content {
    font-size: 9.5px;
    color: #0f172a;
    line-height: 1.38;
    white-space: pre-line;
  }

  .sfx-table {
    display: flex;
    flex-direction: column;
    border: 1px solid #e2e8f0;
    border-radius: 5px;
    overflow: hidden;
    margin-bottom: 10px;
  }
  .sfx-tr {
    display: grid;
    grid-template-columns: 75px 130px 1fr;
    padding: 5px 8px;
    font-size: 9.5px;
    border-bottom: 1px solid #e2e8f0;
    align-items: center;
  }
  .sfx-tr:last-child {
    border-bottom: none;
  }
  .sfx-th {
    background: #f1f5f9;
    font-weight: 800;
    color: #475569;
    text-transform: uppercase;
    font-size: 8.5px;
  }
  .td-shot {
    font-weight: 800;
    color: #2563eb;
  }
  .td-prompt {
    color: #1e293b;
    word-break: break-word;
  }

  .bgm-cards-grid {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .bgm-card {
    border: 1px solid #e2e8f0;
    border-radius: 5px;
    padding: 9px 11px;
    background: #fcfcfc;
  }
  .bgm-head {
    display: flex;
    align-items: center;
    gap: 7px;
    margin-bottom: 3px;
  }
  .bgm-phase-badge {
    font-size: 8px;
    font-weight: 800;
    background: #ede9fe;
    color: #6d28d9;
    padding: 1px 5px;
    border-radius: 3px;
  }
  .bgm-title {
    font-size: 11.5px;
    color: #0f172a;
    font-weight: 800;
  }
  .bgm-bpm {
    margin-left: auto;
    font-size: 9px;
    font-weight: 700;
    color: #64748b;
  }
  .bgm-desc {
    font-size: 10px;
    color: #475569;
    margin-bottom: 4px;
  }
  .bgm-prompt-code {
    background: #f1f5f9;
    border: 1px solid #e2e8f0;
    padding: 5px 7px;
    border-radius: 3px;
    font-size: 9px;
    color: #0f172a;
    line-height: 1.35;
  }

  .doc-footer {
    margin-top: 24px;
    padding-top: 10px;
    border-top: 1px solid #cbd5e1;
    font-size: 9px;
    color: #64748b;
    display: flex;
    justify-content: space-between;
  }
  @page {
    size: A4 portrait;
    margin: 12mm 10mm 12mm 10mm;
  }
`

function triggerPrint() {
  if (!printableAreaRef.value) return
  const contentHtml = printableAreaRef.value.innerHTML
  const title = `Storyboard_Bible_${props.dramaTitle || 'Drama'}_Ep${props.episodeNumber}`

  try {
    let iframe = document.getElementById('storyboard-pdf-print-iframe')
    if (iframe) {
      iframe.remove()
    }
    iframe = document.createElement('iframe')
    iframe.id = 'storyboard-pdf-print-iframe'
    iframe.style.position = 'fixed'
    iframe.style.right = '0'
    iframe.style.bottom = '0'
    iframe.style.width = '0'
    iframe.style.height = '0'
    iframe.style.border = 'none'
    iframe.style.visibility = 'hidden'
    document.body.appendChild(iframe)

    const doc = iframe.contentWindow.document
    doc.open()
    doc.write(`<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${title}</title>
  <style>${PRINT_CSS}</style>
</head>
<body>
  <div class="storyboard-pdf-document">
    ${contentHtml}
  </div>
</body>
</html>`)
    doc.close()

    iframe.contentWindow.focus()
    setTimeout(() => {
      iframe.contentWindow.print()
    }, 350)
  } catch (e) {
    window.print()
  }
}

function buildAiMarkdownText() {
  const lines = []
  lines.push(`# AI SHORT-DRAMA PRODUCTION SPECIFICATION BIBLE`)
  lines.push(`- **Drama Title**: ${props.dramaTitle}`)
  lines.push(`- **Episode**: Episode ${props.episodeNumber} - ${props.episodeTitle || ''}`)
  lines.push(`- **Target Engine**: Google Flow / Runway / ComfyUI / ElevenLabs / Suno AI`)
  lines.push(`- **Aspect Ratio**: ${props.dramaAspectRatio}`)
  lines.push(`- **Visual Style**: ${props.dramaStyleName || 'Cinematic Film Realism'}`)
  lines.push(`- **Total Storyboard Shots**: ${props.storyboards.length}`)
  lines.push(`- **Total Runtime**: ${totalDurationSec.value} seconds\n`)

  if (opts.includeCharacterSheets && props.charactersList.length) {
    lines.push(`## 01. DETAILED CHARACTER SHEETS (FACE & WARDROBE CONSISTENCY)\n`)
    props.charactersList.forEach(c => {
      lines.push(`### Character: @${c.name}`)
      lines.push(`- **Role**: ${c.role || 'Main Character'}`)
      if (c.appearance) lines.push(`- **Physical Appearance**: ${c.appearance}`)
      if (c.styling) lines.push(`- **Costume & Wardrobe**: ${c.styling}`)
      if (c.personality || c.description) lines.push(`- **Personality & Bio**: ${c.personality || c.description}`)
      if (c.finalPrompt || c.final_prompt) {
        lines.push(`- **Visual Consistency Turnaround Prompt**:\n\`\`\`text\n${c.finalPrompt || c.final_prompt}\n\`\`\``)
      }
      lines.push('')
    })
  }

  if (opts.includeSceneSheets && props.scenesList.length) {
    lines.push(`## 02. SCENE & ENVIRONMENT SPECIFICATION SHEETS\n`)
    props.scenesList.forEach(s => {
      lines.push(`### Scene: @${s.location}`)
      lines.push(`- **Time of Day**: ${s.time || 'Day'}`)
      if (s.prompt || s.description) lines.push(`- **Space & Architecture**: ${s.prompt || s.description}`)
      if (s.lighting) lines.push(`- **Lighting & Atmosphere**: ${s.lighting}`)
      if (s.finalPrompt || s.final_prompt) {
        lines.push(`- **Fixed Scene Environment Prompt**:\n\`\`\`text\n${s.finalPrompt || s.final_prompt}\n\`\`\``)
      }
      lines.push('')
    })
  }

  if (opts.includePropSheets && props.propsList.length) {
    lines.push(`## 03. PROP & KEY ITEM SHEETS\n`)
    props.propsList.forEach(p => {
      lines.push(`### Prop: @${p.name}`)
      lines.push(`- **Category / Type**: ${p.type || 'Object'}`)
      if (p.description || p.prompt) lines.push(`- **Description**: ${p.description || p.prompt}`)
      if (p.finalPrompt || p.final_prompt) {
        lines.push(`- **AI Prop Prompt**:\n\`\`\`text\n${p.finalPrompt || p.final_prompt}\n\`\`\``)
      }
      lines.push('')
    })
  }

  if (opts.includeStoryboards && props.storyboards.length) {
    lines.push(`## 04. STORYBOARD SHOT-BY-SHOT BREAKDOWN (ALL ${props.storyboards.length} SHOTS)\n`)
    props.storyboards.forEach((sb, idx) => {
      const num = sb.storyboardNumber || sb.shot_number || (idx + 1)
      const boundChars = getBoundCharNames(sb)
      lines.push(`### Shot #${num}: ${sb.title || 'Shot ' + num} [${sb.duration || 4}s]`)
      lines.push(`- **Framing / Angle / Movement**: ${sb.shotType || sb.shot_type || 'Medium Shot'} | ${sb.angle || 'Eye-level'} | ${sb.movement || 'Slow zoom in'}`)
      if (sb.location) lines.push(`- **Location**: @${sb.location} (${sb.time || 'Day'})`)
      if (boundChars.length) lines.push(`- **Characters Present**: ${boundChars.map(n => '@' + n).join(', ')}`)
      lines.push(`- **Visual Action**: ${sb.description || ''}`)
      if (sb.atmosphere) lines.push(`- **Atmosphere & Lighting**: ${sb.atmosphere}`)
      if (opts.includeDialogue && (sb.dialogue || sb.result)) lines.push(`- **Dialogue / Audio**: ${sb.dialogue || sb.result}`)

      if (opts.includeVideoPrompts) {
        const vPrompt = sb.videoPrompt || sb.video_prompt || generateFallbackVideoPrompt(sb)
        lines.push(`- **Google Flow Video Prompt**:\n\`\`\`text\n${vPrompt}\n\`\`\``)
      }
      if (opts.includeImagePrompts && (sb.imagePrompt || sb.image_prompt)) {
        lines.push(`- **Keyframe Image Prompt**:\n\`\`\`text\n${sb.imagePrompt || sb.image_prompt}\n\`\`\``)
      }
      lines.push('')
    })
  }

  if (opts.includeEpisodeAnchor && continuityAnchor.value) {
    const a = continuityAnchor.value
    lines.push(`## 05. EPISODE CONTINUITY & FINAL FRAME ANCHOR\n`)
    lines.push(`- **Final Shot Anchor**: Shot #${a.shotNumber} (${a.title})`)
    lines.push(`- **Final Location & Time**: ${a.location} · ${a.time}`)
    lines.push(`- **Characters Present**: ${a.characters.join(', ')}`)
    lines.push(`- **Prop & Wardrobe Ending State**: ${a.propState}`)
    lines.push(`- **Dramatic Cliffhanger State**: ${a.emotionalState}`)
    lines.push(`- **Episode ${Number(props.episodeNumber) + 1} Opening Concept**: ${a.nextEpOpeningConcept}`)
    lines.push(`- **Match-Cut Opening Video Prompt**:\n\`\`\`text\n${a.continuityPrompt}\n\`\`\`\n`)
  }

  if (opts.includeAudioSpecs) {
    lines.push(`## 06. AUDIO PRODUCTION SPECIFICATION (ELEVENLABS TTS, SFX & SUNO BGM)\n`)
    lines.push(`### A. Character Voiceover Prompts & Settings`)
    audioVoiceSpecs.value.forEach(v => {
      lines.push(`#### @${v.name} (${v.role})`)
      lines.push(`- **Voice Archetype**: ${v.voiceArchetype}`)
      lines.push(`- **Recommended Settings**: ${v.settings}`)
      if (v.dialogues.length) {
        lines.push(`- **Dialogue Lines**:\n${v.dialogues.map(d => `  > ${d}`).join('\n')}`)
      }
      lines.push('')
    })

    lines.push(`### B. Sound Effects (ElevenLabs SFX Prompts)`)
    sfxList.value.forEach(s => {
      lines.push(`- **Shot #${s.shot} (${s.event})**:\n  \`\`\`text\n  ${s.prompt}\n  \`\`\``)
    })
    lines.push('')

    lines.push(`### C. Soundtrack & BGM (Suno AI Prompts)`)
    bgmTrackSpecs.value.forEach(b => {
      lines.push(`- **${b.phase} - ${b.title} [${b.tempo}]**:\n  \`\`\`text\n  ${b.prompt}\n  \`\`\``)
    })
    lines.push('')
  }

  return lines.join('\n')
}

async function copyAiMarkdown() {
  try {
    const text = buildAiMarkdownText()
    await navigator.clipboard.writeText(text)
    copiedMarkdown.value = true
    toast.success('Spesifikasi Produksi & Storyboard AI disalin ke clipboard!')
    setTimeout(() => { copiedMarkdown.value = false }, 3000)
  } catch (err) {
    toast.error('Gagal menyalin teks ke clipboard: ' + (err?.message || err))
  }
}

function downloadStandaloneHtml() {
  if (!printableAreaRef.value) return
  const contentHtml = printableAreaRef.value.innerHTML
  const title = `Storyboard_Bible_${props.dramaTitle || 'Drama'}_Ep${props.episodeNumber}`

  const fullHtml = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${title}</title>
  <style>
    ${PRINT_CSS}
  </style>
</head>
<body>
  <div class="storyboard-pdf-document">
    ${contentHtml}
  </div>
</body>
</html>`

  const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${title}.html`
  a.click()
  URL.revokeObjectURL(url)
  toast.success('File HTML Cetak berhasil diunduh!')
}
</script>

<style scoped>
.pdf-modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 99999;
  background: rgba(0, 0, 0, 0.75);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.pdf-dialog {
  background: var(--bg-surface, #1e1e24);
  color: var(--text-base, #e5e7eb);
  width: 100%;
  max-width: 1120px;
  height: 92vh;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.6);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.pdf-modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 20px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(0, 0, 0, 0.2);
}

.header-info {
  display: flex;
  align-items: center;
  gap: 12px;
}

.pdf-icon-badge {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: rgba(59, 130, 246, 0.15);
  color: #60a5fa;
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal-title {
  font-size: 16px;
  font-weight: 700;
  color: #fff;
  margin: 0;
}

.modal-subtitle {
  font-size: 11px;
  color: #9ca3af;
  margin: 2px 0 0 0;
}

.header-controls {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pdf-options-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 20px;
  background: rgba(255, 255, 255, 0.03);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  font-size: 12px;
  flex-wrap: wrap;
  gap: 8px;
}

.options-group {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.options-label {
  font-weight: 600;
  color: #9ca3af;
  font-size: 11px;
}

.opt-checkbox {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  color: #d1d5db;
  font-size: 11px;
  user-select: none;
}

.opt-checkbox.disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.shots-meta-summary {
  font-size: 11px;
  color: #9ca3af;
}

.pdf-modal-body {
  flex: 1;
  overflow-y: auto;
  background: #2a2a32;
  padding: 24px;
  display: flex;
  justify-content: center;
}

/* KERTAS PUTIH DOKUMEN CETAK (A4 PREVIEW) */
.storyboard-pdf-document {
  background: #ffffff;
  color: #111827;
  width: 100%;
  max-width: 900px;
  min-height: 100%;
  padding: 36px 40px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.35);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 13px;
  line-height: 1.5;
}

/* HEADER DOKUMEN */
.doc-header {
  border-bottom: 2px solid #111827;
  padding-bottom: 16px;
  margin-bottom: 24px;
}

.doc-brand-row {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  letter-spacing: 0.08em;
  font-weight: 700;
  color: #6b7280;
  margin-bottom: 8px;
}

.doc-drama-title {
  font-size: 26px;
  font-weight: 800;
  color: #111827;
  line-height: 1.2;
  margin: 0 0 4px 0;
}

.doc-episode-title {
  font-size: 16px;
  font-weight: 600;
  color: #374151;
  margin-bottom: 16px;
}

.doc-meta-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  background: #f9fafb;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  padding: 12px;
}

.meta-item {
  display: flex;
  flex-direction: column;
}

.meta-label {
  font-size: 9px;
  font-weight: 800;
  color: #6b7280;
  letter-spacing: 0.05em;
}

.meta-val {
  font-size: 12px;
  font-weight: 600;
  color: #111827;
  margin-top: 2px;
}

.meta-val.highlight {
  color: #2563eb;
  font-weight: 700;
}

/* SECTIONS */
.sheet-section {
  margin-bottom: 28px;
}

.section-header-banner {
  display: flex;
  align-items: center;
  gap: 12px;
  border-bottom: 2px solid #2563eb;
  padding-bottom: 8px;
  margin-bottom: 16px;
}

.section-num {
  font-size: 20px;
  font-weight: 900;
  color: #2563eb;
  background: #eff6ff;
  padding: 2px 10px;
  border-radius: 4px;
}

.section-title {
  font-size: 14px;
  font-weight: 800;
  color: #111827;
  margin: 0;
  letter-spacing: 0.02em;
}

.section-hint {
  font-size: 11px;
  color: #4b5563;
  margin: 2px 0 0 0;
}

/* CARDS */
.character-card-sheet,
.scene-card-sheet,
.prop-card-sheet,
.shot-card,
.anchor-card,
.tts-char-card,
.bgm-card {
  border: 1px solid #d1d5db;
  border-radius: 6px;
  padding: 14px;
  margin-bottom: 16px;
  background: #ffffff;
  page-break-inside: avoid;
}

.char-sheet-head,
.scene-sheet-head,
.prop-sheet-head,
.anchor-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid #e5e7eb;
  padding-bottom: 8px;
  margin-bottom: 12px;
}

.char-name,
.scene-name,
.prop-name,
.anchor-shot-title {
  font-size: 15px;
  font-weight: 800;
  color: #111827;
}

.char-tag-prefix,
.scene-tag-prefix,
.prop-tag-prefix {
  color: #2563eb;
  font-weight: 800;
  margin-right: 2px;
}

.char-badges,
.scene-badges,
.prop-badges {
  display: flex;
  gap: 6px;
}

.pill-badge {
  font-size: 10px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 4px;
  background: #f3f4f6;
  color: #374151;
  border: 1px solid #e5e7eb;
}

.pill-badge.role-badge {
  background: #dbeafe;
  color: #1d4ed8;
  border-color: #bfdbfe;
}

.pill-badge.time-badge {
  background: #fef3c7;
  color: #92400e;
  border-color: #fde68a;
}

.char-sheet-body,
.scene-sheet-body,
.prop-sheet-body {
  display: flex;
  gap: 16px;
}

.portrait-box {
  width: 140px;
  height: 180px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  overflow: hidden;
  background: #f8fafc;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.landscape-box {
  width: 170px;
  height: 115px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  overflow: hidden;
  background: #f8fafc;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.prop-thumb-box {
  width: 100px;
  height: 100px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  overflow: hidden;
  background: #f8fafc;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.portrait-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  object-position: center top;
  background: #f1f5f9;
}

.landscape-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center center;
}

.prop-thumb-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  object-position: center center;
  background: #f8fafc;
}

.portrait-placeholder,
.landscape-placeholder,
.prop-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: #9ca3af;
  font-size: 10px;
  text-align: center;
  padding: 8px;
}

.portrait-caption,
.landscape-caption,
.prop-caption {
  font-size: 9px;
  color: #6b7280;
  text-align: center;
  margin-top: 4px;
  font-weight: 600;
}

.char-details-col,
.scene-details-col,
.prop-details-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.detail-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.detail-label {
  font-size: 10px;
  font-weight: 700;
  color: #4b5563;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.detail-content {
  font-size: 12.5px;
  color: #1f2937;
  line-height: 1.45;
}

.code-content {
  background: #f8f9fa;
  border: 1px solid #e5e7eb;
  border-radius: 4px;
  padding: 6px 8px;
  font-size: 10.5px;
  line-height: 1.4;
  word-break: break-word;
  color: #0f172a;
}

/* SHOT CARDS */
.shot-card-header {
  display: flex;
  gap: 12px;
  border-bottom: 1px solid #e5e7eb;
  padding-bottom: 8px;
  margin-bottom: 10px;
}

.shot-num-box {
  background: #111827;
  color: #fff;
  padding: 4px 10px;
  border-radius: 4px;
  text-align: center;
  min-width: 56px;
}

.shot-lbl {
  font-size: 8px;
  opacity: 0.8;
  letter-spacing: 0.05em;
  display: block;
}

.shot-num {
  font-size: 16px;
  font-weight: 800;
  display: block;
}

.shot-header-main {
  flex: 1;
}

.shot-title-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.shot-title {
  font-size: 14px;
  font-weight: 800;
  color: #111827;
  margin: 0;
}

.shot-dur-badge {
  background: #eff6ff;
  color: #1d4ed8;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 11px;
}

.shot-tags-row {
  display: flex;
  gap: 6px;
  margin-top: 4px;
  flex-wrap: wrap;
}

.pill-tag {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 4px;
  background: #f3f4f6;
  color: #374151;
  font-weight: 500;
}

.pill-tag.type {
  background: #e0e7ff;
  color: #3730a3;
  font-weight: 700;
}

.pill-tag.angle {
  background: #fef3c7;
  color: #92400e;
}

.pill-tag.movement {
  background: #ecfdf5;
  color: #065f46;
}

.shot-card-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.shot-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.row-label {
  font-size: 10px;
  font-weight: 700;
  color: #4b5563;
  text-transform: uppercase;
}

.row-content {
  font-size: 12.5px;
  color: #1f2937;
  line-height: 1.45;
}

.shot-prompt-box {
  border-radius: 4px;
  padding: 8px 10px;
  border: 1px solid #e5e7eb;
  background: #f9fafb;
}

.video-prompt-box {
  border-left: 3px solid #2563eb;
}

.image-prompt-box {
  border-left: 3px solid #059669;
}

.prompt-box-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

.pbox-title {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 9.5px;
  font-weight: 800;
  color: #374151;
  letter-spacing: 0.03em;
}

.pbox-badge {
  font-size: 9px;
  color: #6b7280;
  font-weight: 600;
}

.prompt-box-content {
  font-size: 10.5px;
  color: #0f172a;
  line-height: 1.4;
  word-break: break-word;
}

.pill-tag.anchor-shot-tag {
  background: #fef3c7;
  color: #92400e;
  font-weight: 800;
  border: 1px solid #fde68a;
}

.shot-final-anchor-callout {
  margin-top: 10px;
  background: #fffbeb;
  border: 1px solid #fde68a;
  border-left: 4px solid #d97706;
  border-radius: 6px;
  padding: 10px 14px;
}

.sfa-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 800;
  color: #92400e;
  margin-bottom: 4px;
}

.sfa-badge {
  margin-left: auto;
  font-size: 9px;
  background: #fde68a;
  color: #78350f;
  padding: 1px 6px;
  border-radius: 3px;
  font-weight: 700;
}

.sfa-text {
  font-size: 11.5px;
  color: #78350f;
  line-height: 1.4;
  margin-bottom: 6px;
}

.sfa-code {
  background: #ffffff;
  border: 1px solid #fde047;
  padding: 6px 10px;
  border-radius: 4px;
  font-size: 10px;
  color: #1e293b;
  word-break: break-word;
  line-height: 1.4;
}

/* ANCHOR CARD STYLING */
.anchor-banner {
  border-bottom-color: #d97706 !important;
}

.anchor-num {
  color: #d97706 !important;
  background: #fef3c7 !important;
}

.anchor-card {
  border: 1px solid #fde68a;
  background: #fffbeb;
}

.anchor-header {
  border-bottom: 1px solid #fde68a;
  padding-bottom: 8px;
  margin-bottom: 12px;
}

.anchor-shot-badge {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 800;
  color: #b45309;
}

.anchor-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.anchor-subheading {
  font-weight: 800;
  font-size: 11.5px;
  color: #78350f;
  margin-bottom: 8px;
  text-transform: uppercase;
  letter-spacing: 0.02em;
}

.anchor-list {
  list-style: none;
  font-size: 12.5px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  color: #451a03;
}

.next-ep-box {
  background: #ffffff;
  border: 1px solid #fcd34d;
  padding: 12px;
  border-radius: 6px;
}

.next-ep-meta {
  display: flex;
  gap: 6px;
  margin-bottom: 8px;
  flex-wrap: wrap;
}

.next-ep-desc {
  font-size: 12px;
  color: #78350f;
  line-height: 1.45;
  margin-bottom: 10px;
}

.continuity-prompt-box {
  background: #fefce8;
  border: 1px solid #fde047;
  padding: 8px;
  border-radius: 4px;
}

.cp-title {
  font-size: 9px;
  font-weight: 800;
  color: #b45309;
  margin-bottom: 3px;
}

.cp-code {
  font-size: 10px;
  color: #1e293b;
  line-height: 1.4;
  word-break: break-word;
}

/* AUDIO SPEC STYLING */
.audio-banner {
  border-bottom-color: #7c3aed !important;
}

.audio-num {
  color: #7c3aed !important;
  background: #ede9fe !important;
}

.audio-subblock {
  margin-bottom: 16px;
}

.audio-block-title {
  font-size: 13px;
  font-weight: 800;
  color: #111827;
  margin-bottom: 2px;
}

.audio-block-desc {
  font-size: 11px;
  color: #4b5563;
  margin-bottom: 10px;
}

.tts-character-cards {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.tts-char-card {
  border: 1px solid #e5e7eb;
  background: #f9fafb;
}

.tts-char-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}

.tts-char-name strong {
  font-size: 14px;
  color: #111;
}

.role-tag {
  margin-left: 6px;
  font-size: 10px;
  background: #e0e7ff;
  color: #3730a3;
}

.tts-settings-pill {
  font-size: 10px;
  background: #ede9fe;
  color: #6d28d9;
  padding: 2px 8px;
  border-radius: 4px;
  font-weight: 600;
}

.tts-char-voice-desc {
  font-size: 12px;
  color: #374151;
  margin-bottom: 8px;
}

.tts-script-box {
  background: #ffffff;
  border: 1px solid #e5e7eb;
  padding: 8px 10px;
  border-radius: 4px;
}

.tts-script-label {
  font-size: 9px;
  font-weight: 700;
  color: #6b7280;
  text-transform: uppercase;
  margin-bottom: 4px;
}

.tts-script-content {
  font-size: 11px;
  color: #0f172a;
  line-height: 1.45;
  white-space: pre-line;
}

.sfx-table {
  display: flex;
  flex-direction: column;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  overflow: hidden;
}

.sfx-tr {
  display: grid;
  grid-template-columns: 90px 160px 1fr;
  padding: 8px 12px;
  font-size: 11.5px;
  border-bottom: 1px solid #e5e7eb;
  align-items: center;
}

.sfx-tr:last-child {
  border-bottom: none;
}

.sfx-th {
  background: #f3f4f6;
  font-weight: 800;
  color: #374151;
  text-transform: uppercase;
  font-size: 10px;
}

.td-shot {
  font-weight: 700;
  color: #2563eb;
}

.td-prompt {
  color: #0f172a;
  word-break: break-word;
}

.bgm-cards-grid {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.bgm-card {
  border: 1px solid #e5e7eb;
  background: #fdfdfd;
}

.bgm-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.bgm-phase-badge {
  font-size: 9px;
  font-weight: 800;
  background: #ede9fe;
  color: #6d28d9;
  padding: 2px 7px;
  border-radius: 3px;
}

.bgm-title {
  font-size: 13px;
  color: #111;
}

.bgm-bpm {
  margin-left: auto;
  font-size: 10.5px;
  font-weight: 700;
  color: #6b7280;
}

.bgm-desc {
  font-size: 11.5px;
  color: #4b5563;
  margin-bottom: 6px;
}

.bgm-prompt-code {
  background: #f3f4f6;
  border: 1px solid #e5e7eb;
  padding: 6px 10px;
  border-radius: 4px;
  font-size: 10.5px;
  color: #0f172a;
  line-height: 1.4;
  word-break: break-word;
}

.shot-audio-ready-tag {
  display: inline-block;
  font-size: 10px;
  font-weight: 700;
  color: #15803d;
  background: #dcfce7;
  border: 1px solid #bbf7d0;
  padding: 2px 7px;
  border-radius: 4px;
  margin-top: 5px;
}

/* FOOTER */
.doc-footer {
  margin-top: 32px;
  padding-top: 12px;
  border-top: 1px solid #e5e7eb;
  font-size: 10px;
  color: #6b7280;
  display: flex;
  justify-content: space-between;
  align-items: center;
}
</style>
