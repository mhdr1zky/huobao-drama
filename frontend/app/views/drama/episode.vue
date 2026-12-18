<template>
  <div class="studio" v-if="drama && episode && !videoLanguage && !scriptContent.trim()">
    <form class="language-choice" @submit.prevent="lockLanguage">
      <small>AI Writer · {{ episode.title }}</small>
      <h2>Pilih bahasa hasil video</h2>
      <p>Naskah, dialog, dan narasi akan menggunakan bahasa ini. Setelah dikonfirmasi, bahasa terkunci untuk episode ini.</p>
      <select class="btn" aria-label="Bahasa hasil video" v-model="pendingLanguage" required :disabled="lockingLanguage">
        <option disabled value="">Pilih bahasa…</option>
        <option v-for="(label, code) in videoLanguages" :key="code" :value="code">{{ label }}</option>
      </select>
      <button class="btn btn-primary" :disabled="!pendingLanguage || lockingLanguage">{{ lockingLanguage ? 'Menyimpan…' : 'Kunci bahasa dan lanjutkan' }}</button>
      <button type="button" class="btn" @click="navigateTo('/drama/' + dramaId)">{{ t('episode.topbar.back') }}</button>
    </form>
  </div>
  <div class="studio" :class="{ 'is-portrait': isPortraitDrama }" :style="{ '--drama-aspect': dramaCssAspectRatio }" v-else-if="drama && episode">
    <header class="studio-topbar">
      <div class="studio-topbar-main">
        <button class="back-btn topbar-back" @click="navigateTo(`/drama/${dramaId}`)">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
            <line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>
          </svg>
          {{ t('episode.topbar.back') }}
        </button>
        <div class="studio-identity">
          <h1 class="studio-title">{{ drama.title }}</h1>
          <small v-if="videoLanguage">🔒 {{ videoLanguages[videoLanguage] }}</small>
          <span class="studio-episode-chip">{{ t('episode.topbar.episodeN', { n: episodeNumber }) }}</span>
          <div class="studio-meta-row">
            <span class="studio-meta-pill is-stage">{{ currentSubStageLabel }}</span>
            <span class="studio-meta-pill is-progress">{{ pipelineProgress }}/{{ pipelineTotal }}</span>
            <span class="studio-meta-inline">{{ t('episode.topbar.meta', { roles: chars.length, shots: sbs.length }) }}</span>
          </div>
        </div>
        <div class="mobile-topbar-actions">
          <button
            type="button"
            class="btn btn-icon"
            :class="{ 'is-active': mobileStudioSettingsOpen }"
            :aria-expanded="mobileStudioSettingsOpen"
            :title="t('episode.topbar.mobileControls')"
            @click="mobileStudioSettingsOpen = !mobileStudioSettingsOpen"
          >
            <SlidersHorizontal :size="15" />
          </button>
          <button type="button" class="btn btn-icon task-drawer-trigger" :title="t('episode.topbar.tasks')" @click="openTaskDrawer">
            <ListTodo :size="15" />
            <span v-if="genTaskActiveCount" class="task-drawer-badge">{{ genTaskActiveCount }}</span>
          </button>
        </div>
      </div>

      <div class="studio-topbar-side" :class="{ 'is-open': mobileStudioSettingsOpen }">
        <div class="studio-model-picks">
          <ModelSelect
            v-if="!agentModeEnabled && textModelOptions.length"
            v-model="chatModel"
            :label="t('common.serviceType.text')"
            :options="textModelOptions"
            :default-label="t('episode.model.defaultWith', { model: textModelOptions[0].model })"
            :show-config="textModelMultiCfg"
          />
          <ModelSelect
            v-if="!agentModeEnabled && imageModelOptions.length"
            v-model="imageModel"
            :label="t('common.serviceType.image')"
            :options="imageModelOptions"
            :default-label="t('episode.model.defaultWith', { model: imageModelOptions[0].model })"
            :show-config="imageModelMultiCfg"
          />
          <ModelSelect
            v-if="videoModelOptions.length"
            v-model="videoModel"
            :label="t('common.serviceType.video')"
            :options="videoModelMenuOptions"
            :default-label="t('episode.model.defaultWith', { model: defaultVideoModel })"
            :default-disabled-reason="unsupportedNativeModel(defaultVideoConfig?.provider, defaultVideoModel)"
            :show-config="videoModelMultiCfg"
          />
          <AppMenu v-else :min-width="240">
            <template #trigger>
              <button type="button" class="btn btn-sm">{{ t('common.serviceType.video') }} · {{ t('common.add') }} ▾</button>
            </template>
            <AppMenuItem @click="navigateTo('/settings?addVideo=vastai')">MiniMax H3 · Vast.ai</AppMenuItem>
            <AppMenuItem @click="navigateTo('/settings?addVideo=minimax')">MiniMax H3 API</AppMenuItem>
            <AppMenuItem @click="navigateTo('/settings')">{{ t('common.serviceType.video') }} · {{ t('common.add') }}</AppMenuItem>
          </AppMenu>
          <ModelSelect
            v-if="isComfyPodVideo || !videoModelOptions.length"
            v-model="h3Workflow"
            :label="t('episode.topbar.renderWorkflow')"
            :options="h3WorkflowOptions"
            hide-default
          />
          <select v-if="videoModelOptions.length" class="btn btn-sm" :aria-label="t('audioIntegration.mode')"
            :value="audioMode" :disabled="!episode?.id || audioBusy || audioModeSaving || batchVideoSubmitting" @change="saveAudioMode">
            <option value="native" :disabled="!selectedVideoSupportsNativeAudio">{{ t('audioIntegration.native') }}</option>
            <option value="separate">{{ t('audioIntegration.separate') }}</option>
          </select>
          <ModelSelect
            v-model="episodeResolution"
            :label="t('episode.topbar.resolution')"
            :options="resolutionOptions"
            hide-default
          />
          <ModelSelect
            v-model="dramaAspectRatioSelect"
            :label="t('episode.topbar.aspectRatio')"
            :options="aspectRatioMenuOptions"
            hide-default
          />
        </div>
        <div class="studio-actions">
          <button v-if="agentModeEnabled && epId" class="btn" @click="copyAgentEpisodePrompt('actionAudit')">
            {{ t('settings.agentMode.copyEpisode') }}
          </button>
          <button type="button" class="btn" :title="t('lan.title')" @click="showLanModal = true">
            <Smartphone :size="13" />
            <span>{{ t('lan.button') }}</span>
          </button>
          <LocaleSwitcher />
          <button class="btn btn-icon tour-help-btn" :title="t('tour.helpTitle')" @click="startTour('episode', episodeTourSteps(), t)">
            <CircleHelp :size="14" :stroke-width="1.8" />
          </button>
          <button class="btn" @click="refresh">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
            {{ t('common.refresh') }}
          </button>
          <button class="btn task-drawer-trigger" @click="openTaskDrawer">
            <ListTodo :size="12" />
            {{ t('episode.topbar.tasks') }}
            <span v-if="genTaskActiveCount" class="task-drawer-badge">{{ genTaskActiveCount }}</span>
          </button>
        </div>
      </div>
    </header>

    <div class="studio-body">
    <!-- ========== LEFT SIDEBAR ========== -->
    <aside class="sidebar" :class="{ collapsed: sidebarCollapsed, 'pipeline-open': mobilePipelineOpen }">
      <button
        ref="mobilePipelineToggle"
        type="button"
        class="pipeline-toggle btn"
        aria-controls="episode-pipeline"
        :aria-expanded="mobilePipelineOpen"
        @click="mobilePipelineOpen = !mobilePipelineOpen"
      >
        <Layers :size="15" aria-hidden="true" />
        <span>{{ currentSubStageLabel }}</span>
        <ChevronDown :size="16" aria-hidden="true" class="pipeline-chevron" />
      </button>
      <nav id="episode-pipeline" class="pipeline">
        <div
          v-for="section in sidebarSections"
          :key="section.id"
          :class="['pipe-section', 'is-' + sectionState(section.id)]"
        >
          <div class="pipe-section-label">
            <span v-if="sectionState(section.id) !== 'none'" class="pipe-section-state">
              <svg v-if="sectionState(section.id) === 'done'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="20 6 9 17 4 12"/></svg>
              <span v-else-if="sectionState(section.id) === 'active'" class="pipe-section-pulse" />
              <span v-else class="pipe-section-dot" />
            </span>
            <span>{{ section.label }}</span>
            <span v-if="sectionState(section.id) === 'active'" class="pipe-section-tag">{{ t('episode.sidebar.inProgress') }}</span>
          </div>
          <button
            v-for="item in section.items"
            :key="item.key"
            :class="['pipe-item pipe-item-sub', {
              active: activeSubStepKey === item.key,
              done: sectionState(section.id) === 'done',
              doing: sectionState(section.id) === 'active',
            }]"
            :title="sidebarCollapsed ? item.label : undefined"
            :aria-label="item.label"
            :aria-current="activeSubStepKey === item.key ? 'step' : undefined"
            @click="selectPipelineStep(item.key)"
          >
            <span class="pipe-icon" :class="sectionState(section.id) === 'done' ? 'icon-done' : activeSubStepKey === item.key ? 'icon-active' : ''">
              <!-- 收起态：始终显示步骤图标，进行中用右上角小脉冲点表达 -->
              <template v-if="sidebarCollapsed">
                <component :is="item.icon" :size="12" />
                <span v-if="sectionState(section.id) === 'active'" class="pipe-mini-pulse" />
              </template>
              <svg v-else-if="sectionState(section.id) === 'done'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="20 6 9 17 4 12"/></svg>
              <span v-else-if="sectionState(section.id) === 'active'" class="pipe-item-pulse" />
              <component v-else :is="item.icon" :size="11" />
            </span>
            <span class="pipe-copy">
              <span class="pipe-label">{{ item.label }}</span>
              <span v-if="item.desc" class="pipe-sub">{{ item.desc }}</span>
            </span>
          </button>
        </div>
      </nav>

      <!-- Bottom: 收起/展开 + Stage marquee + Refresh -->
      <div class="sidebar-bottom">
        <button
          type="button"
          class="sidebar-toggle"
          :title="t(sidebarCollapsed ? 'episode.sidebar.expand' : 'episode.sidebar.collapse')"
          @click="toggleSidebar"
        >
          <svg class="sidebar-toggle-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          <span v-if="!sidebarCollapsed">{{ t('episode.sidebar.collapse') }}</span>
        </button>
        <!-- 步骤跑马灯：四段主流程进度，当前段流动光效，点击段可跳转 -->
        <div class="sidebar-progress">
          <div class="sidebar-progress-head">
            <span class="sidebar-progress-title">{{ currentStageLabel }}</span>
            <span class="sidebar-progress-count">{{ currentMainIdx + 1 }}/{{ mainProgressSteps.length }}</span>
          </div>
          <div class="sidebar-progress-track">
            <button
              v-for="(s, i) in mainProgressSteps"
              :key="s.id"
              type="button"
              :class="['sidebar-progress-seg', { done: i < currentMainIdx || mainStageDone(s.id), current: i === currentMainIdx }]"
              :title="s.label"
              @click="goMainStage(s.id)"
            ><span class="sidebar-progress-seg-fill" /></button>
          </div>
          <div class="sidebar-progress-labels">
            <span
              v-for="(s, i) in mainProgressSteps"
              :key="s.id"
              :class="{ on: i === currentMainIdx, done: i < currentMainIdx || mainStageDone(s.id) }"
            >{{ s.label }}</span>
          </div>
        </div>
        <button class="refresh-btn" @click="refresh">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
          {{ t('episode.sidebar.refreshData') }}
        </button>
      </div>
    </aside>

    <!-- ========== MAIN CONTENT ========== -->
    <main class="main">
      <nav v-if="mobileSubSteps.length" class="mobile-substep-strip" :aria-label="currentMainStageLabel">
        <button
          v-for="sub in mobileSubSteps"
          :key="sub.key"
          type="button"
          :class="['mobile-substep-pill', { active: activeSubStepKey === sub.key }]"
          @click="goSubStep(sub.key)"
        >
          <span>{{ sub.label }}</span>
          <span v-if="sub.badge" class="mobile-substep-badge mono">{{ sub.badge }}</span>
        </button>
      </nav>
      <!-- ===== SCRIPT PANEL ===== -->
      <div v-if="panel === 'script'" class="content-panel">
        <ProjectProductionDirection v-if="drama" :drama="drama" @saved="drama = { ...drama, ...$event }" />
        <!-- Step 0: Raw Content -->
        <div v-if="scriptStep === 0" class="step-editor">
          <div class="step-toolbar">
            <div class="toolbar-left">
              <div class="step-indicator">
                <span class="step-num">01</span>
                <span class="step-name">{{ t('episode.script.raw') }}</span>
              </div>
            </div>
            <div class="toolbar-right">
              <span v-if="rawLen" class="char-count">{{ t('episode.script.charCount', { n: rawLen }) }}</span>
              <button class="btn btn-sm" @click="saveRaw(); toast.success(t('episode.script.saved'))">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
                {{ t('common.save') }}
              </button>
            </div>
          </div>
          <textarea
            class="fill-textarea"
            v-model="localRaw"
            :placeholder="t('episode.script.rawPlaceholder')"
          />
        </div>

        <!-- Step 1: Rewrite -->
        <div v-else-if="scriptStep === 1" class="step-editor">
          <div class="step-toolbar">
            <div class="toolbar-left">
              <div class="step-indicator">
                <span class="step-num">02</span>
                <span class="step-name">{{ t('episode.script.rewrite') }}</span>
              </div>
            </div>
            <div class="toolbar-right">
              <button v-if="scriptLen" class="btn btn-sm btn-primary" :disabled="rn || preparingAudio" @click="openAudio()">
                <Volume2 :size="12" /> {{ audioStageName }} →
              </button>
              <span v-if="scriptLen" class="char-count">{{ t('episode.script.charCount', { n: scriptLen }) }}</span>
              <button class="btn btn-sm" @click="openPromptModal('rewrite')" title="Salin prompt untuk AI Chat gratisan">
                <Sparkles :size="11" />
                Prompt AI Chat
              </button>
              <button class="btn btn-sm" @click="openImportModal('script')" title="Impor naskah dari AI Chat">
                <Download :size="11" />
                Impor Naskah
              </button>
              <button v-if="rawContent" class="btn btn-sm" :disabled="rn || preparingAudio" @click="skipRewrite">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/><path d="M13 18l6-6-6-6"/></svg>
                {{ t('episode.script.skipRewrite') }}
              </button>
              <button v-if="scriptContent" class="btn btn-sm" :disabled="rn || savingRewriteInput" @click="doRewrite">
                <Loader2 v-if="rn && rt === 'script_rewriter'" :size="11" class="animate-spin" />
                <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>
                {{ t('episode.script.rewriteAgain') }}
              </button>
            </div>
          </div>

          <div v-if="locale === 'id'" class="px-4 py-2 text-xs dim">
            <strong>{{ audioMode === 'native' ? 'Video dengan audio bawaan' : 'Audio Induk / ElevenLabs' }}</strong>
            · {{ audioMode === 'native' ? 'Penulis mengatur giliran bicara, jeda dan reaksi.' : 'Penulis memisahkan ucapan dari arahan akting. Durasi mengikuti rekaman.' }}
            <p v-if="sbs.length">Tulis ulang hanya memperbarui naskah. Periksa kembali dialog dan durasi pada papan cerita yang sudah ada.</p>
          </div>
          <div v-if="!scriptContent && !rn" class="step-empty">
            <div class="empty-visual">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/>
              </svg>
            </div>
            <div class="empty-title">{{ t('episode.script.emptyTitle') }}</div>
            <div class="empty-desc">{{ t('episode.script.emptyDesc') }}</div>
            <div class="step-empty-actions">
              <button class="btn btn-primary" :disabled="rn || savingRewriteInput" @click="doRewrite">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
                {{ t('episode.script.startRewrite') }}
              </button>
              <button class="btn" @click="openPromptModal('rewrite')">
                <Sparkles :size="13" />
                Prompt AI Chat
              </button>
              <button class="btn" @click="openImportModal('script')">
                <Download :size="13" />
                Impor Naskah
              </button>
              <button class="btn" @click="skipRewrite">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/><path d="M13 18l6-6-6-6"/></svg>
                {{ t('episode.script.skipRewrite') }}
              </button>
            </div>
          </div>
          <div v-else-if="rn && rt === 'script_rewriter'" class="step-loading">
            <Loader2 :size="24" class="animate-spin" style="color:var(--accent)" />
            <div class="loading-text">{{ t('episode.script.rewriting') }}</div>
          </div>
          <textarea v-else class="fill-textarea" v-model="localScript" :readonly="preparingAudio" :placeholder="t('episode.script.scriptPlaceholder')" />
        </div>
      </div>

      <!-- ===== PRODUCTION PANEL ===== -->
      <div v-else-if="panel === 'production'" class="content-panel">
        <!-- Guard: current production step prerequisites -->
        <div v-if="productionBlockMessage" class="step-empty" style="flex:1">
          <div class="empty-visual">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
          </div>
          <div class="empty-title">{{ t('episode.prod.notReady') }}</div>
          <div class="empty-desc">{{ productionBlockMessage }}</div>
          <button class="btn btn-primary" @click="goProductionBlockTarget">{{ productionBlockActionLabel }}</button>
        </div>

        <template v-else>
          <!-- 制作子步骤导航（资产/分镜拆分/视频生成）由左侧栏承担，顶部不再重复展示 -->
          <!-- Sub: Assets -->
          <div v-if="prodTab === 'assets'" class="prod-content">
            <div class="prod-section-bar">
              <span class="dim" style="font-size:12px">{{ t('episode.prod.assets') }}</span>
              <span class="tag mono">{{ t('episode.prod.readyCount', { ready: assetReadyCount, total: assetTotalCount }) }}</span>
              <div class="ml-auto flex gap-1 asset-bar-actions">
                <button class="btn btn-sm btn-primary" @click="prodTab = 'keyframes'">{{ t('keyframes.toKeyframes') }}</button>
                <button class="btn btn-sm" @click="openPromptModal(activeExtractTab || 'all')" title="Salin prompt untuk AI Chat gratisan">
                  <Sparkles :size="11" />
                  Prompt AI Chat
                </button>
                <button class="btn btn-sm" @click="openPromptModal('images')">
                  <Copy :size="12" /> Prompt Gambar AI Chat
                </button>
                <button class="btn btn-sm" @click="openImportModal(activeExtractTab || 'all')" title="Impor JSON dari AI Chat gratisan">
                  <Download :size="11" />
                  Impor JSON
                </button>
                <span class="asset-bar-divider" />
                <button
                  v-for="et in EXTRACT_TARGETS"
                  :key="et.key"
                  class="btn btn-sm asset-btn-extract"
                  :disabled="isExtracting(et.key)"
                  @click="doExtract(et.key)"
                >
                  <Loader2 v-if="isExtracting(et.key)" :size="11" class="animate-spin" />
                  <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                  {{ (et.key === 'characters' ? chars.length : et.key === 'scenes' ? scenes.length : propItems.length) ? t('episode.prod.reextract', { type: et.label }) : t('episode.prod.extract', { type: et.label }) }}
                </button>
                <span class="asset-bar-divider" />
                <button class="btn btn-sm asset-btn-batch" @click="batchCharImages">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                  {{ t('episode.prod.batchChar') }}
                </button>
                <button class="btn btn-sm asset-btn-batch" @click="batchSceneImages">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                  {{ t('episode.prod.batchScene') }}
                </button>
                <button class="btn btn-sm asset-btn-batch" @click="batchPropImages">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                  {{ t('episode.prod.batchProp') }}
                </button>
              </div>
            </div>
            <div v-if="agentModeEnabled && epId" class="asset-mcp-bar">
              <button class="btn btn-primary btn-sm" :disabled="!missingAssetCount || refreshingAssets" @click="copyAssetImageTask()">
                {{ t('settings.agentMode.copyAllImages', { count: missingAssetCount }) }}
              </button>
              <span class="dim">{{ t('settings.agentMode.imageHint') }}</span>
              <button class="btn btn-sm" :disabled="refreshingAssets" @click="refreshAgentAssets">
                {{ t('settings.agentMode.refreshAssets') }}
              </button>
            </div>
            <div v-if="extractingTargets.length && !chars.length && !scenes.length && !propItems.length" class="step-loading">
              <Loader2 :size="24" class="animate-spin" style="color:var(--accent)" />
              <div class="loading-text">{{ t('episode.prod.extractingTypes', { types: extractingLabels }) }}</div>
            </div>
            <div v-else-if="!chars.length && !scenes.length && !propItems.length" class="step-empty asset-empty-state">
              <div class="empty-visual">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              </div>
              <div class="empty-title">{{ t('episode.prod.emptyTitle') }}</div>
              <div class="empty-desc">{{ t('episode.prod.emptyDesc') }}</div>
              <div class="flex gap-2">
                <button class="btn btn-primary" :disabled="!!extractingTargets.length" @click="doExtractAll">
                  <Loader2 v-if="extractingTargets.length" :size="13" class="animate-spin" />
                  <svg v-else width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
                  {{ extractingTargets.length ? t('episode.prod.extractingTypesDots', { types: extractingLabels }) : t('episode.prod.startExtract') }}
                </button>
                <button class="btn" @click="openPromptModal('all')">
                  <Sparkles :size="13" />
                  Prompt AI Chat
                </button>
                <button class="btn" @click="openImportModal('all')">
                  <Download :size="13" />
                  Impor JSON
                </button>
              </div>
            </div>
            <template v-else>
            <div class="asset-section-title">
              {{ t('common.role') }}
              <button class="asset-add-btn" @click="openAssetCreate('character')"><Plus :size="11" /> {{ t('common.add') }}</button>
            </div>
            <template v-if="visualChars.length">
            <div class="character-asset-grid">
              <article
                v-for="c in visualChars"
                :key="c.id"
                class="card character-asset-card"
                @click="openAssetDetail('character', c)"
              >
                <button class="asset-del-btn" :title="t('episode.asset.delChar')" @click.stop="askDeleteAsset('character', c)"><X :size="11" /></button>
                <div class="character-asset-main">
                  <div class="character-asset-overview"><div class="character-portrait">
                      <img
                        v-if="c.image_url || c.imageUrl"
                        :src="thumbOf(assetImageSrc(c))"
                        class="previewable-image"
                        loading="lazy"
                        @error="thumbFallback($event, assetImageSrc(c))"
                        @click.stop="openImageViewer(assetImageSrc(c), t('episode.asset.charImageTitle', { name: c.name }))"
                      />
                      <div v-else class="character-portrait-empty">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                      </div>
                      <span class="asset-cover-badge" :class="(c.image_url || c.imageUrl) ? 'is-ready' : (isPendingCharImage(c.id) ? 'is-pending' : '')">
                        {{ (c.image_url || c.imageUrl) ? t('episode.asset.portraitReady') : (isPendingCharImage(c.id) ? t('episode.asset.portraitPending') : t('episode.asset.portraitTodo')) }}
                      </span>
                    </div>

                    <div class="character-asset-head">
                      <div class="character-title-block">
                        <div class="character-name-row">
                          <strong class="character-name">{{ c.name }}</strong>
                          <span class="tag">{{ c.role || t('common.role') }}</span>
                        </div>
                        <div class="character-visual-summary" :title="characterVisualSummary(c)">
                          <span>{{ t('episode.asset.appearance') }}{{ characterAppearanceValue(c) }}</span>
                          <span>{{ t('episode.asset.styling') }}{{ characterStylingValue(c) }}</span>
                        </div>
                      </div>
                    </div>
                    <div class="character-asset-actions">
                      <button type="button" class="btn btn-sm" @click.stop="openAssetDetail('character', c)">
                        {{ t('episode.asset.characterDetails') }}
                      </button>
                      <button class="btn btn-sm" :disabled="isPendingCharImage(c.id)" @click.stop="genCharImg(c.id)">
                        <Loader2 v-if="isPendingCharImage(c.id)" :size="11" class="animate-spin" />
                        {{ (c.image_url || c.imageUrl) ? t('episode.asset.regen') : (isPendingCharImage(c.id) ? t('episode.asset.generating') : t('episode.asset.generate')) }}
                      </button>
                      <button class="btn btn-sm" :title="t('episode.asset.uploadCharImage')" :disabled="isUploadingAsset('character', c.id)" @click.stop="uploadAssetImage('character', c)">
                        <Loader2 v-if="isUploadingAsset('character', c.id)" :size="11" class="animate-spin" />
                        <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                        {{ t('episode.asset.upload') }}
                      </button>
                    </div>
                  </div>
                  <div class="asset-final-prompt" :title="c.final_prompt || c.finalPrompt || ''">
                    <span class="afp-label">{{ t('episode.asset.finalPromptTurnaround') }}</span>
                    <span :class="['afp-text', !(c.final_prompt || c.finalPrompt) && 'dim']">{{ c.final_prompt || c.finalPrompt || t('episode.asset.finalPromptAutoTurnaround') }}</span>
                  </div>
                  <div class="character-face-controls" @click.stop>
                    <button v-if="characterFaceReference(c)" type="button" class="character-face-preview"
                      aria-label="Lihat potret wajah utama" @click="openImageViewer(videoSourceUrl(characterFaceReference(c)), c.name)">
                      <img :src="videoSourceUrl(characterFaceReference(c))" alt="" loading="lazy" />
                    </button>
                    <button type="button" class="btn btn-sm" :disabled="isUploadingAsset('face', c.id)" @click="uploadAssetImage('face', c)">
                      {{ characterFaceReference(c) ? 'Ganti potret wajah' : 'Unggah potret wajah' }}
                    </button>
                    <button v-if="characterFaceReference(c)" type="button" class="btn btn-sm"
                      :aria-label="`Lepaskan potret wajah ${c.name}`" :disabled="isUploadingAsset('face', c.id)"
                      @click="removeCharacterFace(c)">
                      <X :size="12" />
                    </button>
                  </div>
                  <CharacterVoice :character="c" @updated="updateCharacterVoice" />
                </div>
              </article>
            </div>
            </template>

            <div class="asset-section-title">
              {{ t('common.scene') }}
              <button class="asset-add-btn" @click="openAssetCreate('scene')"><Plus :size="11" /> {{ t('common.add') }}</button>
            </div>
            <template v-if="scenes.length">
            <div class="asset-grid">
              <div
                v-for="s in scenes"
                :key="s.id"
                class="card asset-card asset-click-card"
                tabindex="0"
                role="button"
                @click="openAssetDetail('scene', s)"
                @keydown.enter.prevent="openAssetDetail('scene', s)"
                @keydown.space.prevent="openAssetDetail('scene', s)"
              >
                <button class="asset-del-btn" :title="t('episode.asset.delScene')" @click.stop="askDeleteAsset('scene', s)"><X :size="11" /></button>
                <div class="asset-cover wide">
                  <img
                    v-if="s.image_url || s.imageUrl"
                    :src="thumbOf(assetImageSrc(s))"
                    class="previewable-image"
                    loading="lazy"
                    @error="thumbFallback($event, assetImageSrc(s))"
                    @click.stop="openImageViewer(assetImageSrc(s), t('episode.asset.sceneImageTitle', { name: s.location }))"
                  />
                  <div v-else class="asset-cover-empty">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                  </div>
                  <span class="asset-cover-badge" :class="(s.image_url || s.imageUrl) ? 'is-ready' : (isPendingSceneImage(s.id) ? 'is-pending' : '')">{{ (s.image_url || s.imageUrl) ? t('episode.asset.ready') : (isPendingSceneImage(s.id) ? t('episode.asset.generating') : t('episode.asset.todo')) }}</span>
                </div>
                <div class="asset-body">
                  <div class="asset-name" :title="s.location">{{ s.location }}</div>
                  <div class="asset-meta asset-desc dim" :title="sceneDescriptionValue(s)">{{ sceneDescriptionValue(s) }}</div>
                  <div v-if="sceneLightingValue(s)" class="asset-meta asset-light dim" :title="sceneLightingValue(s)">{{ t('episode.asset.lighting') }}{{ sceneLightingValue(s) }}</div>
                  <div class="asset-meta asset-final" :class="{ dim: !(s.final_prompt || s.finalPrompt) }" :title="s.final_prompt || s.finalPrompt || ''">
                    <span class="afp-label">{{ t('episode.asset.finalPromptFixed') }}</span>
                    {{ s.final_prompt || s.finalPrompt || t('episode.asset.finalPromptAutoFixed') }}
                  </div>
                </div>
                <div class="asset-foot">
                  <span :class="['dot', (s.image_url || s.imageUrl) && 'ok', isPendingSceneImage(s.id) && 'pending']" />
                  <button class="btn btn-sm ml-auto" :title="t('episode.asset.uploadSceneImage')" :disabled="isUploadingAsset('scene', s.id)" @click.stop="uploadAssetImage('scene', s)">
                    <Loader2 v-if="isUploadingAsset('scene', s.id)" :size="11" class="animate-spin" />
                    <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                    {{ t('episode.asset.upload') }}
                  </button>
                  <button class="btn btn-sm" :disabled="isPendingSceneImage(s.id)" @click.stop="genSceneImg(s.id)">
                    <Loader2 v-if="isPendingSceneImage(s.id)" :size="11" class="animate-spin" />
                    {{ (s.image_url || s.imageUrl) ? t('episode.asset.regen') : (isPendingSceneImage(s.id) ? t('episode.asset.generating') : t('episode.asset.generate')) }}
                  </button>
                </div>
              </div>
            </div>
            </template>

            <div class="asset-section-title">
              {{ t('common.prop') }}
              <button class="asset-add-btn" @click="openAssetCreate('prop')"><Plus :size="11" /> {{ t('common.add') }}</button>
            </div>
            <div v-if="propItems.length" class="asset-grid">
              <div
                v-for="p in propItems"
                :key="p.id"
                class="card asset-card asset-click-card prop-card"
                tabindex="0"
                role="button"
                @click="openAssetDetail('prop', p)"
                @keydown.enter.prevent="openAssetDetail('prop', p)"
                @keydown.space.prevent="openAssetDetail('prop', p)"
              >
                <button class="asset-del-btn" :title="t('episode.asset.delProp')" @click.stop="askDeleteAsset('prop', p)"><X :size="11" /></button>
                <div class="asset-cover wide">
                  <img
                    v-if="p.image_url || p.imageUrl"
                    :src="thumbOf(assetImageSrc(p))"
                    class="previewable-image"
                    loading="lazy"
                    @error="thumbFallback($event, assetImageSrc(p))"
                    @click.stop="openImageViewer(assetImageSrc(p), t('episode.asset.propImageTitle', { name: p.name }))"
                  />
                  <div v-else class="asset-cover-empty">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
                  </div>
                  <span class="asset-cover-badge" :class="(p.image_url || p.imageUrl) ? 'is-ready' : (isPendingPropImage(p.id) ? 'is-pending' : '')">{{ (p.image_url || p.imageUrl) ? t('episode.asset.ready') : (isPendingPropImage(p.id) ? t('episode.asset.generating') : t('episode.asset.todo')) }}</span>
                </div>
                <div class="asset-body">
                  <div class="prop-name-row">
                    <span class="asset-name" :title="p.name">{{ p.name }}</span>
                    <span class="tag">{{ p.type || t('common.prop') }}</span>
                  </div>
                  <div class="asset-meta asset-desc dim" :title="p.description || ''">{{ p.description || t('episode.asset.noDescription') }}</div>
                  <div class="asset-meta asset-final" :class="{ dim: !(p.final_prompt || p.finalPrompt) }" :title="p.final_prompt || p.finalPrompt || ''">
                    <span class="afp-label">{{ t('episode.asset.finalPromptWhiteBg') }}</span>
                    {{ p.final_prompt || p.finalPrompt || t('episode.asset.finalPromptAutoWhiteBg') }}
                  </div>
                </div>
                <div class="asset-foot">
                  <span :class="['dot', (p.image_url || p.imageUrl) && 'ok', isPendingPropImage(p.id) && 'pending']" />
                  <button class="btn btn-sm ml-auto" :title="t('episode.asset.uploadPropImage')" :disabled="isUploadingAsset('prop', p.id)" @click.stop="uploadAssetImage('prop', p)">
                    <Loader2 v-if="isUploadingAsset('prop', p.id)" :size="11" class="animate-spin" />
                    <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                    {{ t('episode.asset.upload') }}
                  </button>
                  <button class="btn btn-sm" :disabled="isPendingPropImage(p.id)" @click.stop="genPropImg(p.id)">
                    <Loader2 v-if="isPendingPropImage(p.id)" :size="11" class="animate-spin" />
                    {{ (p.image_url || p.imageUrl) ? t('episode.asset.regen') : (isPendingPropImage(p.id) ? t('episode.asset.generating') : t('episode.asset.generate')) }}
                  </button>
                </div>
              </div>
            </div>
            <div v-else class="asset-props-empty">{{ t('episode.asset.propsEmpty') }}</div>
            </template>
          </div>

          <div v-if="isKeyframeStage || prodTab === 'videos'" class="prod-content">
            <div v-if="!sbs.length" class="step-empty video-task-empty-state">
              <div class="empty-visual">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><rect x="2" y="2" width="20" height="20" rx="2.5"/><line x1="7" y1="8" x2="7" y2="16"/><line x1="10" y1="8" x2="10" y2="16"/><line x1="13" y1="8" x2="13" y2="16"/></svg>
              </div>
              <div class="empty-title">{{ t('videoWorkspace.noScenes') }}</div>
              <div class="empty-desc">{{ t('videoWorkspace.noScenesHelp') }}</div>
              <div style="display: flex; gap: 8px; justify-content: center; margin-top: 10px; flex-wrap: wrap;">
                <button class="btn btn-primary" :disabled="rn" @click="doBreakdown">
                  <Loader2 v-if="rt === 'storyboard_breaker'" :size="13" class="animate-spin" />
                  <svg v-else width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
                  {{ t('videoWorkspace.createScenes') }}
                </button>
                <button class="btn btn-ghost" @click="openPromptModal('storyboards')">
                  <Sparkles :size="13" />
                  Prompt AI Chat
                </button>
                <button class="btn btn-ghost" @click="openStoryboardImportModal">
                  <Film :size="13" />
                  {{ t('videoWorkspace.importScenes') }}
                </button>
                <button v-if="!isKeyframeStage" class="btn btn-ghost" @click="showExtVideoModal = true">
                  <UploadCloud :size="13" />
                  Impor Video Luar (Google Flow / Muse)
                </button>
              </div>
            </div>
            <template v-else>
              <div class="video-production-bar">
                <template v-if="isKeyframeStage">
                  <strong>{{ t('keyframes.title') }}</strong>
                  <span class="dim" role="status">{{ t('keyframes.progress', { done: approvedKeyframeCount, total: sbs.length }) }}</span>
                  <button
                    v-if="approvableKeyframes.length"
                    type="button"
                    class="btn btn-sm btn-primary"
                    :disabled="keyframeBusy"
                    @click="saveBulkKeyframeReview(true)"
                  >
                    {{ t('keyframes.approveAll', { n: approvableKeyframes.length }) }}
                  </button>
                  <button
                    v-if="approvedKeyframes.length"
                    type="button"
                    class="btn btn-sm"
                    :disabled="keyframeBusy"
                    @click="saveBulkKeyframeReview(false)"
                  >
                    {{ t('keyframes.unapproveAll', { n: approvedKeyframes.length }) }}
                  </button>
                  <button type="button" class="btn btn-sm btn-ghost" :disabled="!sbs.length" @click="showKeyframePdfModal = true" title="Ekspor PDF lengkap dengan referensi visual &amp; prompt keyframe untuk AI Chat lain">
                    <Printer :size="13" aria-hidden="true" /> Ekspor PDF Keyframe
                  </button>
                  <button type="button" class="btn btn-sm" :disabled="!sbs.length" @click="showKeyframeImportModal = true" title="Impor / upload manual gambar keyframe hasil AI Chat lain">
                    <UploadCloud :size="13" aria-hidden="true" /> Impor Keyframe
                  </button>
                </template>
                <button v-else type="button" class="btn btn-sm" @click="prodTab = 'keyframes'">
                  <ImageIcon :size="13" aria-hidden="true" /> {{ t('keyframes.title') }}
                </button>
                <button type="button" class="btn btn-sm video-audio-link" @click="prodTab = 'audio'">
                  <Volume2 :size="13" aria-hidden="true" />
                  {{ t('videoWorkspace.audio') }}
                </button>
                <p v-if="!isKeyframeStage && nativeRenderUnavailable" class="dim">{{ t('audioIntegration.nativeModelHelp') }}</p>
              </div>
              <p v-if="isKeyframeStage" class="keyframe-stage-help dim">{{ t('keyframes.workflowHelp') }}</p>
              <details v-else class="video-episode-tools">
                <summary>{{ t('videoWorkspace.episodeTools') }}</summary>
                <div class="video-episode-tools-body">
                  <div class="video-episode-actions">
                    <button class="btn btn-sm btn-ghost" :disabled="!sbs.length" @click="showAnchorModal = true" title="Lihat frame penutup untuk referensi shot pembuka episode berikutnya">
                      <Anchor :size="12" />
                      Frame Penutup Episode
                    </button>
                    <button class="btn btn-sm btn-ghost" @click="openPromptModal('storyboards')">
                      <Sparkles :size="12" />
                      Prompt AI Chat
                    </button>
                    <button class="btn btn-sm btn-ghost" @click="openStoryboardImportModal">
                      <Film :size="12" />
                      Impor papan cerita
                    </button>
                    <button class="btn btn-sm btn-ghost" :disabled="!sbs.length" @click="showPdfExportModal = true" title="Ekspor Storyboard ke PDF untuk AI Video / Google Flow">
                      <Printer :size="12" />
                      Ekspor PDF
                    </button>
                    <button class="btn btn-sm" :disabled="!sbs.length" @click="showExtVideoModal = true" title="Akomodasi & Impor Video Hasil Luar (Google Flow, Muse, Runway, dll.)">
                      <UploadCloud :size="12" />
                      Impor Video Luar
                    </button>
                    <button class="btn btn-sm" :disabled="videoPromptBatchSubmitting || videoPromptBatch.running || !sbs.length" @click="openVideoPromptSelection">
                      <Loader2 v-if="videoPromptBatchSubmitting || videoPromptBatch.running" :size="11" class="animate-spin" />
                      <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
                      {{ videoPromptBatch.running ? t('episode.sb.promptProgress', { done: videoPromptBatch.completed, total: videoPromptBatch.total }) : t('episode.sb.batchPrompts') }}
                    </button>
                    <button v-if="recoverableVideoCount" class="btn btn-sm video-retry-failed" @click="retryFailedVideos">
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
                      {{ t('episode.recovery.restoreFailed', { n: recoverableVideoCount }) }}
                    </button>
                    <button class="btn btn-sm" :disabled="!sbs.length || batchVideoSubmitting || vastConfirmLoading || vastConfirmOpen" @click="batchVideos">
                      <Loader2 v-if="batchVideoSubmitting" :size="11" class="animate-spin" />
                      <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
                      {{ t('episode.vid.batchVideos') }}
                    </button>
                    <button class="btn btn-sm" :disabled="rn" @click="doBreakdown">
                      <Loader2 v-if="rt === 'storyboard_breaker'" :size="11" class="animate-spin" />
                      {{ t('videoWorkspace.recreateScenes') }}
                    </button>
                  </div>
                  <VastPodPanel
                    v-if="vastAutoConfigId"
                    :key="vastAutoConfigId"
                    :config-id="vastAutoConfigId"
                    :workflow-preset="h3Workflow === PI_H3_PRESET ? PI_H3_PRESET : undefined"
                    @pod-ready="onVastPodReady"
                  />
                  <EpisodeReviewPanel v-if="epId && sbs.length" :key="epId" :episode-id="epId"
                    :note-revision="reviewNoteRevision" :model="chatModelOverride()" :config-id="chatConfigId()"
                    @shot-analysis-saved="shotReviewRevision++" />
                </div>
              </details>
              <div class="video-task-workbench">
                <section class="video-task-list" :aria-label="t('videoWorkspace.sceneList')">
                  <div class="video-task-head">
                    <strong class="video-task-title">{{ t('videoWorkspace.sceneList') }}</strong>
                    <label v-if="!isKeyframeStage" class="sr-only" for="video-scene-filter">{{ t('videoWorkspace.filter') }}</label>
                    <select v-if="!isKeyframeStage" id="video-scene-filter" v-model="videoListFilter" class="input">
                      <option value="">{{ t('videoWorkspace.allScenes', { n: allVideoTaskRows.length }) }}</option>
                      <option value="pending">{{ t('episode.vid.metricPending', { n: pendingVideoIds.length }) }}</option>
                      <option value="done">{{ t('episode.vid.metricDone', { n: videoTaskDoneCount }) }}</option>
                      <option value="failed">{{ t('episode.vid.metricFailed', { n: videoTaskFailedCount }) }}</option>
                    </select>
                  </div>
                  <div class="video-task-table">
                    <p v-if="!isKeyframeStage && !videoTaskRows.length" class="video-empty-filter">{{ t('videoWorkspace.emptyFilter') }}</p>
                    <button v-for="task in isKeyframeStage ? allVideoTaskRows : videoTaskRows" :key="task.id" type="button"
                      :class="['video-task-row', !isKeyframeStage && 'is-' + task.state, { active: selectedSb?.id === task.id }]"
                      :aria-current="selectedSb?.id === task.id ? 'true' : undefined"
                      :title="task.title" @click="onVideoTaskRowClick(task.storyboard)">
                      <span class="video-task-preview">
                        <template v-if="isKeyframeStage">
                          <img v-if="task.storyboard.keyframe_review?.openingFrame" class="keyframe-row-image"
                            :src="videoSourceUrl(task.storyboard.keyframe_review.openingFrame)" alt="" loading="lazy" />
                          <span v-else class="video-task-empty"><ImageIcon :size="18" aria-hidden="true" /></span>
                        </template>
                        <video
                          v-else-if="hasVid(task.storyboard)"
                          :src="'/' + getVideoUrl(task.storyboard)"
                          :poster="posterOf('/' + getVideoUrl(task.storyboard)) || undefined"
                          preload="none"
                          playsinline
                          muted
                          tabindex="-1"
                        />
                        <span v-else class="video-task-empty">
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
                        </span>
                        <span class="video-task-index">#{{ String(task.number).padStart(2, '0') }}</span>
                      </span>
                      <span class="video-task-main">
                        <span class="video-task-line">
                          <strong class="video-task-name">{{ task.title }}</strong>
                        </span>
                        <span class="video-task-meta-line">
                          <span v-if="isKeyframeStage" class="video-task-state">{{ keyframeStatusLabel(task.storyboard) }}</span>
                          <span v-else :class="['video-task-state', 'is-' + task.state]">
                            <i :class="['dot', task.state === 'done' && 'ok', task.state === 'pending' && 'pending']" />{{ videoTaskStatusLabel(task.storyboard) }}
                          </span>
                          <span class="video-task-sep">·</span>
                          <span>{{ task.duration }}s</span>
                        </span>
                      </span>
                    </button>
                  </div>
                </section>

                <section v-if="selectedSb" class="video-task-side">
                  <ShotKeyframeContext v-if="isKeyframeStage" :key="selectedSb.id" :shot-id="selectedSb.id"
                    :title="`#${selectedVideoTaskNumber} · ${selectedVideoRow?.title || ''}`"
                    :location="keyframeLocation" :camera="[selectedSb.shot_type || selectedSb.shotType, selectedSb.angle].filter(Boolean).join(' · ')"
                    :description="selectedSb.description || ''" :dialogue="selectedSb.dialogue || ''"
                    :audio-url="videoSourceUrl(selectedSb.audio_url || selectedSb.audioUrl)"
                    :review="selectedSb.keyframe_review" :assets="keyframeAssets" :saving="keyframeBusy"
                    @bind="saveKeyframeAsset(selectedSb, $event)" />
                  <section v-else class="video-task-player">
                    <div class="video-player-head">
                      <div class="video-player-head-info">
                        <div class="video-player-title">{{ t('videoWorkspace.sceneNumber', { n: selectedVideoTaskNumber }) }}</div>
                      <span v-if="['done', 'failed'].includes(videoTaskState(selectedSb))" :class="['video-task-status', 'is-' + videoTaskState(selectedSb)]">
                        <span :class="['dot', videoTaskState(selectedSb) === 'done' && 'ok']" />
                          {{ videoTaskStatusLabel(selectedSb) }}
                        </span>
                      </div>
                      <button v-if="latestVideoTask(selectedSb.id)?.can_cancel" type="button" class="btn btn-sm"
                        :disabled="cancellingVideoIds.includes(selectedSb.id)" @click="cancelVideo(selectedSb)">
                        {{ t('episode.vid.cancelRender') }}
                      </button>
                      <template v-else-if="!isPendingVideo(selectedSb.id)">
                        <button type="button" class="btn btn-sm btn-primary" :disabled="batchVideoSubmitting"
                          @click="genVid(selectedSb)">
                          {{ videoTaskActionLabel(selectedSb) }}
                        </button>
                        <button v-if="canRecoverVideo(selectedSb.id)" type="button" class="btn btn-sm"
                          :disabled="batchVideoSubmitting" @click="recoverVideo(selectedSb)">
                          {{ t('episode.recovery.restore') }}
                        </button>
                      </template>
                      <button
                        v-if="previewVideoUrl && !playerIsRemote"
                        class="btn btn-sm"
                        @click="setAsMainVideo"
                      >
                        {{ t('episode.vid.setMain') }}
                      </button>
                      <a
                        v-if="playerVideoUrl"
                        :href="playerVideoUrl"
                        :target="playerIsRemote ? '_blank' : undefined"
                        rel="noopener noreferrer"
                        download
                        class="btn btn-sm"
                      >
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                        {{ t('common.download') }}
                      </a>
                    </div>
                    <div v-if="videoTaskState(selectedSb) === 'pending'" class="video-generation-progress">
                      <span role="status"><Loader2 :size="13" class="animate-spin" aria-hidden="true" /> {{ selectedVideoProgressLabel }}</span>
                      <progress
                        :aria-label="selectedVideoProgressLabel"
                        :value="selectedVideoRenderProgress"
                        max="100"
                      />
                    </div>
                    <div class="video-player-stage" :class="{ 'is-empty': !playerVideoUrl }">
                      <video
                        v-if="playerVideoUrl"
                        :key="playerVideoUrl"
                        ref="selectedVideoPlayer"
                        :src="playerVideoUrl"
                        :poster="playerIsRemote ? undefined : posterOf(playerVideoUrl) || undefined"
                        @error="playerLoadFailed = true"
                        controls
                        preload="metadata"
                        playsinline
                        class="video-player-video"
                      />
                      <div v-else-if="videoTaskState(selectedSb) !== 'pending'" class="video-player-empty">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
                        <div class="video-player-empty-copy">
                          <div class="video-player-empty-title">{{ videoAwaitingDelivery(selectedSb) ? t('episode.recovery.awaitingDelivery') : t('episode.vid.emptyNoVideo') }}</div>
                        <div v-if="videoAwaitingDelivery(selectedSb) || canRecoverVideo(selectedSb?.id)" class="video-player-empty-desc">
                          {{ t('episode.recovery.restoreHint') }}
                        </div>
                        </div>
                      </div>
                    </div>
                    <div v-if="playerIsRemote" class="video-remote-source">
                      <span>{{ t('episode.recovery.remotePreview') }}</span>
                      <a :href="playerVideoUrl" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">{{ playerVideoUrl }}</a>
                      <span v-if="playerLoadFailed">{{ t('episode.recovery.remoteUnavailable') }}</span>
                    </div>
                  </section>
                  <div v-if="!isKeyframeStage && selectedVideoRow?.error" class="video-task-error" role="alert" :title="selectedVideoRow.error">
                    {{ videoErrorLabel(selectedSb.id, selectedVideoRow.error) }}
                    <div class="flex gap-2">
                      <button class="btn btn-sm" @click="copyVideoDiagnostics(selectedSb.id)">{{ t('episode.recovery.diagnostics') }}</button>
                    </div>
                    <div v-if="videoModerationHint(selectedVideoRow.error)" class="video-task-error-hint">{{ videoModerationHint(selectedVideoRow.error) }}</div>
                  </div>
                  <section v-if="!isKeyframeStage && selectedSb.render_input_issues?.length" class="video-inspector-section" role="status">
                    <strong>{{ t('renderInputs.review') }}</strong>
                    <ul>
                      <li v-for="reason in selectedSb.render_input_issues" :key="reason">{{ t(`renderInputs.${reason}`) }}</li>
                    </ul>
                  </section>
                  <ShotKeyframePanel
                    :key="`opening-${prodTab}-${selectedSb.id}`"
                    :standalone="isKeyframeStage"
                    :shot-id="selectedSb.id"
                    :prompt="keyframePrompt"
                    :generate="generateShotKeyframe"
                    :generate-blocking="renderBlenderBlockingAction"
                    :generation-task="keyframeGenerationTask"
                    :references="keyframeReferences"
                    :position-stills="positionStillOptions"
                    :position-still="positionStillPath"
                    @update:position-still="positionStillPath = $event"
                    :keyframe-from-character="keyframeFromCharacter"
                    :video-references="videoReferencePreview"
                    :continuity="shotContinuity"
                    :continuity-dirty="continuityDrafts[selectedSb.id] !== undefined"
                    :saving-continuity="continuitySaves.has(selectedSb.id)"
                    :aspect-ratio="dramaAspectRatio"
                    :active-frame="videoSourceUrl(selectedSb.first_frame_image || selectedSb.firstFrameImage)"
                    :incoming-anchor="incomingKeyframeAnchor"
                    :render-pending="isPendingVideo(selectedSb.id)"
                    :rendered-keyframe="renderedKeyframe"
                    :stale-rendered-keyframe="staleRenderedKeyframe"
                    :rendered-references="renderedReferences"
                    :rendered-video="isKeyframeStage || previewVideoUrl ? '' : videoSourceUrl(getVideoUrl(selectedSb))"
                    :review-player="selectedVideoPlayer"
                    @update:keyframe-from-character="keyframeFromCharacter = $event"
                    @update:continuity="continuityDrafts[selectedSb.id] = $event"
                    @save-continuity="saveShotContinuity(selectedSb)"
                    @saved="refreshOpeningFrame"
                  />
                  <section v-if="isKeyframeStage" class="keyframe-approval">
                    <strong role="status">{{ keyframeStatusLabel(selectedSb) }}</strong>
                    <p>{{ t('keyframes.checkHelp') }}</p>
                    <div>
                      <template v-if="selectedSb.keyframe_review?.status === 'approved'">
                        <button type="button" class="btn btn-sm" :disabled="keyframeBusy" @click="saveKeyframeReview(selectedSb, false)">{{ t('keyframes.unapprove') }}</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="prodTab = 'videos'">{{ t('keyframes.toVideo') }}</button>
                      </template>
                      <button v-else type="button" class="btn btn-sm btn-primary"
                        :disabled="keyframeBusy || !selectedSb.keyframe_review?.openingFrame || selectedSb.keyframe_review?.timelineStale"
                        @click="saveKeyframeReview(selectedSb, true)">{{ t('keyframes.approve') }}</button>
                    </div>
                  </section>
                  <template v-else>
                  <ShotPostprocess v-if="isComfyPodVideo && hasVid(selectedSb)" :key="`post-${selectedSb.id}`"
                    :shot-id="selectedSb.id" :faces="getStoryboardCharacters(selectedSb).filter(characterFaceReference)"
                    :config-id="selectedVideoConfig?.id" :managed-vast="usesManagedVast(selectedVideoConfig)"
                    :media-url="videoSourceUrl" @applied="refreshPostprocessedShot" />
                  <ShotLipSyncReview v-if="hasVid(selectedSb) && selectedSb.dialogue" :key="`lip-review-${selectedSb.id}`"
                    :shot-id="selectedSb.id" />
                  <EpisodeMultishot v-if="canShowMultishot" :key="`multishot-${epId}`" :episode-id="epId"
                    :focus-shot-id="selectedSb.id"
                    :can-render="isComfyPodVideo" :revision="multishotRevision" :opening-revision="multishotOpeningRevision"
                    :submitting="multishotSubmitting || batchVideoSubmitting || vastConfirmOpen || vastConfirmLoading"
                    @opened="selectedVideoPlayer?.pause()"
                    @open-audio="goMainStage('audio')" @open-export="goMainStage('export')"
                    @render="submitMultishot" @finished="refresh" />
                  <details v-if="sbVideoHistory.length" class="video-player-history video-disclosure">
                    <summary class="video-player-history-head">
                      <span>{{ t('episode.vid.history') }}</span>
                      <span class="video-player-history-count">{{ sbVideoHistory.length }}</span>
                    </summary>
                    <div class="video-player-history-list">
                      <div
                        v-for="h in sbVideoHistory"
                        :key="h.id"
                        :class="['video-history-item', { current: isCurrentVideo(h), viewing: !!previewVideoUrl && previewVideoUrl === taskVideoPath(h) }]"
                        role="button"
                        tabindex="0"
                        @click="previewHistoryVideo(h)"
                        @keydown.enter.prevent="previewHistoryVideo(h)"
                      >
                        <video :src="videoSourceUrl(taskVideoPath(h))" :poster="posterOf(videoSourceUrl(taskVideoPath(h))) || undefined" preload="none" muted playsinline tabindex="-1" />
                        <span class="video-history-time">{{ formatHistoryTime(taskCreatedAt(h)) }}</span>
                        <span v-if="isCurrentVideo(h)" class="video-history-badge">{{ t('episode.vid.current') }}</span>
                        <button v-else type="button" class="video-history-del" :title="t('episode.vid.deleteRecord')" @click.stop="removeHistoryVideo(h)">×</button>
                      </div>
                    </div>
                  </details>
                  <ShotReviewPanel :key="`review-${selectedSb.id}`" :shot-id="selectedSb.id"
                    :review-revision="shotReviewRevision" :model="chatModelOverride()" :config-id="chatConfigId()"
                    @saved="reviewNoteRevision++" />
                  <details :key="`options-${selectedSb.id}`" class="video-disclosure">
                    <summary>{{ t('videoWorkspace.sceneTools') }}</summary>
                    <div class="video-scene-options">
                    <section class="video-inspector-section">
                      <span class="video-inspector-label">{{ t('episode.sb.descSection') }}</span>
                      <label class="field">
                        <span class="field-label">{{ t('episode.sb.descLabel') }} <span class="dim">({{ t('episode.sb.descHint') }})</span></span>
                        <textarea
                          :key="selectedSb.id"
                          v-model="shotDescription"
                          class="textarea"
                          rows="7"
                          :placeholder="t('episode.sb.descPlaceholder')"
                          @blur="saveShotDescription(selectedSb)"
                        />
                      </label>
                      <label class="field">
                        <span class="field-label">{{ t('episode.sb.atmosphere') }}</span>
                        <textarea :value="selectedSb.atmosphere || ''" class="textarea" rows="2" @blur="updateField(selectedSb, 'atmosphere', $event.target.value)" :placeholder="t('episode.sb.atmospherePlaceholder')" />
                      </label>
                    </section>

                    <section class="video-inspector-section">
                      <div class="video-inspector-prompt-head">
                        <span class="video-inspector-label">{{ t('episode.ref.title') }}</span>
                        <span class="tag mono">{{ t('episode.ref.boundCount', { bound: refBindableAssets.filter(a => a.bound).length, total: refBindableAssets.length }) }}</span>
                      </div>
                      <div class="storyboard-ref-list is-embedded">
                        <template v-for="g in REF_KINDS" :key="g.kind">
                          <div v-if="refBindableAssets.filter(a => a.kind === g.kind).length" class="storyboard-ref-group">
                            <div class="storyboard-ref-group-label">{{ g.label }}</div>
                            <div
                              v-for="asset in refBindableAssets.filter(a => a.kind === g.kind)"
                              :key="asset.key"
                              :class="['storyboard-ref-item', { bound: asset.bound }]"
                              :title="asset.automatic ? t('episode.ref.automatic') : asset.bound ? t('episode.ref.clickRemove') : t('episode.ref.clickAdd')"
                              @click="toggleShotBind(selectedSb, asset)"
                            >
                              <button
                                type="button"
                                class="storyboard-ref-thumb"
                                :disabled="!asset.ready"
                                @click.stop="asset.ready && openImageViewer(assetImageSrc({ imageUrl: asset.imageUrl }), `${asset.name} ${asset.typeLabel}`)"
                              >
                                <img v-if="asset.ready" :src="thumbOf(assetImageSrc({ imageUrl: asset.imageUrl }))" class="previewable-image" loading="lazy" @error="thumbFallback($event, assetImageSrc({ imageUrl: asset.imageUrl }))" />
                                <span v-else>{{ asset.kind === 'scene' ? t('episode.ref.shortScene') : asset.kind === 'prop' ? t('episode.ref.shortProp') : t('episode.ref.shortChar') }}</span>
                              </button>
                              <div class="storyboard-ref-main">
                                <span class="storyboard-ref-name">{{ asset.name }}</span>
                                <span class="storyboard-ref-meta">{{ asset.typeLabel }} · {{ asset.meta }}</span>
                                <span :class="['storyboard-ref-state', asset.bound && asset.ready ? 'is-ready' : '']">
                                  {{ asset.bound ? (asset.ready ? t('episode.ref.usable') : t('episode.ref.notReady')) : t('episode.ref.unbound') }}
                                </span>
                                <span v-if="asset.automatic" class="storyboard-ref-state">{{ t('episode.ref.automatic') }}</span>
                                <button v-if="asset.bound && !asset.ready" type="button" class="storyboard-ref-goto" @click.stop="prodTab = 'assets'">{{ t('episode.ref.gotoGenerate') }}</button>
                              </div>
                            </div>
                          </div>
                        </template>
                        <div v-if="!refBindableAssets.length" class="storyboard-ref-empty">{{ t('episode.ref.empty') }}</div>
                      </div>
                    </section>

                    <section class="video-inspector-section">
                      <div class="video-inspector-prompt-head">
                        <span class="video-inspector-label video-inspector-label-hero">{{ t('episode.sb.videoPromptSection') }}</span>
                        <button
                          type="button"
                          class="btn btn-sm"
                          :disabled="videoPromptGeneratingIds.includes(selectedSb?.id) || videoPromptBatch.running"
                          @click="genVideoPrompt(selectedSb)"
                        >
                          <Loader2 v-if="videoPromptGeneratingIds.includes(selectedSb?.id)" :size="11" class="animate-spin" />
                          {{ (selectedSb.video_prompt || selectedSb.videoPrompt) ? t('episode.sb.regenPrompt') : t('episode.sb.aiGenerate') }}
                        </button>
                      </div>
                      <MentionTextarea
                        :model-value="selectedSb.video_prompt || selectedSb.videoPrompt || ''"
                        :options="mentionOptions"
                        :rows="14"
                        input-class="textarea video-inspector-prompt"
                        :placeholder="t('episode.inspector.videoPromptPlaceholder')"
                        @commit="v => updateField(selectedSb, 'video_prompt', v)"
                      />
                      <p class="voice-reference-hint">{{ t(audioMode === 'native' ? 'audioIntegration.nativeHelp' : 'characterVoice.referenceHint') }}</p>
                      <p class="voice-reference-hint">{{ locale === 'id' ? 'Kamera otomatis. Untuk mengatur sendiri, tambahkan satu baris seperti “Kamera: Wide Shot dari sudut rendah”.' : 'Automatic framing. To override it, add a line such as “Camera: Wide Shot, low angle”.' }}</p>
                    </section>
                    <!-- Audio & Lip-Sync Cue Section -->
                    <section v-if="audioMode === 'native'" class="video-inspector-section">
                      <strong>{{ t('audioIntegration.native') }}</strong>
                      <pre class="audio-native-preview">{{ nativeAudioPrompt(selectedSb, chars, locale) }}</pre>
                    </section>
                    <section v-else class="video-inspector-section video-audio-lipsync-section">
                      <div class="video-inspector-prompt-head">
                        <div class="flex items-center gap-1">
                          <Mic :size="12" class="text-primary" />
                          <span class="video-inspector-label">Audio dialog dan gerak bibir</span>
                        </div>
                        <span v-if="selectedSb?.audio_url || selectedSb?.audioUrl" class="tag is-success mono">Ready</span>
                        <span v-else class="tag mono">Belum Ada</span>
                      </div>

                      <div v-if="selectedSb?.audio_url || selectedSb?.audioUrl" class="video-audio-player-card">
                        <div class="audio-head-row">
                          <span class="audio-filename font-mono truncate" :title="selectedSb.audio_name || selectedSb.audioName || 'dialog-audio.mp3'">
                            🎵 {{ selectedSb.audio_name || selectedSb.audioName || 'dialog-audio.mp3' }}
                          </span>
                          <button class="btn btn-xs btn-ghost text-danger" @click="removeShotAudio(selectedSb)" title="Hapus Audio">
                            <Trash2 :size="11" />
                          </button>
                        </div>
                        <audio ref="shotDialoguePlayer" controls :src="'/' + (selectedSb.audio_url || selectedSb.audioUrl)" class="video-audio-ctrl"></audio>
                        <ShotDialogueTiming v-if="selectedSb.dialogue?.trim()"
                          :key="JSON.stringify([selectedSb.id, selectedSb.audio_url || selectedSb.audioUrl, selectedSb.dialogue])"
                          :shot-id="selectedSb.id" :player="shotDialoguePlayer" />
                        <div class="audio-status-callout">
                          ✨ AI menggunakan audio ini untuk menyelaraskan gerak bibir saat membuat video.
                        </div>
                        <div class="flex flex-wrap gap-1 mt-2">
                          <button v-if="hasVid(selectedSb)" class="btn btn-xs btn-primary" :disabled="muxingShotId === selectedSb.id" @click="muxShotAudioAction(selectedSb)">
                            {{ muxingShotId === selectedSb.id ? 'Menggabungkan...' : 'Mux Audio ke Video' }}
                          </button>
                          <button v-if="hasVid(selectedSb)" class="btn btn-xs btn-secondary" :disabled="lipsyncingShotId === selectedSb.id" @click="lipsyncShotAction(selectedSb)">
                            {{ lipsyncingShotId === selectedSb.id ? 'Memproses...' : 'Selaraskan gerak bibir (ComfyUI)' }}
                          </button>
                        </div>
                      </div>

                      <div v-else class="video-audio-upload-card">
                        <div class="audio-cue-text font-mono truncate" :title="selectedSb.dialogue || selectedSb.result || selectedSb.description">
                          "{{ selectedSb.dialogue || selectedSb.result || selectedSb.description || 'Dialog Shot' }}"
                        </div>
                        <div class="flex gap-1 mt-1">
                          <label class="btn btn-xs btn-secondary cursor-pointer">
                            <Upload :size="11" /> Unggah Audio Dialog (.mp3/.wav)
                            <input type="file" accept="audio/*" class="sr-only" @change="uploadShotAudio(selectedSb, $event)" />
                          </label>
                          <button class="btn btn-xs btn-ghost" @click="prodTab = 'audio'" title="Ke Meja Kerja Produksi Audio">
                            Ke Meja Audio
                          </button>
                        </div>
                      </div>

                      <div class="flex flex-wrap items-center gap-1 mt-2">
                        <button v-if="selectedSb" class="btn btn-xs btn-ghost" :disabled="blenderRenderingId === selectedSb.id" @click="renderBlenderSequenceAction(selectedSb)">
                          Frame Sequence (Checkpoint)
                        </button>
                      </div>
                    </section>

                    <!-- Akomodasi Video Luar Single Shot -->
                    <section class="video-inspector-section ext-video-single-section">
                      <div class="video-inspector-prompt-head">
                        <span class="video-inspector-label">Video dari aplikasi lain</span>
                        <label class="btn btn-xs btn-ghost cursor-pointer">
                          <Upload :size="11" /> Unggah Video
                          <input type="file" accept="video/*" class="sr-only" @change="uploadShotVideo(selectedSb, $event)" />
                        </label>
                      </div>
                      <div v-if="selectedSb?.last_frame_image || selectedSb?.lastFrameImage" class="last-frame-preview-box">
                        <div class="flex items-center justify-between mb-1">
                          <span class="text-warning font-bold" style="font-size: 11px;">⚓ Frame Jangkar Terakhir:</span>
                        </div>
                        <img :src="videoSourceUrl(selectedSb.last_frame_image || selectedSb.lastFrameImage)" alt="Frame akhir shot" class="last-frame-thumb" />
                      </div>
                      <div v-else-if="selectedSb && sbs.indexOf(selectedSb) === sbs.length - 1 && hasVid(selectedSb)" class="capture-anchor-action">
                        <button class="btn btn-xs btn-warning w-full" @click="captureAndSaveLastFrame(selectedSb)">
                          ⚓ Tangkap Frame Akhir sebagai Jangkar Kontinuitas
                        </button>
                      </div>
                    </section>
                    <div class="video-inspector-effective">
                      {{ t('episode.inspector.effective', { model: effectiveVideoModelLabel || t('episode.vid.defaultModel'), res: episodeResolutionShort }) }}
                    </div>
                    <p class="video-inspector-timing">{{ t(usesDrivenAudio(selectedSb) ? 'episode.inspector.audioTiming' : 'episode.inspector.storyboardTiming') }}</p>
                    <p v-if="usesDrivenAudio(selectedSb)" class="video-inspector-timing">{{ t('episode.inspector.h3RenderPlan') }}</p>
                      <p v-if="selectedVideoTiming.last || selectedVideoTiming.estimate" class="video-inspector-timing">
                        {{ [selectedVideoTiming.last, selectedVideoTiming.estimate].filter(Boolean).join(' · ') }}
                      </p>
                    </div>
                  </details>
                  </template>
                </section>
              </div>
            </template>
          </div>

          <!-- Sub: Audio Production (Studio Meja Kerja Audio: Fokus Voiceover Dialog & 1 BGM Episode) -->
          <div v-if="prodTab === 'audio'" class="prod-content audio-workbench">
            <div class="prod-section-bar">
              <strong>{{ t('episode.prod.audio') }}</strong>
              <button v-if="sbs.length" class="btn btn-sm" type="button" @click="showAudioModal = true">
                {{ t('videoWorkspace.audioSettings') }}
              </button>
              <button class="btn btn-sm ml-auto" :class="{ 'btn-primary': audioMode === 'native' || audioMasterStatus === 'locked' }"
                @click="prodTab = 'assets'">{{ t('episode.prod.assets') }} →</button>
            </div>

            <div class="audio-workbench-body">
              <div v-if="!sbs.length" class="audio-mode-card card">
                <p>{{ t('episode.prod.audioFallback') }}</p>
                <button class="btn btn-sm" :disabled="rn" @click="doBreakdown">{{ t('videoWorkspace.createScenes') }}</button>
                <button class="btn btn-sm" @click="openStoryboardImportModal">{{ t('videoWorkspace.importScenes') }}</button>
              </div>
              <section class="audio-mode-card card">
                <label class="field">
                  <span class="field-label">{{ t('audioIntegration.mode') }}</span>
                  <select class="input" :value="audioMode" :disabled="!episode?.id || audioBusy || audioModeSaving || batchVideoSubmitting" @change="saveAudioMode">
                    <option value="native" :disabled="!selectedVideoSupportsNativeAudio">
                      {{ t('audioIntegration.native') }}{{ !selectedVideoSupportsNativeAudio ? ` · ${t('audioIntegration.nativeUnsupported')}` : '' }}
                    </option>
                    <option value="separate">{{ t('audioIntegration.separate') }}</option>
                  </select>
                </label>
                <p class="dim">{{ t(audioMode === 'native' ? 'audioIntegration.nativeHelp' : 'audioIntegration.separateHelp') }}</p>
                <p v-if="audioModeError" class="text-danger" role="alert">{{ audioModeError }}</p>
                <p v-else-if="audioMasterStatus === 'locked' || audioMasterStatus === 'stale'" class="dim">{{ t('audioIntegration.nativeLocked') }}</p>
                <p v-if="!selectedVideoSupportsNativeAudio" class="dim">{{ t('audioIntegration.nativeModelHelp') }}</p>
                <NuxtLink v-if="!hasMiniMaxNativeAudio" class="btn btn-sm" to="/settings?addVideo=minimax">
                  {{ t('audioIntegration.addMiniMax') }}
                </NuxtLink>
                <details v-if="audioMode === 'native'">
                  <summary>{{ t('audioIntegration.cast') }} ({{ chars.length }})</summary>
                  <AudioVoiceSettings :characters="chars" mode="native" @saved="refresh" />
                </details>
              </section>
              <EpisodeAudioMaster v-if="audioMode !== 'native' && epId && sbs.length" :key="epId" :episode-id="epId"
                @loaded="audioMasterStatus = $event; audioModeError = ''" @saved="refresh" />

              <details v-if="audioMode === 'native' || audioMasterStatus === 'unlocked'" :open="audioMode === 'native'" class="ac-card">
                <summary>
                  {{ audioMode === 'native' ? t('audioIntegration.timeline') : 'Kelola audio tiap klip secara manual' }}
                  <small v-if="sceneTimeline.length"> · {{ totalDuration }} dtk · {{ sceneTimeline.filter(row => row.crowded).length }} {{ t('audioIntegration.crowded') }}</small>
                  <small v-if="audioMode !== 'native' && dialogueShots.length" class="dim"> · {{ totalDialogReady }}/{{ dialogueShots.length }} audio dialog siap</small>
                </summary>
                <div class="audio-bar-actions">
                  <button v-if="audioMode !== 'native'" class="btn btn-sm btn-primary" :disabled="audioBusy || !missingDialogueShots.length" @click="generateMissingAudio">
                    {{ audioBusy ? t('audioIntegration.batchProgress', { done: audioProgress.done, total: audioProgress.total }) : t('audioIntegration.generateMissing') }}
                  </button>
                  <button v-if="audioBusy && audioProgress.total > 1" class="btn btn-sm" :disabled="stopAudioBatch" @click="stopAudioBatch = true">{{ t('audioIntegration.stop') }}</button>
                  <!-- Ekstrak Dialog dari AI Chat -->
                  <button class="btn btn-sm btn-secondary" :disabled="!sbs.length" @click="copyExtractDialoguePrompt" title="Salin prompt untuk mengekstrak dialog dari AI Chat lain (ChatGPT, Gemini, dll.)">
                    <FileText :size="12" />
                    Salin petunjuk ekstraksi dialog
                  </button>
                  <!-- Import hasil ekstrak dari AI -->
                  <button class="btn btn-sm btn-secondary" :disabled="!sbs.length" @click="showImportDialogueModal = true" title="Impor dialog dari percakapan AI">
                    <FileInput :size="12" />
                    Impor hasil AI
                  </button>
                  <button v-if="audioMode !== 'native'" class="btn btn-sm btn-primary" :disabled="audioBusy || !sbs.length" @click="showAudioBatchModal = true" title="Unggah Banyak Audio Dialog ElevenLabs Sekaligus">
                    <FolderUp :size="12" />
                    Unggah beberapa dialog
                  </button>
                  <button v-if="audioMode !== 'native'" class="btn btn-sm btn-ghost" @click="copyAllAudioDialogue" title="Salin seluruh arahan sulih suara">
                    <Copy :size="12" />
                    Arahan sulih suara
                  </button>
                  <!-- Reset semua audio produksi -->
                  <button v-if="audioMode !== 'native'" class="btn btn-sm btn-ghost text-danger" :disabled="!sbs.length" @click="resetAllAudio" title="Hapus semua audio yang sudah diunggah (reset produksi audio)">
                    <RotateCcw :size="12" />
                    Atur ulang audio
                  </button>
                </div>

                <div class="ac-col-body">
                  <div v-if="!sbs.length" class="as-empty-note">
                    Belum ada papan cerita. Buat atau impor papan cerita di Produksi Video.
                  </div>

                  <div
                    v-for="(sb, idx) in sbs"
                    :key="sb.id || idx"
                    class="as-shot-audio-card"
                    :class="{ 'is-drop-active': dragOverSbId === sb.id, 'is-silent-shot': getShotAudioInfo(sb).isSilent }"
                    @dragover="markShotAudioDrop(sb, $event)"
                    @dragleave="dragOverSbId = null"
                    @drop="handleDropShotAudio(sb, $event)"
                  >
                    <div class="as-shot-top">
                      <span class="as-shot-num font-mono">Klip #{{ idx + 1 }}</span>
                      <span v-if="sceneTimeline[idx]" class="font-mono">{{ sceneTimeline[idx].start }}–{{ sceneTimeline[idx].end }} dtk</span>
                      <span v-if="sceneTimeline[idx]?.crowded" class="text-warning">{{ t('audioIntegration.suggested', { seconds: sceneTimeline[idx].suggested }) }}</span>
                      <strong class="as-shot-title truncate">{{ sb.title || `Klip ${idx + 1}` }}</strong>

                      <span v-if="audioMode !== 'native' && !getShotAudioInfo(sb).isSilent" class="as-file-hint font-mono" title="Beri nama file ElevenLabs dengan nama ini agar otomatis cocok">
                        File: {{ String(idx + 1).padStart(2, '0') }}.mp3
                      </span>

                      <!-- Status Badge -->
                      <span v-if="audioMode === 'native' && getShotAudioInfo(sb).hasDialogue" class="as-status-chip ready">Suara dibuat bersama video</span>
                      <span v-else-if="audioMode !== 'native' && (sb.audio_url || sb.audioUrl)" class="as-status-chip ready">✓ Audio Siap</span>
                      <span v-else-if="getShotAudioInfo(sb).isSilent" class="as-status-chip silent">🔇 Visual / Hening</span>
                      <span v-else class="as-status-chip pending">Menunggu Audio</span>
                    </div>

                    <!-- JIKA ADA DIALOG -->
                    <form v-if="sceneTimeline[idx]" class="flex flex-col gap-2" @submit.prevent="saveNativeScene(sb, $event)">
                      <textarea class="input" name="dialogue" :value="sb.dialogue || ''" rows="2" placeholder="Rani: Halo…" aria-label="Dialog"></textarea>
                      <div class="flex items-center gap-2">
                        <label>{{ t('audioIntegration.durationSec') }}
                          <input class="input" type="number" name="duration" min="1" step="1" required style="width:6rem" :value="sceneTimeline[idx].seconds" />
                        </label>
                        <button type="submit" class="btn btn-sm btn-primary" :disabled="audioModeSaving || batchVideoSubmitting">{{ t('audioIntegration.saveScene') }}</button>
                      </div>
                    </form>
                    <div v-else-if="getShotAudioInfo(sb).hasDialogue" class="as-dialogue-block">
                      <div class="dialogue-block-label">💬 Dialog Karakter:</div>
                      <div class="as-dialogue-quote">
                        "{{ getShotAudioInfo(sb).dialogue }}"
                      </div>
                    </div>

                    <!-- JIKA ADEGAN VISUAL / HENING (TIDAK ADA DIALOG) -->
                    <div v-else class="as-silent-block">
                      <div class="silent-block-label">🎬 Aksi Visual / Pemandangan (Tanpa Dialog):</div>
                      <div class="as-scene-desc-text">
                        {{ getShotAudioInfo(sb).sceneDesc || 'Adegan visual tanpa dialog' }}
                      </div>
                    </div>

                    <!-- Indikator Drag Over -->
                    <div v-if="dragOverSbId === sb.id" class="as-card-dropzone-active">
                      <span>⬇️ Lepaskan file audio di sini untuk klip #{{ idx + 1 }}</span>
                    </div>

                    <div v-if="audioMode !== 'native' && getShotAudioInfo(sb).hasDialogue" class="as-audio-upload-action">
                      <button class="btn btn-xs btn-primary" :disabled="audioBusy" @click="generateOneAudio(sb)">
                        {{ generatingAudioId === sb.id ? t('audioIntegration.generating') : t(sb.audio_url || sb.audioUrl ? 'audioIntegration.regenerate' : 'audioIntegration.generate') }}
                      </button>
                      <a v-if="sb.audio_url || sb.audioUrl" class="btn btn-xs" :href="'/' + (sb.audio_url || sb.audioUrl)" :download="sb.audio_name || sb.audioName">{{ t('common.download') }}</a>
                    </div>
                    <!-- Jika Audio Sudah Diunggah -->
                    <div v-if="audioMode !== 'native' && (sb.audio_url || sb.audioUrl)" class="as-audio-playback">
                      <div class="as-audio-filename font-mono truncate">
                        🎵 {{ sb.audio_name || sb.audioName || 'audio-dialog.mp3' }}
                      </div>
                      <div class="flex items-center gap-2">
                        <audio controls :src="'/' + (sb.audio_url || sb.audioUrl)" class="as-native-audio"></audio>
                        <button class="btn btn-xs btn-ghost text-danger" @click="removeShotAudio(sb)" title="Hapus Audio">
                          <Trash2 :size="12" />
                        </button>
                      </div>
                    </div>

                    <!-- Jika Belum Ada Audio -->
                    <div v-else-if="audioMode !== 'native'" class="as-audio-upload-action">
                      <label class="btn btn-xs cursor-pointer" :class="getShotAudioInfo(sb).isSilent ? 'btn-ghost' : 'btn-primary'">
                        <Upload :size="11" /> {{ getShotAudioInfo(sb).isSilent ? 'Opsional: Unggah Suara/Narasi' : 'Unggah atau seret audio dialog' }}
                        <input type="file" accept="audio/*" class="sr-only" @change="uploadShotAudio(sb, $event)" />
                      </label>
                      <button v-if="getShotAudioInfo(sb).hasDialogue" class="btn btn-xs btn-primary" @click="copyShotPromptFinal(sb, idx)">
                        <Copy :size="11" /> Salin Prompt Final
                      </button>
                      <button v-if="!getShotAudioInfo(sb).isSilent" class="btn btn-xs btn-ghost" @click="copyText(`${String(idx + 1).padStart(2, '0')}.mp3`, 'Saran Nama File')" title="Salin saran nama file">
                        <Copy :size="11" /> Salin Nama ({{ String(idx + 1).padStart(2, '0') }}.mp3)
                      </button>
                    </div>
                  </div>
                </div>
              </details>

              <details v-if="audioMode !== 'native'" class="ac-card">
                <summary>Pengaturan suara dan kunci ElevenLabs</summary>
                <AudioVoiceSettings :characters="chars" @saved="refresh" />
              </details>

              <section class="ac-card">
                <div class="ac-card-head">
                  <strong>Musik Latar Episode</strong>
                  <button
                    v-if="storyboardBgmCues"
                    class="btn btn-xs btn-ghost"
                    @click="copyText(storyboardBgmCues, 'Cue musik per shot')"
                  >
                    <Copy :size="11" /> Salin cue
                  </button>
                </div>
                <p v-if="audioMode === 'native'" class="ac-card-desc">Musik dibuat bersama video sesuai arahan tiap klip.</p>
                <template v-else>
                  <p class="ac-card-desc">Unggah musik instrumental untuk dicampur saat ekspor.</p>
                  <div v-if="episodeHasBgm" class="ac-voice-player-wrap mt-2">
                    <audio controls :src="videoSourceUrl(episode?.bgm_audio_url || episode?.bgmAudioUrl)" class="as-native-audio" />
                    <button class="btn btn-xs btn-ghost text-danger" @click="removeEpisodeBgm">
                      <Trash2 :size="12" /> Lepas musik
                    </button>
                  </div>
                  <label class="btn btn-sm cursor-pointer mt-2">
                    <Upload :size="12" /> {{ episodeHasBgm ? 'Ganti musik' : 'Unggah musik' }}
                    <input type="file" accept="audio/*" class="sr-only" @change="uploadEpisodeBgm" />
                  </label>
                </template>
              </section>

              <!-- Panel 2: Profil Suara Karakter (ElevenLabs) -->
              <details class="ac-card ac-voice-list-card">
                <summary>Naskah dan profil suara karakter</summary>
                <div class="ac-card-head">
                  <div class="flex items-center gap-2">
                    <Users :size="15" class="text-primary" />
                    <strong>Profil Suara Karakter ({{ chars.length }})</strong>
                  </div>
                  <button class="btn btn-xs btn-ghost" @click="copyAllAudioDialogue" title="Salin Prompt Final Lengkap Episode">
                    <Copy :size="11" /> Prompt Final
                  </button>
                </div>

                <div class="ac-voice-scroll">
                  <div v-for="c in workbenchVoiceSpecs" :key="c.name" class="ac-mini-voice-item">
                    <div class="flex items-center justify-between mb-1">
                      <strong class="text-primary text-xs">@{{ c.name }}</strong>
                      <span class="as-pill-tag">{{ c.role }}</span>
                    </div>
                    <div class="text-xs text-dim mb-1 font-mono" style="font-size:10px">{{ c.settings }}</div>
                    <div class="text-xs text-dim italic mb-2" style="font-size:10.5px">{{ c.voiceArchetype }}</div>
                    <button class="btn btn-xs w-full justify-center" @click="copyText(c.dialogueText, `Naskah @${c.name}`)">
                      <Copy :size="11" /> Salin Naskah @{{ c.name }}
                    </button>
                  </div>
                </div>
              </details>
            </div>
          </div>

          <!-- ===== MODAL: Import Hasil Ekstrak Dialog dari AI ===== -->
          <div v-if="showImportDialogueModal" class="modal-overlay" @click.self="showImportDialogueModal = false">
            <div class="modal-box aidialog-import-box">
              <div class="modal-box-head">
                <span class="modal-box-title">
                  <FileInput :size="15" class="text-primary" />
                  Impor dialog dari percakapan AI
                </span>
                <button class="btn btn-xs btn-ghost" @click="showImportDialogueModal = false">✕</button>
              </div>

              <!-- Step 1: Salin prompt ekstrak -->
              <div class="aidialog-step">
                <div class="aidialog-step-num">1</div>
                <div class="aidialog-step-body">
                  <strong>Salin Salin petunjuk ekstraksi dialog</strong>
                  <div class="aidialog-step-sub">Tempel ke ChatGPT / Gemini / Claude bersama PDF/naskah dramamu</div>
                  <button class="btn btn-xs btn-secondary mt-1" @click="copyExtractDialoguePrompt">
                    <Copy :size="11" /> Salin Salin petunjuk ekstraksi dialog
                  </button>
                </div>
              </div>

              <!-- Step 2: Paste hasil JSON -->
              <div class="aidialog-step">
                <div class="aidialog-step-num">2</div>
                <div class="aidialog-step-body">
                  <strong>Paste Hasil JSON dari AI</strong>
                  <div class="aidialog-step-sub">AI akan mengembalikan JSON array. Paste di bawah ini:</div>
                  <textarea
                    v-model="importDialogueJson"
                    class="aidialog-textarea font-mono"
                    placeholder='Contoh output AI:
[
  {"shot":1,"dialogue":""},
  {"shot":2,"dialogue":"Rani: \"Sudah pulang?\""},
  {"shot":3,"dialogue":"Raka (O.S.): \"Baru sampai.\""}
]'
                    rows="10"
                  ></textarea>
                </div>
              </div>

              <!-- Preview & Validasi -->
              <div v-if="importDialogueParsed.length" class="aidialog-preview">
                <div class="aidialog-preview-title">📋 Preview ({{ importDialogueParsed.filter(x => x.dialogue).length }} shot ada dialog, {{ importDialogueParsed.filter(x => !x.dialogue).length }} kosong)</div>
                <div class="aidialog-preview-list">
                  <div v-for="item in importDialogueParsed" :key="item.shot" class="aidialog-preview-row" :class="{ 'has-dialog': item.dialogue }">
                    <span class="aidialog-shot-num">Klip #{{ item.shot }}</span>
                    <span class="aidialog-preview-text">{{ item.dialogue || '(hening/visual)' }}</span>
                  </div>
                </div>
              </div>
              <div v-else-if="importDialogueJson.trim() && !importDialogueParsed.length" class="aidialog-error">
                ⚠️ Gagal membaca format JSON. Pastikan output AI memiliki struktur:<br>
                <code>[{ "shot": 1, "dialogue": "..." }, ...]</code><br>
                Kutipan tidak ter-escape di dalam dialogue akan diperbaiki otomatis.
              </div>

              <!-- Aksi -->
              <div class="modal-box-foot">
                <button class="btn btn-sm btn-ghost" @click="showImportDialogueModal = false">Batal</button>
                <button
                  class="btn btn-sm btn-primary"
                  :disabled="!importDialogueParsed.length"
                  @click="applyImportedDialogue"
                >
                  <FileInput :size="12" /> Terapkan ke Storyboard
                </button>
              </div>
            </div>
          </div>

          <!-- Production Navigator -->
        </template>
      </div>

      <!-- ===== EXPORT PANEL ===== -->
      <div v-else class="content-panel">
        <div v-if="!sbs.length" class="step-empty" style="flex:1">
          <div class="empty-visual">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          </div>
          <div class="empty-title">{{ t('episode.prod.notReady') }}</div>
          <div class="empty-desc">{{ t('episode.export.notReadyDesc') }}</div>
          <button class="btn btn-primary" @click="panel = 'script'">{{ t('episode.export.gotoScript') }}</button>
        </div>
        <div v-else class="export-split">
          <div class="export-main">
            <!-- 上方:成片列表 -->
            <div class="export-section">
              <div class="export-section-head">
                <span class="export-section-title">{{ t('episode.export.filmList') }}</span>
                <span class="dim" style="font-size:11px">{{ t('episode.export.countN', { n: exportMerges.length }) }}</span>
                <button
                  :class="['btn btn-sm ml-auto export-done-btn', { on: exportDone }]"
                  :title="t('episode.export.markDoneTitle')"
                  @click="toggleExportDone"
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                  {{ exportDone ? t('episode.export.markedDone') : t('episode.export.markDone') }}
                </button>
                <button class="btn btn-sm" @click="loadExportMerges">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
                  {{ t('common.refresh') }}
                </button>
              </div>
              <div v-if="exportMerges.length" class="export-merge-strip">
                <div
                  v-for="m in exportMerges"
                  :key="m.id"
                  :class="['merge-card', m.status === 'completed' && m.merged_url && 'playable']"
                  :role="m.status === 'completed' && m.merged_url ? 'button' : undefined"
                  :tabindex="m.status === 'completed' && m.merged_url ? 0 : undefined"
                  @click="m.status === 'completed' && m.merged_url && (activeMerge = m)"
                  @keydown.enter.prevent="m.status === 'completed' && m.merged_url && (activeMerge = m)"
                >
                  <div class="merge-card-thumb">
                    <video
                      v-if="m.status === 'completed' && m.merged_url"
                      :src="'/' + m.merged_url"
                      :poster="posterOf('/' + m.merged_url) || undefined"
                      preload="none"
                      muted
                      playsinline
                      tabindex="-1"
                    />
                    <div v-else :class="['merge-card-pending', m.status === 'failed' && 'is-failed']" :title="m.status === 'failed' ? m.error_msg : null">
                      {{ m.status === 'failed' ? mapError(m.error_msg, { fallback: 'episode.export.mergeFailed' }) : t('episode.export.merging') }}
                      <div v-if="m.status === 'processing'" class="merge-progress" role="progressbar" :aria-label="t('episode.export.merging')">
                        <span />
                      </div>
                    </div>
                    <span v-if="m.status === 'completed' && m.merged_url" class="merge-card-play">
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="6 3 20 12 6 21 6 3"/></svg>
                    </span>
                  </div>
                  <div class="merge-card-meta">
                    <span class="mono">{{ formatHistoryTime(m.created_at) }}</span>
                    <span v-if="m.duration">· {{ m.duration }}s</span>
                    <a
                      v-if="m.status === 'completed' && m.merged_url"
                      :href="'/' + m.merged_url"
                      download
                      class="btn btn-sm"
                      @click.stop
                    >
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                      {{ t('common.download') }}
                    </a>
                  </div>
                </div>
              </div>
              <div v-else class="export-merge-empty">{{ t('episode.export.empty') }}</div>
            </div>

            <!-- 下方:镜头素材(可勾选) -->
            <div class="export-section export-section-grow">
              <div class="export-section-head">
                <span class="export-section-title">{{ t('episode.export.shotAssets') }}</span>
                <span class="dim" style="font-size:11px">{{ t('episode.export.shotStat', { done: shotVidCount, total: sbs.length, selected: exportSelectedReadyIds.length }) }}</span>
                <div class="ml-auto flex flex-wrap items-center gap-2">
                  <span v-if="audioMode === 'native'" class="text-xs">{{ t('audioIntegration.nativeExport') }}</span>
                  <label v-else class="flex items-center gap-1 text-xs" title="Utamakan video shot yang sudah di-mux dialog">
                    <input v-model="mergeAudioOpts.use_mixed_audio" type="checkbox" />
                    <span>Audio Shot</span>
                  </label>
                  <label v-if="audioMode !== 'native'" class="flex items-center gap-1 text-xs" title="Campurkan BGM episode">
                    <input v-model="mergeAudioOpts.include_bgm" type="checkbox" />
                    <span>BGM</span>
                  </label>
                  <label v-if="audioMasterStatus === 'locked'" class="flex items-center gap-1 text-xs">
                    <input v-model="mergeAudioOpts.include_subtitles" type="checkbox" />
                    {{ t('videoWorkspace.exportSubtitles') }}
                  </label>
                  <span class="tag mono">{{ exportTargetLabel }}</span>
                  <label class="flex items-center gap-1 text-xs">
                    <select v-model="mergeAudioOpts.fit_mode" class="input" aria-label="Mode bingkai ekspor">
                      <option value="cover">Penuh Layar (Crop {{ dramaAspectRatio === 'adaptive' ? 'Asli' : dramaAspectRatio }})</option>
                      <option value="contain">Muat Utuh (Letterbox)</option>
                    </select>
                  </label>
                  <label class="flex items-center gap-1 text-xs">
                    {{ t('videoWorkspace.exportFrameRate') }}
                    <select v-model.number="mergeAudioOpts.frame_rate" class="input">
                      <option :value="24">24 fps</option>
                      <option :value="60">60 fps</option>
                    </select>
                  </label>
                  <label v-if="audioMode !== 'native' && mergeAudioOpts.include_bgm && episodeHasBgm" class="flex items-center gap-1 text-xs">
                    <span>Volume BGM {{ Math.round(mergeAudioOpts.bgm_volume * 100) }}%</span>
                    <input v-model.number="mergeAudioOpts.bgm_volume" type="range" min="0" max="1" step="0.05" />
                  </label>
                  <label v-if="audioMode !== 'native'" class="flex items-center gap-1 text-xs" title="Turunkan volume BGM otomatis saat ada dialog">
                    <input v-model="mergeAudioOpts.auto_ducking" type="checkbox" />
                    <span>Auto-Ducking</span>
                  </label>
                  <button class="btn btn-sm" :disabled="!exportReadyIds.length" @click="toggleSelectAllExport">
                    {{ exportSelectedReadyIds.length === exportReadyIds.length && exportReadyIds.length ? t('episode.export.clearSelection') : t('episode.export.selectAllReady') }}
                  </button>
                  <button
                    class="btn btn-sm btn-primary"
                    :disabled="!exportSelectedReadyIds.length || exportMerging"
                    :aria-busy="exportMerging"
                    @click="doMerge(exportSelectedReadyIds)"
                  >
                    <Loader2 v-if="exportMerging" :size="13" class="merge-spinner" aria-hidden="true" />
                    <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>
                    {{ exportMerging ? t('episode.export.merging') : t('episode.export.mergeSelected', { n: exportSelectedReadyIds.length }) }}
                  </button>
                </div>
              </div>
              <div class="export-grid">
                <div
                  v-for="(sb, i) in sbs"
                  :key="sb.id"
                  :class="['exp-card', { selected: isExportSelected(sb.id), playable: exportVideoUrl(sb) }]"
                  :role="exportVideoUrl(sb) ? 'button' : undefined"
                  :tabindex="exportVideoUrl(sb) ? 0 : undefined"
                  @click="toggleExportSelect(sb)"
                  @keydown.enter.prevent="toggleExportSelect(sb)"
                >
                  <div class="exp-thumb">
                    <video
                      v-if="exportVideoUrl(sb)"
                      :src="videoSourceUrl(exportVideoUrl(sb))"
                      :poster="posterOf(videoSourceUrl(exportVideoUrl(sb))) || undefined"
                      preload="none"
                      muted
                      playsinline
                      tabindex="-1"
                    />
                    <div v-else class="exp-thumb-empty">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
                    </div>
                    <span class="exp-thumb-index">#{{ String(i+1).padStart(2,'0') }}</span>
                    <span v-if="sb.duration" class="exp-thumb-duration">{{ sb.duration }}s</span>
                    <span
                      v-if="exportVideoUrl(sb)"
                      class="exp-play"
                      :title="t('episode.export.previewShot')"
                      @click.stop="previewShot = sb"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="6 3 20 12 6 21 6 3"/></svg>
                    </span>
                    <span v-if="exportVideoUrl(sb)" :class="['exp-check', isExportSelected(sb.id) && 'on']">
                      <svg v-if="isExportSelected(sb.id)" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    </span>
                  </div>
                  <div class="exp-row-line">
                    <span class="truncate" style="flex:1;font-size:11px">{{ sb.description || sb.title || '—' }}</span>
                    <span :class="['dot', exportVideoUrl(sb) && 'ok']" />
                  </div>
                  <p v-if="sb.render_input_issues?.length" class="tag is-warning">{{ t('renderInputs.review') }}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ===== TASK DRAWER ===== -->
      <div v-if="taskDrawer" class="task-drawer-overlay" @click.self="closeTaskDrawer">
        <aside class="task-drawer" role="dialog" aria-modal="true" :aria-label="t('episode.tasks.title')">
          <header class="task-drawer-head">
            <div>
              <div class="video-task-title">{{ t('episode.tasks.title') }}</div>
              <div class="video-task-meta">{{ t('episode.tasks.meta', { n: genTaskRows.length }) }}</div>
            </div>
            <div class="task-drawer-head-actions">
              <button class="btn btn-sm" @click="loadGenTasks">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
                {{ t('common.refresh') }}
              </button>
              <button class="btn btn-sm" :disabled="resettingVideoTasks || !videoHistoryToReset.length" @click="resetVideoTaskHistory">
                {{ t('episode.tasks.reset') }}
              </button>
              <button class="btn btn-ghost btn-icon" @click="closeTaskDrawer"><X :size="14" /></button>
            </div>
          </header>
          <div class="video-task-metrics task-drawer-metrics">
            <span class="video-task-metric is-pending">{{ t('episode.vid.metricPending', { n: genTaskActiveCount }) }}</span>
            <span class="video-task-metric is-done">{{ t('episode.vid.metricDone', { n: genTaskDoneCount }) }}</span>
            <span class="video-task-metric is-failed">{{ t('episode.vid.metricFailed', { n: genTaskFailedCount }) }}</span>
          </div>
          <div v-if="!genTaskRows.length" class="step-empty task-drawer-empty">
            <div class="empty-visual">
              <ListTodo :size="32" />
            </div>
            <div class="empty-title">{{ t('episode.tasks.emptyTitle') }}</div>
            <div class="empty-desc">{{ t('episode.tasks.emptyDesc') }}</div>
          </div>
          <div v-else class="video-task-table task-drawer-body">
            <div
              v-for="row in genTaskRows"
              :key="row.key"
              :class="['video-task-row', 'gen-task-row', 'is-' + genTaskStateClass(row.status)]"
            >
              <div class="video-task-preview">
                <video
                  v-if="row.previewUrl && (row.kind === 'video' || row.kind === 'merge')"
                  :src="genTaskPreviewSrc(row.previewUrl)"
                  :poster="posterOf(genTaskPreviewSrc(row.previewUrl)) || undefined"
                  controls
                  preload="none"
                  playsinline
                />
                <img
                  v-else-if="row.previewUrl"
                  :src="thumbOf(genTaskPreviewSrc(row.previewUrl))"
                  :alt="row.targetLabel"
                  loading="lazy"
                  @error="thumbFallback($event, genTaskPreviewSrc(row.previewUrl))"
                  @click="openImageViewer(genTaskPreviewSrc(row.previewUrl), row.targetLabel)"
                />
                <div v-else class="video-task-empty">
                  <Loader2 v-if="genTaskStateClass(row.status) === 'pending'" :size="18" class="animate-spin" />
                  <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
                </div>
                <span class="video-task-index">{{ genTaskKindLabel(row.kind) }}</span>
              </div>
              <div class="video-task-main">
                <div class="video-task-line">
                  <strong class="video-task-name truncate">{{ row.targetLabel }}</strong>
                </div>
                <div class="video-task-meta-line">
                  <span class="video-task-loc truncate">{{ row.provider }}{{ row.model ? ' · ' + row.model : '' }}</span>
                  <template v-if="genTaskDuration(row)">
                    <span class="video-task-sep">·</span>
                    <span>{{ t('episode.tasks.duration', { dur: genTaskDuration(row) }) }}</span>
                  </template>
                  <span class="video-task-sep">·</span>
                  <span>#{{ row.id }}</span>
                </div>
                <div v-if="row.errorMsg" class="video-task-error" :title="row.errorMsg">
                  {{ mapError(row.errorMsg) }}
                  <div v-if="row.kind === 'video'" class="flex gap-2">
                    <button v-if="row.recoverable" class="btn btn-sm" @click.stop="recoverTask(row.id, row.storyboardId)">{{ t('episode.recovery.restore') }}</button>
                    <button class="btn btn-sm" @click.stop="copyTaskDiagnostics(row.id)">{{ t('episode.recovery.diagnostics') }}</button>
                  </div>
                  <div v-if="row.kind === 'video' && videoModerationHint(row.errorMsg)" class="video-task-error-hint">{{ videoModerationHint(row.errorMsg) }}</div>
                </div>
              </div>
              <span :class="['video-task-status', 'is-' + genTaskStateClass(row.status)]">
                <span :class="['dot', genTaskStateClass(row.status) === 'done' && 'ok', genTaskStateClass(row.status) === 'pending' && 'pending']" />
                {{ genTaskStatusLabel(row.status) }}
              </span>
            </div>
          </div>
        </aside>
      </div>

      <div v-if="assetDetail.open && assetDetail.item" class="overlay asset-detail-overlay" @click.self="closeAssetDetail">
        <section
          class="dialog asset-detail-dialog"
          role="dialog"
          aria-modal="true"
          :aria-label="t('episode.asset.detailTitle', { type: assetTypeLabel(assetDetail.type) })"
        >
          <header class="dialog-head asset-detail-head">
            <div class="asset-detail-title-block">
              <span class="asset-detail-kicker">{{ assetTypeLabel(assetDetail.type) }}</span>
              <h2 class="asset-detail-title">{{ assetDetailTitle(assetDetail) }}</h2>
            </div>
            <div class="asset-detail-head-actions">
              <span class="tag" v-if="assetDetail.type === 'character'">{{ assetDetail.item.role || t('common.role') }}</span>
              <span class="tag" v-else-if="assetDetail.type === 'prop'">{{ assetDetail.item.type || t('common.prop') }}</span>
              <span class="tag" v-else>{{ assetDetail.item.time || t('episode.asset.noTime') }}</span>
              <button class="btn btn-ghost btn-icon" @click="closeAssetDetail">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
          </header>

          <div class="dialog-body asset-detail-body">
            <div class="asset-detail-shell">
              <aside class="asset-detail-preview-panel">
                <div class="asset-detail-section-title">
                  <span>{{ t('episode.asset.visualPreview') }}</span>
                  <span :class="['asset-detail-state', assetImageSrc(assetDetail.item) ? 'is-ready' : '']">
                    {{ assetImageSrc(assetDetail.item) ? t('episode.asset.ready') : t('episode.asset.todo') }}
                  </span>
                </div>

                <button
                  type="button"
                  class="asset-detail-media-frame"
                  :disabled="!assetImageSrc(assetDetail.item)"
                  @click.stop="openImageViewer(assetImageSrc(assetDetail.item), assetDetailImageTitle(assetDetail))"
                >
                  <img
                    v-if="assetImageSrc(assetDetail.item)"
                    :src="thumbOf(assetImageSrc(assetDetail.item))"
                    class="previewable-image"
                    @error="thumbFallback($event, assetImageSrc(assetDetail.item))"
                  />
                  <span v-else class="asset-detail-media-empty">
                    <svg v-if="assetDetail.type === 'character'" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                    <svg v-else-if="assetDetail.type === 'prop'" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
                    <svg v-else width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                  </span>
                </button>

                <div class="asset-detail-meta-row">
                  <div class="asset-detail-meta-item">
                    <span>{{ t('episode.asset.kindLabel') }}</span>
                    <strong>{{ assetDetail.type === 'character' ? t('episode.asset.charPortrait') : assetDetail.type === 'prop' ? t('common.prop') : t('episode.asset.sceneImage') }}</strong>
                  </div>
                  <div class="asset-detail-meta-item">
                    <span>{{ assetDetail.type === 'character' ? t('episode.asset.roleLabel') : assetDetail.type === 'prop' ? t('episode.asset.propTypeLabel') : t('episode.asset.timeLabel') }}</span>
                    <strong>{{ assetDetail.type === 'character' ? (assetDetail.item.role || t('common.role')) : assetDetail.type === 'prop' ? (assetDetail.item.type || t('common.prop')) : (assetDetail.item.time || t('episode.asset.noTime')) }}</strong>
                  </div>
                </div>
                <CharacterVoice v-if="assetDetail.type === 'character'" :key="assetDetail.item.id" :character="assetDetail.item" @updated="updateCharacterVoice" />
              </aside>

              <section class="asset-detail-editor-panel">
                <div class="asset-detail-section-title">
                  <span>{{ t('episode.asset.editInfo') }}</span>
                  <span class="dim">{{ assetDetail.type === 'character' ? t('episode.asset.editHintChar') : assetDetail.type === 'prop' ? t('episode.asset.editHintProp') : t('episode.asset.editHintScene') }}</span>
                </div>

                <div v-if="assetDetail.type === 'prop'" class="asset-detail-edit-grid asset-detail-edit-grid--prop">
                  <label class="asset-detail-edit-field">
                    <span>{{ t('episode.asset.appearanceOfObject') }}</span>
                    <textarea
                      v-model="assetDetailDraft.description"
                      class="textarea asset-detail-textarea"
                      rows="6"
                      :placeholder="t('episode.asset.appearancePlaceholder')"
                    />
                  </label>
                </div>

                <div v-else :class="['asset-detail-edit-grid', `asset-detail-edit-grid--${assetDetail.type}`]">
                  <label v-if="assetDetail.type === 'character'" class="asset-detail-edit-field">
                    <span>{{ t('episode.asset.appearanceField') }}</span>
                    <textarea
                      v-model="assetDetailDraft.appearance"
                      class="textarea asset-detail-textarea"
                      rows="6"
                      :placeholder="t('episode.asset.appearanceFieldPlaceholder')"
                    />
                  </label>
                  <label v-if="assetDetail.type === 'character'" class="asset-detail-edit-field">
                    <span>{{ t('episode.asset.stylingField') }}</span>
                    <textarea
                      v-model="assetDetailDraft.styling"
                      class="textarea asset-detail-textarea"
                      rows="6"
                      :placeholder="t('episode.asset.stylingFieldPlaceholder')"
                    />
                  </label>
                  <label v-if="assetDetail.type === 'scene'" class="asset-detail-edit-field">
                    <span>{{ t('episode.asset.sceneDescField') }}</span>
                    <textarea
                      v-model="assetDetailDraft.prompt"
                      class="textarea asset-detail-textarea"
                      rows="5"
                      :placeholder="t('episode.asset.sceneDescPlaceholder')"
                    />
                  </label>
                  <label v-if="assetDetail.type === 'scene'" class="asset-detail-edit-field">
                    <span>{{ t('episode.asset.sceneLightField') }}</span>
                    <textarea
                      v-model="assetDetailDraft.lighting"
                      class="textarea asset-detail-textarea"
                      rows="5"
                      :placeholder="t('episode.asset.sceneLightPlaceholder')"
                    />
                  </label>
                </div>

              </section>
            </div>

            <section class="asset-detail-prompt-panel">
              <div class="asset-detail-section-title">
                <span>{{ assetDetail.type === 'character' ? t('episode.asset.finalPromptTurnaround') : assetDetail.type === 'scene' ? t('episode.asset.finalPromptFixed') : t('episode.asset.finalPromptWhiteBg') }}</span>
                <div class="asset-detail-prompt-head-actions">
                  <button
                    class="btn btn-sm"
                    :disabled="isGeneratingPrompt(assetDetail.type, assetDetail.item.id) || isAssetImagePending(assetDetail.type, assetDetail.item.id)"
                    @click="genAssetFinalPrompt"
                  >
                    <Loader2 v-if="isGeneratingPrompt(assetDetail.type, assetDetail.item.id)" :size="11" class="animate-spin" />
                    {{ isGeneratingPrompt(assetDetail.type, assetDetail.item.id) ? t('episode.asset.generating') : (assetFinalPrompt ? t('episode.asset.regenPrompt') : t('episode.asset.genPrompt')) }}
                  </button>
                  <span :class="['asset-detail-state', assetFinalPrompt && 'is-ready']">
                    {{ assetFinalPrompt ? t('episode.asset.ready') : t('episode.asset.todo') }}
                  </span>
                  <button
                    v-if="assetPromptDraft"
                    class="btn btn-ghost btn-sm asset-detail-copy-btn"
                    @click="copyAssetFinalPrompt"
                  >
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                    {{ t('common.copy') }}
                  </button>
                </div>
              </div>
              <details v-if="assetDetail.type === 'character'" class="character-sheet-example">
                <summary>{{ t('episode.asset.characterSheetExample') }}</summary>
                <div class="character-sheet-panels">
                  <span>{{ t('episode.asset.characterSheetBody') }}</span>
                  <span>{{ t('episode.asset.characterSheetNeutral') }}</span>
                  <span>{{ t('episode.asset.characterSheetSmile') }}</span>
                  <span>{{ t('episode.asset.characterSheetAngry') }}</span>
                  <span>{{ t('episode.asset.characterSheetSad') }}</span>
                </div>
                <p class="asset-detail-prompt-hint">{{ t('episode.asset.characterSheetHint') }}</p>
                <button class="btn btn-sm" :disabled="!characterSheetDesign" @click="applyCharacterSheetPrompt">
                  {{ t('episode.asset.characterSheetApply') }}
                </button>
              </details>
              <textarea
                :value="assetPromptDraft"
                @input="onAssetPromptInput"
                class="textarea asset-detail-prompt-textarea"
                rows="5"
                :placeholder="assetDetail.type === 'character'
                  ? t('episode.asset.promptPlaceholderChar')
                  : assetDetail.type === 'scene'
                    ? t('episode.asset.promptPlaceholderScene')
                    : t('episode.asset.promptPlaceholderProp')"
              />
              <p class="asset-detail-prompt-hint">
                {{ assetDetail.type === 'character'
                  ? t('episode.asset.promptHintChar')
                  : assetDetail.type === 'scene'
                    ? t('episode.asset.promptHintScene')
                    : t('episode.asset.promptHintProp') }}
              </p>
            </section>
          </div>

          <footer class="dialog-foot asset-detail-foot">
            <div class="asset-detail-secondary-actions">
              <button class="btn btn-danger" @click="askDeleteAsset(assetDetail.type, assetDetail.item)">{{ t('common.delete') }}</button>
              <button class="btn" @click="closeAssetDetail">{{ t('common.close') }}</button>
            </div>
            <div class="asset-detail-primary-actions">
              <button
                class="btn"
                :disabled="isUploadingAsset(assetDetail.type, assetDetail.item.id)"
                @click="uploadAssetImage(assetDetail.type, assetDetail.item)"
              >
                <Loader2 v-if="isUploadingAsset(assetDetail.type, assetDetail.item.id)" :size="11" class="animate-spin" />
                <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                {{ t('episode.asset.uploadImage') }}
              </button>
              <button
                v-if="assetDetail.type === 'character'"
                class="btn"
                :disabled="isPendingCharImage(assetDetail.item.id)"
                @click="genCharImg(assetDetail.item.id)"
              >
                {{ assetImageSrc(assetDetail.item) ? t('episode.asset.regenPortrait') : (isPendingCharImage(assetDetail.item.id) ? t('episode.asset.generating') : t('episode.asset.genPortrait')) }}
              </button>
              <button
                v-else-if="assetDetail.type === 'scene'"
                class="btn"
                :disabled="isPendingSceneImage(assetDetail.item.id)"
                @click="genSceneImg(assetDetail.item.id)"
              >
                {{ assetImageSrc(assetDetail.item) ? t('episode.asset.regenScene') : (isPendingSceneImage(assetDetail.item.id) ? t('episode.asset.generating') : t('episode.asset.genScene')) }}
              </button>
              <button
                v-else-if="assetDetail.type === 'prop'"
                class="btn"
                :disabled="isPendingPropImage(assetDetail.item.id)"
                @click="genPropImg(assetDetail.item.id)"
              >
                {{ assetImageSrc(assetDetail.item) ? t('episode.asset.regenProp') : (isPendingPropImage(assetDetail.item.id) ? t('episode.asset.generating') : t('episode.asset.genProp')) }}
              </button>
              <button class="btn btn-primary" :disabled="savingAssetDetail" @click="saveAssetDetail">
                <Loader2 v-if="savingAssetDetail" :size="12" class="animate-spin" />
                {{ t('episode.asset.saveChanges') }}
              </button>
            </div>
          </footer>
        </section>
      </div>

      <div v-if="imageViewer.open && imageViewer.src" class="overlay image-viewer-overlay" @click.self="closeImageViewer">
        <div class="dialog image-viewer-dialog">
          <div class="image-viewer-head">
            <div class="image-viewer-title">{{ imageViewer.title || t('episode.viewer.imagePreview') }}</div>
            <button class="btn btn-ghost btn-icon" @click="closeImageViewer">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <div class="image-viewer-body">
            <img :src="imageViewer.src" :alt="imageViewer.title || t('episode.viewer.imagePreview')" class="image-viewer-img" />
          </div>
        </div>
      </div>

      <div v-if="previewShot" class="overlay image-viewer-overlay" @click.self="previewShot = null">
        <div :class="['dialog', 'image-viewer-dialog', 'merge-viewer-dialog', { 'is-portrait': isPortraitDrama }]">
          <div class="image-viewer-head">
            <div class="image-viewer-title">{{ t('episode.export.shotPreview', { n: shotNumberOf(previewShot) }) }}</div>
            <span v-if="previewShot.duration" class="dim" style="font-size:11px">{{ previewShot.duration }}s</span>
            <a :href="videoSourceUrl(exportVideoUrl(previewShot))" download class="btn btn-sm" style="margin-left:auto">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              {{ t('common.download') }}
            </a>
            <button class="btn btn-ghost btn-icon" @click="previewShot = null">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <div class="merge-viewer-body">
            <video
              :key="previewShot.id"
              :src="videoSourceUrl(exportVideoUrl(previewShot))"
              controls
              autoplay
              playsinline
              class="merge-viewer-video"
            />
          </div>
        </div>
      </div>

      <div v-if="activeMerge" class="overlay image-viewer-overlay" @click.self="activeMerge = null">
        <div :class="['dialog', 'image-viewer-dialog', 'merge-viewer-dialog', { 'is-portrait': isPortraitDrama }]">
          <div class="image-viewer-head">
            <div class="image-viewer-title">{{ t('episode.viewer.filmPreview') }}</div>
            <span class="dim" style="font-size:11px">{{ formatHistoryTime(activeMerge.created_at) }}<template v-if="activeMerge.duration"> · {{ activeMerge.duration }}s</template></span>
            <a :href="'/' + activeMerge.merged_url" download class="btn btn-sm" style="margin-left:auto">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              {{ t('episode.viewer.downloadFilm') }}
            </a>
            <button class="btn btn-ghost btn-icon" @click="activeMerge = null">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <div class="merge-viewer-body">
            <video
              :key="activeMerge.id"
              :src="'/' + activeMerge.merged_url"
              controls
              autoplay
              playsinline
              class="merge-viewer-video"
            />
          </div>
        </div>
      </div>

      <div v-if="assetCreate.open" class="overlay" @click.self="assetCreate.open = false">
        <div class="dialog asset-create-dialog">
          <header class="dialog-head">
            <h2 class="dialog-title">{{ t('episode.create.title', { type: assetCreateTypeLabel }) }}</h2>
            <button class="btn btn-ghost btn-icon" @click="assetCreate.open = false">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </header>
          <div class="dialog-body asset-create-body">
            <template v-if="assetCreate.type === 'character'">
              <label class="field"><span class="field-label">{{ t('episode.create.name') }}</span><input v-model="assetCreateDraft.name" class="input" :placeholder="t('episode.create.namePlaceholderChar')" /></label>
              <label class="field"><span class="field-label">{{ t('episode.create.roleField') }}</span><input v-model="assetCreateDraft.role" class="input" :placeholder="t('episode.create.rolePlaceholder')" /></label>
              <label class="field"><span class="field-label">{{ t('episode.asset.appearanceField') }}</span><textarea v-model="assetCreateDraft.appearance" class="textarea" rows="3" :placeholder="t('episode.create.appearancePlaceholder')" /></label>
              <label class="field"><span class="field-label">{{ t('episode.asset.stylingField') }}</span><textarea v-model="assetCreateDraft.styling" class="textarea" rows="2" :placeholder="t('episode.create.stylingPlaceholder')" /></label>
            </template>
            <template v-else-if="assetCreate.type === 'scene'">
              <label class="field"><span class="field-label">{{ t('episode.create.location') }}</span><input v-model="assetCreateDraft.location" class="input" :placeholder="t('episode.create.locationPlaceholder')" /></label>
              <label class="field"><span class="field-label">{{ t('episode.create.time') }}</span><input v-model="assetCreateDraft.time" class="input" :placeholder="t('episode.create.timePlaceholder')" /></label>
              <label class="field"><span class="field-label">{{ t('episode.asset.sceneDescField') }}</span><textarea v-model="assetCreateDraft.prompt" class="textarea" rows="3" :placeholder="t('episode.create.sceneDescPlaceholder')" /></label>
              <label class="field"><span class="field-label">{{ t('episode.asset.sceneLightField') }}</span><input v-model="assetCreateDraft.lighting" class="input" :placeholder="t('episode.create.lightPlaceholder')" /></label>
            </template>
            <template v-else>
              <label class="field"><span class="field-label">{{ t('episode.create.name') }}</span><input v-model="assetCreateDraft.name" class="input" :placeholder="t('episode.create.namePlaceholderProp')" /></label>
              <label class="field"><span class="field-label">{{ t('episode.create.typeField') }}</span><input v-model="assetCreateDraft.type" class="input" :placeholder="t('episode.create.typePlaceholder')" /></label>
              <label class="field"><span class="field-label">{{ t('episode.asset.appearanceOfObject') }}</span><textarea v-model="assetCreateDraft.description" class="textarea" rows="3" :placeholder="t('episode.create.appearanceOnlyPlaceholder')" /></label>
            </template>
          </div>
          <footer class="dialog-foot">
            <button class="btn" @click="assetCreate.open = false">{{ t('common.cancel') }}</button>
            <button class="btn btn-primary" :disabled="assetCreate.saving" @click="saveAssetCreate">
              <Loader2 v-if="assetCreate.saving" :size="12" class="animate-spin" />
              {{ t('common.add') }}
            </button>
          </footer>
        </div>
      </div>

      <div v-if="batchVideoConfirm.open" class="overlay" @click.self="batchVideoConfirm.open = false">
        <div class="dialog batch-video-dialog">
          <header class="dialog-head">
            <h2 class="dialog-title">{{ t(batchVideoConfirm.prompts ? 'episode.sb.batchPrompts' : 'episode.vid.batchVideos') }}</h2>
            <button class="btn btn-ghost btn-icon" @click="batchVideoConfirm.open = false">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </header>
          <div class="dialog-body batch-video-body">
            <div class="flex gap-1">
              <button class="btn btn-xs" @click="selectBatchVideoShots()">{{ t('episode.sb.selectAll') }}</button>
              <button v-if="!batchVideoConfirm.prompts" class="btn btn-xs" @click="selectBatchVideoShots(true)">{{ t('episode.vid.selectMissing') }}</button>
              <button class="btn btn-xs" @click="selectedVideoSbIds = []">{{ t('episode.sb.clear') }}</button>
            </div>
            <div class="batch-video-shots">
              <label v-for="shot in batchVideoConfirm.shots" :key="shot.id" class="batch-video-shot">
                <input v-model="selectedVideoSbIds" type="checkbox" :value="shot.id" :disabled="!batchVideoEligibleIds.has(shot.id)" />
                <span>{{ t('episode.tasks.sbN', { n: shot.storyboard_number ?? shot.storyboardNumber ?? shot.id }) }}<template v-if="shot.title"> · {{ shot.title }}</template></span>
                <span v-if="!batchVideoConfirm.prompts && isPendingVideo(shot.id)" class="dim">{{ videoTaskStatusLabel(shot) }}</span>
                <span v-else-if="!batchVideoConfirm.prompts && needsShotDialogueAudio(shot)" class="dim">{{ t('episode.vid.needDialogueAudio') }}</span>
                <span v-else-if="!batchVideoEligibleIds.has(shot.id)" class="dim">{{ t('episode.vid.needRefOrPrompt') }}</span>
                <span v-else-if="!batchVideoConfirm.prompts && hasVid(shot)" class="dim">{{ t('episode.status.done') }}</span>
              </label>
            </div>
            <template v-if="!batchVideoConfirm.prompts">
              <p v-if="!batchVideoTargets.length" class="batch-video-note" role="status">{{ t('episode.vid.batchChooseShots') }}</p>
              <div class="batch-video-row"><span>{{ t('episode.vid.confirmShots') }}</span><strong>{{ t('episode.vid.confirmShotsValue', { n: batchVideoTargets.length }) }}</strong></div>
              <div class="batch-video-row"><span>{{ t('episode.vid.confirmTotal') }}</span><strong>{{ t('episode.vid.confirmApprox', { n: batchVideoTotalDuration }) }}</strong></div>
              <div class="batch-video-row"><span>{{ t('episode.vid.confirmModel') }}</span><strong>{{ effectiveVideoModelLabel || t('episode.vid.defaultModel') }}</strong></div>
              <div class="batch-video-row"><span>{{ t('episode.vid.confirmResolution') }}</span><strong>{{ episodeResolutionLabel }}</strong></div>
              <p class="batch-video-note">{{ t('episode.vid.confirmNote') }}</p>
            </template>
          </div>
          <footer class="dialog-foot">
            <button class="btn" @click="batchVideoConfirm.open = false">{{ t('common.cancel') }}</button>
            <button class="btn btn-primary" :disabled="!batchVideoTargets.length" @click="confirmBatchVideos">{{ t('episode.vid.confirmStart', { n: batchVideoTargets.length }) }}</button>
          </footer>
        </div>
      </div>

      <ConfirmDialog
        :open="assetDelete.open"
        :title="t('episode.delete.title', { type: assetDeleteTypeLabel })"
        :message="t('episode.delete.message', { type: assetDeleteTypeLabel, name: assetDeleteName })"
        :loading="assetDelete.loading"
        @confirm="confirmDeleteAsset"
        @cancel="assetDelete.open = false"
      />

      <VastGpuConfirmDialog
        :open="vastConfirmOpen"
        :loading="vastConfirmLoading"
        :offer="vastConfirmOffer"
        :gpu-choices="vastGpuChoices"
        :credit="vastConfirmCredit"
        @confirm="onVastConfirm"
        @cancel="onVastCancel"
      />

      <AiChatPromptModal
        :audio-mode="audioMode"
        :image-briefs="imageBriefs"
        :image-style="drama?.style_preset || drama?.style || 'Cinematic'"
        :image-ratio="dramaAspectRatio"
        :open="showPromptModal"
        :default-type="promptModalType"
        :video-language="videoLanguages[outputLanguage]"
        :raw-content="localRaw"
        :script-content="localScript"
        :characters="chars"
        :scenes="scenes"
        :props-list="propItems"
        @close="showPromptModal = false"
      />

      <AssetImportModal
        :open="showImportModal"
        :episode-id="epId"
        :target="importModalTarget"
        @close="showImportModal = false"
        @imported="onAssetsImported"
      />

      <StoryboardImportModal
        :open="showStoryboardImportModal"
        :episode-id="epId"
        @close="showStoryboardImportModal = false"
        @imported="onStoryboardsImported"
      />

      <StoryboardPdfExportModal
        :open="showPdfExportModal"
        :drama-title="drama?.title || ''"
        :episode-number="episodeNumber"
        :episode-title="episode?.title || ''"
        :drama-aspect-ratio="dramaAspectRatio"
        :drama-style-name="drama?.style_preset || drama?.style || 'Cinematic'"
        :video-model-name="effectiveVideoModelLabel"
        :audio-mode="audioMode"
        :content-language="outputLanguage"
        :storyboards="sbs"
        :scenes-list="scenes"
        :props-list="propItems"
        @close="showPdfExportModal = false"
      />

      <KeyframePdfExportModal
        :open="showKeyframePdfModal"
        :drama-title="drama?.title || ''"
        :episode-number="episodeNumber"
        :episode-title="episode?.title || ''"
        :drama-aspect-ratio="dramaAspectRatio"
        :drama-style-name="drama?.style_preset || drama?.style || 'Cinematic'"
        :storyboards="sbs"
        :characters-list="visualChars"
        :scenes-list="scenes"
        :props-list="propItems"
        :selected-shot-id="selectedSb?.id || null"
        :keyframe-from-character="keyframeFromCharacter"
        @close="showKeyframePdfModal = false"
      />

      <KeyframeImportModal
        :open="showKeyframeImportModal"
        :episode-id="epId"
        :episode-number="episodeNumber"
        :drama-aspect-ratio="dramaAspectRatio"
        :storyboards="sbs"
        @close="showKeyframeImportModal = false"
        @saved="refresh"
      />

      <AudioPdfExportModal
        :open="showAudioPdfModal"
        :drama-title="drama?.title"
        :episode-number="episodeNumber"
        :characters-list="chars"
        :storyboards="sbs"
        @close="showAudioPdfModal = false"
      />

      <AudioProductionModal
        :open="showAudioModal"
        :characters-list="chars"
        :storyboards="sbs"
        @close="showAudioModal = false"
      />

      <EpisodeAnchorModal
        :open="showAnchorModal"
        :episode-number="episodeNumber"
        :storyboards="sbs"
        :media-url="videoSourceUrl"
        @close="showAnchorModal = false"
      />

      <ExternalVideoImportModal
        :open="showExtVideoModal"
        :episode-number="episodeNumber"
        :storyboards="sbs"
        @close="showExtVideoModal = false"
        @applied="refresh"
      />

      <AudioImportModal
        :open="showAudioBatchModal"
        :storyboards="sbs"
        :episode-id="epId"
        :episode-number="episodeNumber"
        @close="showAudioBatchModal = false"
        @applied="refresh"
      />
    </main>
    </div>

    <!-- Dedicated Mobile Studio Bottom Stage Navigation -->
    <nav class="mobile-studio-nav" :aria-label="t('episode.stage.workbench')">
      <button
        type="button"
        :class="['mobile-studio-tab', { active: panel === 'script', done: mainStageDone('script') }]"
        @click="goMainStage('script')"
      >
        <FileText :size="18" />
        <span>{{ t('episode.stage.script') }}</span>
        <i v-if="mainStageDone('script')" class="mobile-tab-dot" />
      </button>
      <button
        type="button"
        :class="['mobile-studio-tab', { active: panel === 'production' && prodTab === 'audio', done: mainStageDone('audio') }]"
        @click="goSubStep('prod:audio')"
      >
        <Volume2 :size="18" />
        <span>{{ audioStageName }}</span>
        <i v-if="mainStageDone('audio')" class="mobile-tab-dot" />
      </button>
      <button
        type="button"
        :class="['mobile-studio-tab', { active: activeMainStage === 'assets' || activeMainStage === 'keyframes', done: mainStageDone('assets') && mainStageDone('keyframes') }]"
        @click="goMainStage(prodTab === 'keyframes' ? 'keyframes' : 'assets')"
      >
        <FolderKanban :size="18" />
        <span>{{ t('episode.stage.production') }}</span>
        <i v-if="mainStageDone('assets') && mainStageDone('keyframes')" class="mobile-tab-dot" />
      </button>
      <button
        type="button"
        :class="['mobile-studio-tab', { active: activeMainStage === 'videos', done: mainStageDone('videos') }]"
        :aria-label="t('episode.stage.videos')"
        @click="goMainStage('videos')"
      >
        <Clapperboard :size="18" />
        <span>{{ t('common.serviceType.video') }}</span>
        <i v-if="mainStageDone('videos')" class="mobile-tab-dot" />
      </button>
      <button
        type="button"
        :class="['mobile-studio-tab', { active: panel === 'export', done: mainStageDone('export') }]"
        @click="goMainStage('export')"
      >
        <Download :size="18" />
        <span>{{ t('episode.stage.export') }}</span>
        <i v-if="mainStageDone('export')" class="mobile-tab-dot" />
      </button>
    </nav>

    <LanAccessModal :open="showLanModal" @close="showLanModal = false" />
  </div>
</template>

<script setup>
import { startAiFeedback, waitForAiTask, reportAiTask } from '~/composables/useAiFeedback'
import { toast } from 'vue-sonner'
import { useI18n } from 'vue-i18n'
import {
  Users, FileText, FolderKanban, Clapperboard, Download, Loader2,
  Plus, X, ListTodo, CircleHelp, Sparkles, Film, Printer, Anchor, Volume2,
  Copy, Mic, Music, Upload, Trash2, Check, UploadCloud, FolderUp, Layers,
  FileInput, RotateCcw, ChevronDown, Image as ImageIcon, SlidersHorizontal, Smartphone,
} from 'lucide-vue-next'
import { ApiError, api, dramaAPI, episodeAPI, storyboardAPI, characterAPI, sceneAPI, propAPI, taskAPI, mergeAPI, aiConfigAPI, uploadAPI, settingsAPI, blenderAPI, agentModeAPI } from '~/composables/useApi'
import { startTour, autoTour } from '~/composables/useTour'
import { useAgent } from '~/composables/useAgent'
import { resolveTextModelSelection } from '~/utils/text-model-selection'
import { writeClipboardText } from '~/utils/clipboard'
import { toastError, mapError, MODERATION_RE } from '~/composables/useToast'
import LocaleSwitcher from '~/components/LocaleSwitcher.vue'
import ConfirmDialog from '~/components/ConfirmDialog.vue'
import VastGpuConfirmDialog from '~/components/VastGpuConfirmDialog.vue'
import ShotKeyframePanel from '~/components/ShotKeyframePanel.vue'
import ShotKeyframeContext from '~/components/ShotKeyframeContext.vue'
import EpisodeReviewPanel from '~/components/EpisodeReviewPanel.vue'
import ShotReviewPanel from '~/components/ShotReviewPanel.vue'
import ShotDialogueTiming from '~/components/ShotDialogueTiming.vue'
import { characterFaceReference, planShotVideoReferences, remapShotReferenceNumbers } from '~/utils/shot-video-references.mjs'
import VastPodPanel from '~/components/VastPodPanel.vue'
import AiChatPromptModal from '~/components/AiChatPromptModal.vue'
import AssetImportModal from '~/components/AssetImportModal.vue'
import StoryboardImportModal from '~/components/StoryboardImportModal.vue'
import StoryboardPdfExportModal from '~/components/StoryboardPdfExportModal.vue'
import KeyframePdfExportModal from '~/components/KeyframePdfExportModal.vue'
import KeyframeImportModal from '~/components/KeyframeImportModal.vue'
import AudioPdfExportModal from '~/components/AudioPdfExportModal.vue'
import AudioProductionModal from '~/components/AudioProductionModal.vue'
import EpisodeAnchorModal from '~/components/EpisodeAnchorModal.vue'
import ExternalVideoImportModal from '~/components/ExternalVideoImportModal.vue'
import ShotPostprocess from '~/components/ShotPostprocess.vue'
import ShotLipSyncReview from '~/components/ShotLipSyncReview.vue'
import AudioImportModal from '~/components/AudioImportModal.vue'
import AudioVoiceSettings from '~/components/AudioVoiceSettings.vue'
import LanAccessModal from '~/components/LanAccessModal.vue'
import { writerBrief } from '../../../../shared/writer-id.mjs'
import { nativeTimeline } from '../../../../shared/native-scene.mjs'
import { isNoMusicCue, nativeAudioPrompt, parseDialogueSpeaker, supportsNativeAudio } from '../../../../shared/video-audio.mjs'
import { keyframeCamera, speakersFirst } from '../../../../shared/camera-framing.mjs'
import { isNarratorCharacter, matchShotAssetMentions, selectShotReferences } from '../../../../shared/shot-reference-selection.mjs'

definePageMeta({ layout: 'studio' })

const { t, locale } = useI18n()
const { $renderNotifications } = useNuxtApp()

function trackRenderNotification(taskId, storyboardId) {
  const shot = sbs.value.find(item => item.id === storyboardId)
  const number = shot?.storyboard_number ?? shot?.storyboardNumber ?? storyboardId
  const label = t('episode.tasks.sbN', { n: number })
  $renderNotifications?.track(taskId, {
    title: t('episode.vid.genDone'),
    body: shot?.title ? `${label} · ${shot.title}` : label,
  })
}

const route = useRoute()
const dramaId = Number(route.params.id)
const episodeNumber = Number(route.params.episodeNumber)

const drama = ref(null), episode = ref(null), chars = ref([]), scenes = ref([]), propItems = ref([]), sbs = ref([])
const audioMode = computed(() => episode.value?.audio_mode || episode.value?.audioMode || 'separate')
const audioModeSaving = ref(false)
const audioModeError = ref('')
const audioBusy = ref(false)
const audioMasterStatus = ref(null)
const sceneTimeline = computed(() => audioMode.value === 'native' ? nativeTimeline(sbs.value) : [])
const audioStageName = computed(() => audioMode.value === 'native' ? t('audioIntegration.timeline') : t('episode.prod.audio'))
const multishotSubmitting = ref(false)
const multishotRevision = ref(0)
const multishotOpeningRevision = ref(0)
const generatingAudioId = ref(null)
const stopAudioBatch = ref(false)
const audioProgress = reactive({ done: 0, total: 0 })
const dialogueShots = computed(() => sbs.value.filter(sb => (sb.dialogue || '').trim()))
const missingDialogueShots = computed(() => dialogueShots.value.filter(sb => !sb.audio_url && !sb.audioUrl))
async function saveNativeScene(sb, event) {
  if (audioMode.value !== 'native' || audioModeSaving.value) return
  const form = new FormData(event.currentTarget)
  const duration = Number(form.get('duration'))
  const dialogue = String(form.get('dialogue') || '').trim()
  if (!Number.isSafeInteger(duration) || duration < 1) return
  audioModeSaving.value = true
  try {
    await storyboardAPI.update(sb.id, { duration, dialogue })
    Object.assign(sb, { duration, dialogue })
    toast.success(t('audioIntegration.sceneSaved'))
  } catch (error) { toast.error(error.message) }
  finally { audioModeSaving.value = false }
}
async function saveAudioMode(event) {
  const select = event.currentTarget
  const mode = select.value
  if (audioBusy.value || audioModeSaving.value || !episode.value?.id ||
      (mode === 'native' && !selectedVideoSupportsNativeAudio.value)) {
    select.value = audioMode.value
    return
  }
  audioModeError.value = ''
  audioModeSaving.value = true
  try {
    await episodeAPI.update(episode.value.id, { audio_mode: mode })
    episode.value.audio_mode = mode
    toast.success(t('audioIntegration.audioChanged'))
  } catch (error) {
    select.value = audioMode.value
    audioModeError.value = error.message
    toast.error(error.message)
  }
  finally { audioModeSaving.value = false }
}
async function renderShotAudio(sb, replace = false) {
  generatingAudioId.value = sb.id
  const result = await storyboardAPI.generateAudio(sb.id, replace)
  Object.assign(sb, result)
  if (result.audio_duration > 15) toast(t('audioIntegration.longAudio'))
  if (result.has_existing_video) toast(t('audioIntegration.oldVideo'))
  audioProgress.done++
}
async function generateOneAudio(sb) {
  if (audioBusy.value || audioMode.value === 'native') return
  const replace = !!(sb.audio_url || sb.audioUrl)
  if (replace && !window.confirm(t('audioIntegration.confirmReplace'))) return
  audioBusy.value = true
  audioProgress.done = 0; audioProgress.total = 1
  const feedback = startAiFeedback('dialogue')
  try {
    await renderShotAudio(sb, replace)
    feedback.success()
    await refresh()
  } catch (error) { feedback.failure(error) }
  finally { audioBusy.value = false; generatingAudioId.value = null }
}
async function generateMissingAudio() {
  if (audioBusy.value || audioMode.value === 'native') return
  const shots = [...missingDialogueShots.value]
  if (!shots.length) return toast(t('audioIntegration.noMissing'))
  audioBusy.value = true; stopAudioBatch.value = false
  audioProgress.done = 0; audioProgress.total = shots.length
  try {
    if (!(await settingsAPI.elevenLabs()).configured) throw new Error(t('audioIntegration.needKey'))
    // Validate the whole queue before the first paid request.
    for (const sb of shots) {
      try { await storyboardAPI.audioPlan(sb.id) }
      catch (error) { throw new Error(`Shot #${sb.storyboard_number || sb.storyboardNumber}: ${error.message}`) }
    }
    if (!window.confirm(t('audioIntegration.confirmBatch', { n: shots.length }))) return
    for (const sb of shots) {
      if (stopAudioBatch.value) break
      await renderShotAudio(sb)
    }
    toast.success(t('audioIntegration.batchResult', { done: audioProgress.done, total: shots.length }))
  } catch (error) { toast.error(error.message) }
  finally { audioBusy.value = false; generatingAudioId.value = null; await refresh() }
}
// 工作台面板位置记忆（按剧集隔离）：仅页面刷新(reload)时恢复到上次所在步骤；
// 从列表/详情页点击进入时始终默认「剧本」面板
const PANEL_STORE_KEY = `huobao:workbench:panel:${dramaId}:${episodeNumber}`
const isPageReload = (() => {
  try { return performance.getEntriesByType('navigation')[0]?.type === 'reload' } catch { return false }
})()
const storedPanel = (() => {
  if (!isPageReload) return null
  try { return JSON.parse(localStorage.getItem(PANEL_STORE_KEY) || 'null') } catch { return null }
})()
// 首个 refresh 时若已恢复面板位置，跳过按内容自动重置 scriptStep
let panelRestored = !!storedPanel
const panel = ref(['production', 'export'].includes(storedPanel?.panel) ? storedPanel.panel : 'script')
const { running: rn, runningType: rt, run: runAgent } = useAgent()

const localRaw = ref(''), localScript = ref('')
const rawContent = computed(() => episode.value?.content || '')
const scriptContent = computed(() => episode.value?.script_content || episode.value?.scriptContent || '')
const videoLanguages = { id: 'Bahasa Indonesia', en: 'Inggris', ja: 'Jepang', ko: 'Korea', zh: 'Mandarin' }
const pendingLanguage = ref('')
const lockingLanguage = ref(false)
const videoLanguage = computed(() => episode.value?.video_language || episode.value?.videoLanguage)
const outputLanguage = computed(() => videoLanguage.value || locale.value)
async function lockLanguage() {
  const ep = episode.value
  const lang = pendingLanguage.value
  if (!ep || !lang || lockingLanguage.value) return
  lockingLanguage.value = true
  try {
    await episodeAPI.update(ep.id, { video_language: lang })
    if (episode.value?.id === ep.id) episode.value.video_language = lang
  } catch (error) { toastError(error) }
  finally { lockingLanguage.value = false }
}
const epId = computed(() => episode.value?.id || 0)
const agentModeEnabled = useState('agent-mode-enabled', () => false)
async function loadEpisodeAgentMode() {
  try { agentModeEnabled.value = (await agentModeAPI.status()).enabled }
  catch { agentModeEnabled.value = false }
}
async function copyAgentEpisodePrompt(action, options = {}) {
  try {
    const task = action === 'actionRewrite' && outputLanguage.value === 'id'
      ? writerBrief(audioMode.value) : t(`settings.agentMode.${action}`, options, { locale: outputLanguage.value })
    await writeClipboardText(t('settings.agentMode.episodePrompt', { project: dramaId, episode: epId.value, action: videoLanguage.value ? task + '\nBahasa hasil video, dialog, dan narasi wajib ' + videoLanguages[videoLanguage.value] + '.' : task }, { locale: outputLanguage.value }))
    toast.success(t(action === 'actionImages' ? 'settings.agentMode.imageCopied' : 'settings.agentMode.copied'))
  } catch (error) { toastError(error) }
}
const rawLen = computed(() => localRaw.value.replace(/\s/g, '').length || 0)
const scriptLen = computed(() => localScript.value.replace(/\s/g, '').length || 0)

// Modal eksternal AI Chat & Impor JSON
const showPromptModal = ref(false)
const promptModalType = ref('rewrite')
const showImportModal = ref(false)
const importModalTarget = ref('all')
const showStoryboardImportModal = ref(false)
const showPdfExportModal = ref(false)
const showKeyframePdfModal = ref(false)
const showKeyframeImportModal = ref(false)
const showAudioPdfModal = ref(false)
const showAudioModal = ref(false)
const showAnchorModal = ref(false)
const showExtVideoModal = ref(false)
const showAudioBatchModal = ref(false)
const activeAudioCategory = ref('all')

function openPromptModal(type = 'rewrite') {
  promptModalType.value = type
  showPromptModal.value = true
}

function openImportModal(target = 'all') {
  importModalTarget.value = target
  showImportModal.value = true
}

function openStoryboardImportModal() {
  showStoryboardImportModal.value = true
}

async function onAssetsImported(result) {
  if (result?.type === 'script') {
    localScript.value = result.content
    await onScriptReady()
    return
  }
  await refresh()
}

async function onStoryboardsImported(res) {
  try {
    await refresh()
    if (sbs.value.length) {
      selectedSb.value = sbs.value[0]
    }
  } catch (err) {
    console.error('Refresh after storyboard import failed:', err)
  }
}

// ===== 拼接导出:镜头选择 + 成片列表 =====
const exportSelectedIds = ref([]) // 勾选的镜头 id
const exportMerges = ref([])      // 成片(拼接记录)列表
const mergeSubmitting = ref(false)
const exportMerging = computed(() => mergeSubmitting.value || exportMerges.value.some(merge => merge.status === 'processing'))
let mergePollTimer
let mergeListRequest = 0
let exportSelTouched = false      // 用户手动操作过选择后,不再自动全选

const exportReadyIds = computed(() => sbs.value.filter(s => Boolean(exportVideoUrl(s))).map(s => s.id))
const exportSelectedReadyIds = computed(() => exportSelectedIds.value.filter(id => exportReadyIds.value.includes(id)))

watch(exportReadyIds, (ids) => {
  if (exportSelTouched) {
    exportSelectedIds.value = exportSelectedIds.value.filter(id => ids.includes(id))
  } else {
    exportSelectedIds.value = [...ids]
  }
})

function isExportSelected(id) { return exportSelectedIds.value.includes(id) }
function toggleExportSelect(sb) {
  if (!exportVideoUrl(sb)) return
  exportSelTouched = true
  exportSelectedIds.value = isExportSelected(sb.id)
    ? exportSelectedIds.value.filter(x => x !== sb.id)
    : [...exportSelectedIds.value, sb.id]
}
function toggleSelectAllExport() {
  exportSelTouched = true
  exportSelectedIds.value = exportSelectedReadyIds.value.length === exportReadyIds.value.length ? [] : [...exportReadyIds.value]
}

async function loadExportMerges() {
  const episodeId = epId.value
  if (!episodeId || episodeViewClosed) return

  clearTimeout(mergePollTimer)
  const request = ++mergeListRequest
  const isCurrent = () => request === mergeListRequest && !episodeViewClosed && epId.value === episodeId
  try {
    const merges = await mergeAPI.list(episodeId)
    if (!isCurrent()) return

    const pendingIds = new Set(exportMerges.value.filter(merge => merge.status === 'processing').map(merge => merge.id))
    exportMerges.value = merges
    for (const merge of merges) {
      if (!pendingIds.has(merge.id)) continue
      if (merge.status === 'completed') toast.success(t('episode.export.mergeDone'))
      if (merge.status === 'failed') toastError(merge.error_msg, { fallback: 'episode.export.mergeFailed' })
    }
  } catch {
    // Keep the last known status and retry while the merge is pending.
  } finally {
    if (isCurrent() && exportMerges.value.some(merge => merge.status === 'processing')) {
      mergePollTimer = setTimeout(loadExportMerges, 3000)
    }
  }
}

const scriptStep = ref(storedPanel ? (storedPanel.scriptStep === 0 ? 0 : 1) : 0)
// 旧版本地存储的 'storyboard' 子步骤已并入 'videos'（视频制作）
const storedProdTab = storedPanel?.prodTab === 'storyboard' ? 'videos' : storedPanel?.prodTab
const productionTabs = ['audio', 'assets', 'keyframes', 'videos']
const prodTab = ref(productionTabs.includes(storedProdTab) ? storedProdTab : 'audio')
const isKeyframeStage = computed(() => prodTab.value === 'keyframes')
watch(isKeyframeStage, active => {
  if (active && epId.value) void refresh()
})
watch([epId, audioMode], () => { audioMasterStatus.value = null }, { flush: 'sync' })
// 面板位置变化即持久化
watch([panel, scriptStep, prodTab], ([p, s, pt]) => {
  try { localStorage.setItem(PANEL_STORE_KEY, JSON.stringify({ panel: p, scriptStep: s, prodTab: pt })) } catch { /* 静默 */ }
})
const activeExtractTab = ref('characters')
const prodTabIdx = computed({
  get: () => prodTabDefs.value.findIndex(d => d.id === prodTab.value),
  set: (v) => { prodTab.value = prodTabDefs.value[v]?.id || 'audio' },
})
const imageConfigs = ref([])
const videoConfigs = ref([])
const textConfigs = ref([])
// 生成时可选模型：空串 = 跟随配置默认（models[0]）；选择持久化到 localStorage，刷新页面后保留
const MODEL_STORE_KEYS = { chat: 'huobao:model:chat', image: 'huobao:model:image', video: 'huobao:model:video' }
function readStoredModel(key, legacyKey = '') {
  try { return localStorage.getItem(key) || (legacyKey && localStorage.getItem(legacyKey)) || '' } catch { return '' }
}
// 顶栏文本模型：适用于所有 Chat Agent 调用（改写/提取/拆镜/视频提示词/最终提示词），空串 = 跟随配置默认
const chatModel = ref(readStoredModel(MODEL_STORE_KEYS.chat, 'huobao:model:rewrite'))
const imageModel = ref(readStoredModel(MODEL_STORE_KEYS.image))
const videoModel = ref(readStoredModel(MODEL_STORE_KEYS.video))
const { h3Workflow, h3WorkflowOptions, PI_H3_PRESET } = useH3Workflow(audioMode)
function persistModel(modelRef, key) {
  watch(modelRef, v => {
    try { v ? localStorage.setItem(key, v) : localStorage.removeItem(key) } catch {}
  })
}
persistModel(chatModel, MODEL_STORE_KEYS.chat)
persistModel(imageModel, MODEL_STORE_KEYS.image)
persistModel(videoModel, MODEL_STORE_KEYS.video)
// 左侧菜单栏收起/展开：收起为窄图标栏给内容区让位，持久化到 localStorage
const SIDEBAR_COLLAPSED_KEY = 'huobao:sidebar-collapsed'
const sidebarCollapsed = ref((() => {
  try { return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1' } catch { return false }
})())
const mobilePipelineOpen = ref(false)
const mobilePipelineToggle = ref(null)
const mobileStudioSettingsOpen = ref(false)
const showLanModal = ref(false)

function selectPipelineStep(key) {
  goSubStep(key)
  if (mobilePipelineOpen.value) {
    mobilePipelineOpen.value = false
    mobilePipelineToggle.value?.focus()
  }
}

function toggleSidebar() {
  sidebarCollapsed.value = !sidebarCollapsed.value
  try {
    sidebarCollapsed.value
      ? localStorage.setItem(SIDEBAR_COLLAPSED_KEY, '1')
      : localStorage.removeItem(SIDEBAR_COLLAPSED_KEY)
  } catch { /* 静默 */ }
}
/** 默认项也传出界面显示的模型和所属配置，覆盖 Agent 文件中的其他默认模型。 */
function chatModelOverride() { return resolveTextModelSelection(textModelOptions.value, chatModel.value).model }
function chatConfigId() { return resolveTextModelSelection(textModelOptions.value, chatModel.value).configId }
const pendingCharImageIds = ref([])
const pendingSceneImageIds = ref([])
const pendingPropImageIds = ref([])
const pendingVideoIds = ref([])
const failedVideoMessages = ref({})
// 任务列表面板：顶栏按钮触发的右侧抽屉,按集聚合 sys_task + video_merges
const genTasks = ref([])
const genMerges = ref([])
const taskDrawer = ref(false)
let genTasksTimer = null

function openTaskDrawer() {
  taskDrawer.value = true
  loadGenTasks()
}
function closeTaskDrawer() {
  taskDrawer.value = false
}
const imageViewer = ref({ open: false, src: '', title: '' })
const activeMerge = ref(null) // 成片大预览弹窗中正在播放的拼接记录
const previewShot = ref(null) // 导出页镜头素材预览弹窗中正在播放的分镜
function shotNumberOf(sb) {
  const i = sbs.value.findIndex(s => s.id === sb?.id)
  return i >= 0 ? i + 1 : 0
}
// 导出步骤完成 = 用户手动标记（episodes.status = 'completed'），不再按最新拼接记录推算
const exportDone = computed(() => episode.value?.status === 'completed')
async function toggleExportDone() {
  if (!epId.value) return
  const status = exportDone.value ? 'active' : 'completed'
  try {
    await episodeAPI.update(epId.value, { status })
    if (episode.value) episode.value.status = status
    toast.success(status === 'completed' ? t('episode.export.markedDoneToast') : t('episode.export.unmarkDoneToast'))
  } catch (e) {
    toastError(e)
  }
}
const assetDetail = ref({ open: false, type: '', item: null })
function updateCharacterVoice(id, voice) {
  const patch = { ...voice, voiceAudioUrl: voice.voice_audio_url, voiceAudioName: voice.voice_audio_name }
  const character = chars.value.find(item => item.id === id)
  if (character) Object.assign(character, patch)
  if (assetDetail.value.type === 'character' && assetDetail.value.item?.id === id) Object.assign(assetDetail.value.item, patch)
}
const assetDetailDraft = ref({ appearance: '', styling: '', prompt: '', lighting: '', description: '' })
// 最终提示词手动编辑：dirty 时才随保存提交，避免无修改保存误清空 Agent 生成的提示词
const assetPromptDraft = ref('')
const assetPromptDirty = ref(false)
const savingAssetDetail = ref(false)

function isPendingCharImage(id) {
  return pendingCharImageIds.value.includes(id)
}

function openImageViewer(src, title = '') {
  if (!src) return
  imageViewer.value = { open: true, src, title }
}

function closeImageViewer() {
  imageViewer.value = { open: false, src: '', title: '' }
}

function openAssetDetail(type, item) {
  if (!item) return
  assetDetail.value = { open: true, type, item }
  assetDetailDraft.value = {
    appearance: item.appearance || '',
    styling: item.styling || '',
    prompt: item.prompt || (type === 'prop' ? '' : item.description) || '',
    lighting: item.lighting || '',
    description: item.description || '',
  }
  assetPromptDraft.value = item.final_prompt || item.finalPrompt || ''
  assetPromptDirty.value = false
}

function closeAssetDetail() {
  assetDetail.value = { open: false, type: '', item: null }
  assetDetailDraft.value = { appearance: '', styling: '', prompt: '', lighting: '', description: '' }
  assetPromptDraft.value = ''
  assetPromptDirty.value = false
}

// ─── 手动新增资产 ────────────────────────────────────────────
// 类型短显示名渲染时求值（不模块级固化），逻辑判断一律用 kind code
const assetKindLabelMap = computed(() => ({
  character: t('common.role'),
  scene: t('common.scene'),
  prop: t('common.prop'),
}))
function assetKindLabel(type) {
  return assetKindLabelMap.value[type] || t('episode.asset.fallbackType')
}
const assetCreate = ref({ open: false, type: 'character', saving: false })
const assetCreateDraft = ref({})
const assetCreateTypeLabel = computed(() => assetKindLabel(assetCreate.value.type))

function openAssetCreate(type) {
  assetCreateDraft.value = { name: '', role: '', appearance: '', styling: '', location: '', time: '', prompt: '', lighting: '', type: '', description: '' }
  assetCreate.value = { open: true, type, saving: false }
}

async function saveAssetCreate() {
  const d = assetCreateDraft.value
  const type = assetCreate.value.type
  if (assetCreate.value.saving) return
  if (type === 'scene' ? !d.location?.trim() : !d.name?.trim()) {
    toast.warning(type === 'scene' ? t('episode.create.locationRequired') : t('episode.create.nameRequired'))
    return
  }
  assetCreate.value.saving = true
  try {
    const base = { drama_id: dramaId, episode_id: epId.value }
    if (type === 'character') await characterAPI.create({ ...base, name: d.name, role: d.role, appearance: d.appearance, styling: d.styling })
    else if (type === 'scene') await sceneAPI.create({ ...base, location: d.location, time: d.time, prompt: d.prompt, lighting: d.lighting })
    else await propAPI.create({ ...base, name: d.name, type: d.type, description: d.description })
    toast.success(t('episode.create.created', { type: assetCreateTypeLabel.value }))
    assetCreate.value.open = false
    await refresh()
  } catch (e) {
    toastError(e)
  } finally {
    assetCreate.value.saving = false
  }
}

// ─── 删除资产 ────────────────────────────────────────────────
const assetDelete = ref({ open: false, type: '', item: null, loading: false })
const assetDeleteTypeLabel = computed(() => assetKindLabel(assetDelete.value.type))
const assetDeleteName = computed(() => assetDelete.value.item?.name || assetDelete.value.item?.location || '')

function askDeleteAsset(type, item) {
  assetDelete.value = { open: true, type, item, loading: false }
}

async function confirmDeleteAsset() {
  const { type, item } = assetDelete.value
  if (!item || assetDelete.value.loading) return
  assetDelete.value.loading = true
  try {
    if (type === 'character') await characterAPI.del(item.id)
    else if (type === 'scene') await sceneAPI.del(item.id)
    else await propAPI.del(item.id)
    toast.success(t('episode.delete.deleted', { type: assetDeleteTypeLabel.value }))
    assetDelete.value.open = false
    if (assetDetail.value.open && assetDetail.value.type === type && assetDetail.value.item?.id === item.id) closeAssetDetail()
    await refresh()
  } catch (e) {
    toastError(e)
  } finally {
    assetDelete.value.loading = false
  }
}

function onAssetPromptInput(event) {
  assetPromptDraft.value = event.target.value
  assetPromptDirty.value = true
}

const assetFinalPrompt = computed(() => {
  const item = assetDetail.value?.item
  return item?.final_prompt || item?.finalPrompt || ''
})

const characterSheetOpening = 'Create one character reference sheet in a 16:9 landscape canvas.'
const characterSheetBriefHeading = 'Use the following brief for the character design and visual style. Follow the panel layout above.'
const characterSheetLayout = [
  characterSheetOpening + ' On the left, show one standing front view from head to toe. On the right, arrange four large head-and-shoulders views in a 2-by-2 grid: neutral top left, smiling top right, angry bottom left, and sad bottom right.',
  'All five views show the exact same character. Keep facial structure, eye color, hairstyle, outfit, and art style consistent. Change only the facial expression across the four close-ups.',
  'Use a single solid neutral gray background across all five panels. Choose light or medium gray to keep the hair and outfit clearly visible, then use that same shade in every panel. Keep the background uniform and free of gradients, textures, scenery, and props. Use the same soft, even studio lighting in every panel. Apply these background and lighting instructions even if the brief describes a setting.',
  characterSheetBriefHeading,
  '',
].join('\n\n')
const characterSheetDesign = computed(() => {
  const existing = assetPromptDraft.value.trim()
  if (existing) {
    const briefMarker = '\n\n' + characterSheetBriefHeading + '\n\n'
    const briefIndex = existing.indexOf(briefMarker)
    return existing.startsWith(characterSheetOpening) && briefIndex >= 0
      ? existing.slice(briefIndex + briefMarker.length)
      : existing
  }
  return [assetDetail.value.item?.name, assetDetailDraft.value.appearance, assetDetailDraft.value.styling]
    .map(value => value?.trim()).filter(Boolean).join('. ')
})

function applyCharacterSheetPrompt() {
  if (!characterSheetDesign.value) return
  assetPromptDraft.value = characterSheetLayout + characterSheetDesign.value
  assetPromptDirty.value = true
}

/** 把生成好的最终提示词同步到列表项与弹窗项 */
function applyFinalPrompt(type, id, fp) {
  const patch = { final_prompt: fp, finalPrompt: fp }
  const list = type === 'character' ? chars.value : type === 'scene' ? scenes.value : propItems.value
  const target = list.find(x => x.id === id)
  if (target) Object.assign(target, patch)
  if (assetDetail.value.open && assetDetail.value.type === type && assetDetail.value.item?.id === id) {
    Object.assign(assetDetail.value.item, patch)
  }
}

const generatingPromptKeys = ref([])

function isGeneratingPrompt(type, id) {
  return generatingPromptKeys.value.includes(`${type}:${id}`)
}

/** 该资产图片是否在外层「生成」流程中（含提示词阶段与生图阶段） */
function isAssetImagePending(type, id) {
  return type === 'character' ? isPendingCharImage(id) : type === 'scene' ? isPendingSceneImage(id) : isPendingPropImage(id)
}

/**
 * 生成最终提示词（弹窗按钮与外层两段式生图共用同一 key 状态，避免重复触发）
 * force=true 时忽略已有提示词强制重新生成
 * 返回最终提示词；生成失败由接口抛错，Agent 返回空时返回 ''
 */
async function ensureAssetPrompt(type, id, force = false) {
  const key = `${type}:${id}`
  if (generatingPromptKeys.value.includes(key)) return ''
  generatingPromptKeys.value.push(key)
  try {
    const res = type === 'character'
      ? await characterAPI.generatePrompt(id, epId.value, force, chatModelOverride(), chatConfigId())
      : type === 'scene'
        ? await sceneAPI.generatePrompt(id, epId.value, force, chatModelOverride(), chatConfigId())
        : await propAPI.generatePrompt(id, epId.value, force, chatModelOverride(), chatConfigId())
    const fp = res?.final_prompt || res?.finalPrompt || ''
    if (fp) applyFinalPrompt(type, id, fp)
    return fp
  } finally {
    generatingPromptKeys.value = generatingPromptKeys.value.filter(k => k !== key)
  }
}

/** 弹窗内生成最终提示词（不生图）；已有最终提示词时重新生成（force） */
async function genAssetFinalPrompt() {
  const detail = assetDetail.value
  if (!detail.open || !detail.item?.id) return
  const force = !!assetFinalPrompt.value
  try {
    const fp = await ensureAssetPrompt(detail.type, detail.item.id, force)
    if (!fp) throw new Error(t('episode.asset.promptGenFailedRetry'))
    assetPromptDraft.value = fp
    assetPromptDirty.value = false
    toast.success(force ? t('episode.asset.promptRegenerated') : t('episode.asset.promptGenerated'))
  } catch (e) {
    toastError(e, { fallback: 'episode.asset.promptGenFailed' })
  }
}

async function copyAssetFinalPrompt() {
  const text = assetPromptDraft.value || assetFinalPrompt.value
  if (!text) return
  try {
    await writeClipboardText(text)
    toast.success(t('episode.asset.promptCopied'))
  } catch {
    toast.error(t('episode.asset.copyFailed'))
  }
}

async function saveAssetDetail() {
  const detail = assetDetail.value
  if (!detail.open || !detail.item?.id) return
  const item = detail.item
  // 只提交真正修改过的字段：无修改保存不应触发后端的提示词失效置空
  const payload = {}
  let infoChanged = false
  if (detail.type === 'character') {
    if (assetDetailDraft.value.appearance !== (item.appearance || '')) payload.appearance = assetDetailDraft.value.appearance
    if (assetDetailDraft.value.styling !== (item.styling || '')) payload.styling = assetDetailDraft.value.styling
  } else if (detail.type === 'scene') {
    if (assetDetailDraft.value.prompt !== (item.prompt || '')) payload.prompt = assetDetailDraft.value.prompt
    if (assetDetailDraft.value.lighting !== (item.lighting || '')) payload.lighting = assetDetailDraft.value.lighting
  } else {
    if (assetDetailDraft.value.description !== (item.description || '')) payload.description = assetDetailDraft.value.description
  }
  infoChanged = Object.keys(payload).length > 0
  // 手动编辑过最终提示词才提交；空串视为清空
  if (assetPromptDirty.value) payload.final_prompt = assetPromptDraft.value.trim() || ''
  if (!infoChanged && !assetPromptDirty.value) {
    toast.info(t('episode.asset.noChanges'))
    return
  }
  savingAssetDetail.value = true
  try {
    if (detail.type === 'character') await characterAPI.update(item.id, payload)
    else if (detail.type === 'scene') await sceneAPI.update(item.id, payload)
    else await propAPI.update(item.id, payload)
    // 本地同步：手动编辑的提示词以草稿为准；仅信息字段变更时提示词已被后端置空
    const { final_prompt, ...infoPatch } = payload
    const promptValue = assetPromptDirty.value ? (payload.final_prompt || null) : (infoChanged ? null : (item.final_prompt || item.finalPrompt || null))
    Object.assign(item, infoPatch, { final_prompt: promptValue, finalPrompt: promptValue })
    const list = detail.type === 'character' ? chars.value : detail.type === 'scene' ? scenes.value : propItems.value
    const target = list.find(x => x.id === item.id)
    if (target) Object.assign(target, infoPatch, { final_prompt: promptValue, finalPrompt: promptValue })
    if (assetPromptDirty.value) assetPromptDraft.value = payload.final_prompt || ''
    assetPromptDirty.value = false
    toast.success(t('episode.asset.saved'))
  } catch (e) {
    toastError(e, { fallback: 'episode.asset.saveFailed' })
  } finally {
    savingAssetDetail.value = false
  }
}

function assetImageSrc(item) {
  const raw = item?.image_url || item?.imageUrl || ''
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw) || raw.startsWith('/')) return raw
  return `/${raw}`
}

function assetDetailTitle(detail) {
  if (!detail?.item) return ''
  if (detail.type === 'character') return detail.item.name || t('episode.asset.unnamedChar')
  if (detail.type === 'prop') return detail.item.name || t('episode.asset.unnamedProp')
  return detail.item.location || t('episode.asset.unnamedScene')
}

/** 资产详情弹窗 kicker / aria-label 用长标签 */
function assetTypeLabel(type) {
  return { character: t('episode.asset.typeChar'), scene: t('episode.asset.typeScene'), prop: t('episode.asset.typeProp') }[type] || t('episode.asset.fallbackType')
}

/** 资产详情预览图标题（角色形象/场景图/道具图） */
function assetDetailImageTitle(detail) {
  if (!detail?.item) return ''
  const kindLabel = detail.type === 'character' ? t('episode.asset.charPortrait') : detail.type === 'scene' ? t('episode.asset.sceneImage') : t('common.prop')
  return `${assetDetailTitle(detail)} ${kindLabel}`
}

function characterAppearanceValue(char) {
  return char?.appearance || t('episode.asset.appearanceTodo')
}

function characterStylingValue(char) {
  return char?.styling || t('episode.asset.stylingTodo')
}

function characterVisualSummary(char) {
  return `${t('episode.asset.appearance')}${characterAppearanceValue(char)} · ${t('episode.asset.styling')}${characterStylingValue(char)}`
}

function sceneDescriptionValue(scene) {
  return scene?.prompt || scene?.description || t('episode.asset.sceneDescTodo')
}

function sceneLightingValue(scene) {
  return scene?.lighting || t('episode.asset.sceneLightTodo')
}

function handleImageViewerKeydown(event) {
  if (event.key !== 'Escape') return
  if (imageViewer.value.open) closeImageViewer()
  else if (assetDetail.value.open) closeAssetDetail()
  else if (taskDrawer.value) closeTaskDrawer()
}

onMounted(() => {
  window.addEventListener('keydown', handleImageViewerKeydown)
})

let episodeViewClosed = false
onBeforeUnmount(() => {
  episodeViewClosed = true
  clearTimeout(mergePollTimer)
  window.removeEventListener('keydown', handleImageViewerKeydown)
  stopGenTasksPolling()
})

function isPendingSceneImage(id) {
  return pendingSceneImageIds.value.includes(id)
}

function isPendingVideo(id) {
  return pendingVideoIds.value.includes(id)
}

function videoFailMessage(id) {
  return failedVideoMessages.value[id] || ''
}

// 内容审核类失败（真人/敏感内容，如火山的 OutputVideoSensitiveContentDetected）：
// 各厂商审核尺度不同，给出切换模型重试的引导
function videoModerationHint(msg) {
  return MODERATION_RE.test(String(msg || '')) ? t('episode.vid.moderationHint') : ''
}

function videoTaskState(sb) {
  if (isPendingVideo(sb?.id)) return 'pending'
  if (hasVid(sb)) return 'done'
  if (videoFailMessage(sb?.id)) return 'failed'
  return 'ready'
}

function latestVideoTask(id) {
  return genTasks.value.filter(task => task.type === 'video' && task.storyboard_id === id)
    .sort((a, b) => b.id - a.id)[0]
}
const cancellingVideoIds = ref([])
async function cancelVideo(shot) {
  const task = latestVideoTask(shot.id)
  if (!task?.can_cancel || cancellingVideoIds.value.includes(shot.id)) return
  cancellingVideoIds.value.push(shot.id)
  try {
    await taskAPI.cancel(task.id)
    await loadGenTasks()
    toast.success(t('episode.vid.renderCancelled'))
  } catch (error) {
    await loadGenTasks()
    if (error instanceof ApiError && error.status === 409) toast.error(error.message)
    else toastError(error)
  } finally {
    cancellingVideoIds.value = cancellingVideoIds.value.filter(id => id !== shot.id)
  }
}
const recoverableVideoCount = computed(() => sbs.value.filter(sb => canRecoverVideo(sb.id)).length)
function canRecoverVideo(id) {
  const task = latestVideoTask(id)
  return !!task && task.status === 'failed' && task.error_code !== 'generation_failed'
    && !!(task.task_id || task.result_url)
}
function videoAwaitingDelivery(sb) {
  const task = latestVideoTask(sb?.id)
  return !!task && (!!task.result_url || task.error_code === 'delivery_failed' || task.stage === 'transferring')
}
function videoErrorLabel(id, error) {
  const task = latestVideoTask(id)
  if (task?.error_code === 'delivery_failed' || (task?.result_url && task?.status === 'failed')) return t('episode.recovery.downloadFailed')
  if (task?.error_code === 'submission_unknown') return t('episode.recovery.unknownSubmission')
  if (task?.error_code === 'comfy_tracking_unknown') return t('episode.recovery.renderStatusUnknown')
  return mapError(error)
}
async function copyVideoDiagnostics(id) {
  const task = latestVideoTask(id)
  if (task) await copyTaskDiagnostics(task.id)
}
async function copyTaskDiagnostics(taskId) {
  try {
    const info = await taskAPI.diagnostics(taskId)
    await writeClipboardText(JSON.stringify(info, null, 2))
    toast.success(t('episode.recovery.copied'))
  } catch (error) { toastError(error) }
}
async function recoverVideo(sb, opts = {}) {
  const task = latestVideoTask(sb.id)
  if (!task) return
  return recoverTask(task.id, sb.id, opts)
}
async function recoverTask(taskId, storyboardId, opts = {}) {
  if (!opts.batchConfirmed && batchVideoSubmitting.value) return
  if (isPendingVideo(storyboardId)) return
  if (storyboardId && !opts.batchConfirmed) $renderNotifications?.requestPermission()
  if (storyboardId) pendingVideoIds.value.push(storyboardId)
  try {
    const recover = () => taskAPI.recover(taskId)
    await (opts.batchConfirmed ? waitForBatchBackend(recover) : recover())
    if (storyboardId) trackRenderNotification(taskId, storyboardId)
    delete failedVideoMessages.value[storyboardId]
    if (!opts.batchConfirmed) {
      await refresh()
      pollVideoGeneration(taskId, storyboardId)
    }
    return taskId
  } catch (error) {
    pendingVideoIds.value = pendingVideoIds.value.filter(id => id !== storyboardId)
    toastError(error)
  }
}

function videoTaskStatusLabel(sb) {
  const state = videoTaskState(sb)
  if (state === 'done') return t('episode.status.done')
  if (state === 'pending') {
    const task = latestVideoTask(sb.id)
    const stage = task?.stage
    return stage === 'saving' ? t('episode.vid.saving')
      : stage === 'uploading' && task.render_progress != null ? t('episode.vid.uploadingProgress', { percent: task.render_progress })
      : stage === 'uploading' ? t('episode.vid.uploading')
      : stage === 'submitting' || !stage ? t('episode.vid.submitting')
      : stage === 'downloading' && task.render_progress != null ? t('episode.vid.downloadingProgress', { percent: task.render_progress })
      : stage === 'downloading' ? t('episode.recovery.downloading')
      : stage === 'transferring' ? t('episode.recovery.transferring')
      : stage === 'polling' && task.render_progress != null ? t('episode.vid.renderProgress', { percent: task.render_progress })
      : stage === 'polling' ? t('episode.vid.waitingForRenderOutput') : t('episode.status.generating')
  }
  if (state === 'failed' && latestVideoTask(sb?.id)?.result_url) return t('episode.recovery.localDownloadFailed')
  if (state === 'failed') return t('episode.status.failed')
  return t('videoWorkspace.notCreated')
}

const selectedVideoRenderProgress = computed(() => {
  const task = latestVideoTask(selectedSb.value?.id)
  return task?.status === 'processing'
    ? (task.render_progress ?? null) : null
})
const selectedVideoProgressLabel = computed(() => videoTaskStatusLabel(selectedSb.value))

function videoTaskActionLabel(sb) {
  if (hasVid(sb)) return t('videoWorkspace.remakeVideo')
  if (latestVideoTask(sb.id)?.status === 'failed') return t('episode.recovery.newGeneration')
  return t('videoWorkspace.makeVideo')
}

function normalizeShotText(text) {
  if (!text || typeof text !== 'string') return text || ''
  if (locale?.value === 'zh') return text
  return text
    .replace(/【镜头\s*(\d+)】/g, '【Shot $1】')
    .replace(/\[镜头\s*(\d+)\]/g, '【Shot $1】')
    .replace(/镜头\s*(\d+)[:：]/g, 'Shot $1:')
}

const allVideoTaskRows = computed(() => sbs.value.map((sb, index) => {
  const duration = Number(sb.duration || 5)
  const number = sb.storyboard_number || sb.storyboardNumber || index + 1
  const state = videoTaskState(sb)
  return {
    id: sb.id,
    storyboard: sb,
    number,
    title: normalizeShotText(sb.title || sb.description) || t('videoWorkspace.sceneNumber', { n: number }),
    duration: Number.isFinite(duration) ? duration : 5,
    state,
    error: state === 'failed' ? videoFailMessage(sb.id) : '',
  }
}))
const canShowMultishot = computed(() => audioMode.value !== 'native' && !!epId.value && sbs.value.length >= 2)
const videoListFilter = ref('')
const videoTaskRows = computed(() => videoListFilter.value
  ? allVideoTaskRows.value.filter(task => task.state === videoListFilter.value)
  : allVideoTaskRows.value)
const videoTaskDoneCount = computed(() => allVideoTaskRows.value.filter(task => task.state === 'done').length)
const videoTaskFailedCount = computed(() => allVideoTaskRows.value.filter(task => task.state === 'failed').length)

// ===== 批量视频：选择模式 + 生成前确认（视频生成成本高，避免误触全量触发） =====
const selectedVideoSbIds = ref([])
const batchVideoConfirm = ref({ open: false, shots: [], prompts: false })
const batchVideoSubmitting = ref(false)
const batchVideoEligibleIds = computed(() => new Set(batchVideoConfirm.value.shots
  .filter(shot => batchVideoConfirm.value.prompts || canSubmitBatchVideo(shot))
  .map(shot => shot.id)))
const batchVideoTargets = computed(() =>
  batchVideoConfirm.value.shots.filter(shot => batchVideoEligibleIds.value.has(shot.id) && selectedVideoSbIds.value.includes(shot.id)))

function onVideoTaskRowClick(sb) {
  selectedSb.value = sb
}

const visualChars = computed(() => chars.value.filter(c => !isNarratorCharacter(c)))
const imageBriefs = computed(() => [
  ...visualChars.value.map(item => ({ kind: 'Karakter', item })),
  ...scenes.value.map(item => ({ kind: 'Lokasi', item })),
  ...propItems.value.map(item => ({ kind: 'Properti', item })),
])
const lockedVideoConfigId = computed(() => episode.value?.video_config_id || episode.value?.videoConfigId || null)
// 集视频分辨率：顶栏直接修改（持久化 episodes.resolution，生成任务按此值锁定）。
// 内部统一存 480p/720p/1080p 三档，界面按当前选中的视频模型显示厂商原生档位
// （Seedance 480p/720p、MiniMax 768P/2K、Wan 3.0 480P/720P/1080P），适配器再映射为官方枚举
const RESOLUTION_TIERS = {
  volcengine: ['480p', '720p'],
  minimax: ['720p', '1080p'],
  aliyun: ['480p', '720p', '1080p'],
}
const RESOLUTION_DISPLAY = {
  volcengine: { '480p': '480p', '720p': '720p', '1080p': '720p' },
  minimax: { '480p': '768P', '720p': '768P', '1080p': '2K' },
  aliyun: { '480p': '480P', '720p': '720P', '1080p': '1080P' },
}
const resolutionProvider = computed(() => RESOLUTION_TIERS[selectedVideoConfig.value?.provider] ? selectedVideoConfig.value.provider : 'volcengine')
const resolutionOptions = computed(() => RESOLUTION_TIERS[resolutionProvider.value].map(key => {
  const lowResolutionLabel = selectedVideoConfig.value?.provider === 'vastai' ? 'fastPreview' : 'smooth'
  const tierLabel = key === '480p' ? lowResolutionLabel : key === '720p' ? 'hd' : 'uhd'
  return {
    key,
    model: `${RESOLUTION_DISPLAY[resolutionProvider.value][key]} · ${t(`episode.resolution.${tierLabel}`)}`,
  }
}))
const episodeResolution = computed({
  get: () => {
    const v = episode.value?.resolution
    return resolutionOptions.value.some(o => o.key === v) ? v : '720p'
  },
  set: (val) => { void changeEpisodeResolution(val) },
})
async function changeEpisodeResolution(val) {
  if (!episode.value || val === episodeResolution.value) return
  const prev = episode.value.resolution
  episode.value.resolution = val
  const label = resolutionOptions.value.find(o => o.key === val)?.model || val
  try {
    await episodeAPI.update(epId.value, { resolution: val })
    toast.success(t('episode.vid.resolutionSwitched', { label }))
  } catch (e) {
    episode.value.resolution = prev
    toastError(e)
  }
}
// 画面比例在项目级配置，默认 9:16（竖屏短剧/Dracin），可在顶栏切换
const dramaAspectRatio = computed(() => drama.value?.aspect_ratio || drama.value?.aspectRatio || '9:16')
const isPortraitDrama = computed(() => ['9:16', '3:4'].includes(dramaAspectRatio.value))
const dramaCssAspectRatio = computed(() => {
  const ratio = dramaAspectRatio.value
  if (ratio === '9:16') return '9 / 16'
  if (ratio === '16:9') return '16 / 9'
  if (ratio === '1:1') return '1 / 1'
  if (ratio === '3:4') return '3 / 4'
  if (ratio === '4:3') return '4 / 3'
  return '9 / 16'
})
const aspectRatioMenuOptions = computed(() => ([
  { key: '9:16', model: t('index.ratio.portrait') },
  { key: '16:9', model: t('index.ratio.landscape') },
  { key: '1:1', model: t('index.ratio.square') },
  { key: 'adaptive', model: t('index.ratio.adaptive') },
]))
const dramaAspectRatioSelect = computed({
  get: () => {
    const r = dramaAspectRatio.value
    return aspectRatioMenuOptions.value.some(o => o.key === r) ? r : '9:16'
  },
  set: (val) => { void changeDramaAspectRatio(val) },
})
async function changeDramaAspectRatio(val) {
  if (!drama.value || val === dramaAspectRatio.value) return
  const prev = drama.value.aspect_ratio
  const prevCamel = drama.value.aspectRatio
  drama.value.aspect_ratio = val
  drama.value.aspectRatio = val
  const label = aspectRatioMenuOptions.value.find(o => o.key === val)?.model || val
  try {
    await dramaAPI.update(drama.value.id, { aspect_ratio: val })
    toast.success(t('episode.vid.aspectRatioSwitched', { label }))
  } catch (e) {
    drama.value.aspect_ratio = prev
    drama.value.aspectRatio = prevCamel
    toastError(e)
  }
}
const exportTargetLabel = computed(() => {
  const ratio = dramaAspectRatio.value
  const res = episodeResolution.value
  if (ratio === '9:16') {
    const dims = res === '480p' ? '480×854' : res === '1080p' ? '1080×1920' : '720×1280'
    return `9:16 · ${dims}`
  }
  if (ratio === '16:9') {
    const dims = res === '480p' ? '854×480' : res === '1080p' ? '1920×1080' : '1280×720'
    return `16:9 · ${dims}`
  }
  if (ratio === '1:1') {
    const side = res === '480p' ? 480 : res === '1080p' ? 1080 : 720
    return `1:1 · ${side}×${side}`
  }
  return `${ratio} · ${res}`
})

// 生成可选模型列表：配置中的模型数组（首位为配置默认）；API 可能返回数组或 JSON 字符串
function configModels(cfg) {
  const raw = cfg?.model
  if (!raw) return []
  if (Array.isArray(raw)) return raw.filter(Boolean)
  try { const m = JSON.parse(raw); return Array.isArray(m) ? m.filter(Boolean) : [m].filter(Boolean) } catch { return [raw].filter(Boolean) }
}
// 汇总该类型全部启用配置的模型（按 厂商+模型 去重，按优先级排序），选中模型时连同所属配置一起调用
// 选中值使用 'provider/model' 复合键：同名模型可能来自不同厂商（如中转站与官方），必须区分
function collectModelOptions(cfgs) {
  const seen = new Set()
  const out = []
  const sorted = [...cfgs].filter(c => c.is_active).sort((a, b) => (b.priority || 0) - (a.priority || 0))
  for (const c of sorted) {
    for (const m of configModels(c)) {
      const key = `${c.provider}/${m}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ key, model: m, provider: c.provider, configId: c.id, configName: c.name || c.provider })
    }
  }
  return out
}
// 复合键 → 裸模型名（后端适配器按厂商校验模型名，不能带 provider 前缀）
function bareModelName(key) {
  if (!key) return ''
  const i = key.indexOf('/')
  return i >= 0 ? key.slice(i + 1) : key
}
function ownerConfigId(options, key) {
  return key ? (options.find(o => o.key === key)?.configId || undefined) : undefined
}
function hasMultiConfigs(options) {
  return new Set(options.map(o => o.configId)).size > 1
}
const textModelOptions = computed(() => collectModelOptions(textConfigs.value))
const imageModelOptions = computed(() => collectModelOptions(imageConfigs.value))
const videoModelOptions = computed(() => collectModelOptions(videoConfigs.value))
const defaultVideoConfig = computed(() => {
  const active = videoConfigs.value.filter(config => config.is_active)
  return active.find(config => config.id === lockedVideoConfigId.value)
    || active.sort((a, b) => (b.priority || 0) - (a.priority || 0))[0]
})
const defaultVideoModel = computed(() => configModels(defaultVideoConfig.value)[0] || videoModelOptions.value[0]?.model)
const selectedVideoConfig = computed(() => {
  const selected = videoModelOptions.value.find(option => option.key === videoModel.value)
  return selected ? videoConfigs.value.find(config => config.id === selected.configId) : defaultVideoConfig.value
})
const selectedVideoSupportsNativeAudio = computed(() => {
  const config = selectedVideoConfig.value
  return supportsNativeAudio(config?.provider, bareModelName(videoModel.value) || configModels(config)[0])
})
const nativeRenderUnavailable = computed(() => audioMode.value === 'native' && !selectedVideoSupportsNativeAudio.value)
function unsupportedNativeModel(provider, model) {
  return audioMode.value === 'native' && !supportsNativeAudio(provider, model)
    ? t('audioIntegration.nativeUnsupported')
    : ''
}
const videoModelMenuOptions = computed(() => videoModelOptions.value.map(option => ({
  ...option, disabledReason: unsupportedNativeModel(option.provider, option.model),
})))
const hasMiniMaxNativeAudio = computed(() => videoModelOptions.value.some(
  option => option.provider === 'minimax' && supportsNativeAudio(option.provider, option.model),
))
const isWan3Video = computed(() => selectedVideoConfig.value?.provider === 'aliyun'
  || bareModelName(videoModel.value).startsWith('wan3.0-video'))

const isComfyPodVideo = computed(() => {
  const config = selectedVideoConfig.value
  return ['vastai', 'comfyui'].includes(config?.provider || '')
    || (config?.provider === 'runpod' && !(config.base_url || config.baseUrl || '').includes('api.runpod.ai/v2'))
})
function usesManagedVast(config) {
  const endpoint = config?.base_url || config?.baseUrl || ''
  return config?.provider === 'vastai' && (!endpoint || /^https?:\/\/console\.vast\.ai(?:[/:]|$)/i.test(endpoint))
}

async function refreshPostprocessedShot() {
  mergeAudioOpts.frame_rate = 60
  await refresh()
}
const refImageLimit = computed(() => isWan3Video.value ? 10 : 9)

// 本次生成的生效配置（模型/分辨率/时长），用于右侧小结与批量确认弹窗
const effectiveVideoModelLabel = computed(() => {
  const explicit = bareModelName(videoModel.value)
  if (explicit) return explicit
  return configModels(selectedVideoConfig.value)[0] || ''
})
const episodeResolutionLabel = computed(() =>
  resolutionOptions.value.find(o => o.key === episodeResolution.value)?.model || episodeResolution.value)
// 短档位标签（480p / 768P / 2K 等厂商原生档位），用于底部生效配置小结
const episodeResolutionShort = computed(() =>
  RESOLUTION_DISPLAY[resolutionProvider.value][episodeResolution.value] || episodeResolution.value)
function usesDrivenAudio(sb, isComfyProvider = isComfyPodVideo.value) {
  return isComfyProvider && audioMode.value !== 'native' && Boolean(sb?.audio_url || sb?.audioUrl)
}
function h3PresetForShot(sb, isComfy, workflow = h3Workflow.value) {
  if (!isComfy) return undefined
  if (audioMode.value === 'native') return 'h3_audio_driven'
  if (workflow === PI_H3_PRESET) return PI_H3_PRESET
  return usesDrivenAudio(sb, isComfy) ? 'h3_audio_driven' : undefined
}
function needsShotDialogueAudio(sb, isComfyProvider = isComfyPodVideo.value) {
  return isComfyProvider && audioMode.value !== 'native' && !!sb?.dialogue?.trim() && !usesDrivenAudio(sb, isComfyProvider)
}
const batchVideoTotalDuration = computed(() =>
  batchVideoTargets.value.reduce((sum, sb) => sum + (Number(sb.duration) || 5), 0))

function canSubmitBatchVideo(s) {
  return !isPendingVideo(s.id) && !needsShotDialogueAudio(s) && (
    (s.video_prompt || s.videoPrompt || '').trim() || getShotReferenceImages(s).length
    || s.first_frame_image || s.firstFrameImage || s.continuity_first_frame_image
  )
}
function selectBatchVideoShots(onlyMissing = false) {
  selectedVideoSbIds.value = batchVideoConfirm.value.shots
    .filter(shot => batchVideoEligibleIds.value.has(shot.id) && (!onlyMissing || !hasVid(shot)))
    .map(shot => shot.id)
}
function batchVideos() {
  const shots = [...sbs.value]
  batchVideoConfirm.value = { open: true, shots, prompts: false }
  selectBatchVideoShots(true)
}
function openVideoPromptSelection() {
  const shots = [...sbs.value]
  selectedVideoSbIds.value = shots.map(shot => shot.id)
  batchVideoConfirm.value = { open: true, shots, prompts: true }
}
async function retryFailedVideos() {
  await Promise.allSettled(sbs.value.filter(sb => canRecoverVideo(sb.id)).map(sb => recoverVideo(sb)))
}
async function executeBatchVideoTargets(targets, vastOptions = {}) {
  const configId = selectedVideoConfig.value?.id
  const model = bareModelName(videoModel.value) || undefined
  const vastConfigId = vastAutoConfigId.value
  const isVastProvider = selectedVideoConfig.value?.provider === 'vastai'
  const isComfyProvider = isComfyPodVideo.value
  const workflow = h3Workflow.value
  if (batchVideoSubmitting.value || episodeViewClosed) return
  batchVideoSubmitting.value = true
  let { vastInstanceId, vastOfferId } = vastOptions
  let activeShot
  let vastBatchHeld = false
  let vastBatchCompleted = false
  try {
    await waitForBatchBackend(() => loadGenTasks({ strict: true }))
    if (isVastProvider) {
      if (genTasks.value.some(task => task.type === 'video' && task.provider === 'vastai' &&
        ['pending', 'queued', 'processing'].includes(task.status))) {
        toast.info(t('episode.vid.batchWaitForActive'))
        return
      }
    }
    if (vastConfigId) {
      await waitForBatchBackend(() => settingsAPI.beginVastBatch(vastConfigId))
      vastBatchHeld = true
    }
    for (const sb of targets) {
      if (episodeViewClosed) return
      activeShot = sb
      let recoverId
      for (let attempt = 0; attempt < 2; attempt++) {
        let id
        if (recoverId) {
          await waitForBatchBackend(() => taskAPI.recover(recoverId))
          trackRenderNotification(recoverId, sb.id)
          id = recoverId
        } else {
          if (vastConfigId && !vastInstanceId && !vastOfferId) {
            vastInstanceId = await waitForBatchVastInstance(vastConfigId)
          }
          if (isPendingVideo(sb.id)) throw new Error(t('episode.vid.batchStatusUnavailable'))
          try {
            id = await genVid(sb, {
              silent: true, batchConfirmed: true, vastConfirmed: true, forceNew: true,
              configId, model, isComfyProvider, vastInstanceId, vastOfferId, workflow,
            })
          } catch (error) {
            const rejected = error instanceof ApiError && error.status >= 400 &&
              error.status < 500 && error.status !== 408 && error.status !== 409
            if (!rejected) throw new Error(t('episode.vid.batchStatusUnavailable'))
            if (attempt === 0 && !episodeViewClosed) continue
            throw new Error(mapError(error, { fallback: 'episode.vid.genFailed' }))
          }
          if (!id) throw new Error(t('episode.vid.batchStatusUnavailable'))
          vastOfferId = undefined
        }
        const result = await pollVideoGeneration(id, sb.id, true)
        if (episodeViewClosed) return
        if (result.status === 'completed') break
        if (result.status === 'cancelled') throw new Error(t('episode.vid.renderCancelled'))
        const code = result.errorCode || result.error_code
        recoverId = code !== 'generation_failed' && (result.taskId || result.task_id || result.resultUrl || result.result_url)
          ? id : undefined
        if (!recoverId && ['submission_unknown', 'comfy_tracking_unknown'].includes(code)) {
          throw new Error(t(code === 'submission_unknown' ? 'episode.recovery.unknownSubmission' : 'episode.recovery.renderStatusUnknown'))
        }
        if (attempt === 1) {
          throw new Error(mapError(result.errorMsg || result.error_msg, { fallback: 'episode.vid.genFailed' }))
        }
      }
    }
    vastBatchCompleted = !episodeViewClosed
    if (!episodeViewClosed) toast.success(t('episode.vid.batchCompleted', { n: targets.length }))
  } catch (error) {
    if (episodeViewClosed) return
    const { id, storyboard_number, storyboardNumber } = activeShot || {}
    const detail = error instanceof ApiError ? mapError(error) : error.message
    const body = activeShot
      ? t('episode.vid.batchStoppedAtShot', { n: storyboard_number ?? storyboardNumber ?? id, reason: detail })
      : detail
    const title = t('episode.vid.batchStopped')
    toast.error(title, { description: body, duration: 12000 })
    void $renderNotifications?.show({ title, body }, `episode-${epId.value}-batch`)
  } finally {
    try {
      if (vastBatchHeld && vastConfigId) {
        await settingsAPI.endVastBatch(vastConfigId, vastBatchCompleted && !episodeViewClosed).catch(() => {})
      }
      if (!episodeViewClosed) await refresh()
    } finally {
      batchVideoSubmitting.value = false
    }
  }
}

async function onVastPodReady({ instanceId }) {
  if (episodeViewClosed || batchVideoSubmitting.value || nativeRenderUnavailable.value) return
  const targets = sbs.value.filter(sb => canSubmitBatchVideo(sb) && !hasVid(sb))
  if (!targets.length) return
  if (!await confirmKeyframesForRender(targets)) return
  $renderNotifications?.requestPermission()
  toast.info(t('components.vastPod.autoRenderStarted', { n: targets.length }))
  await executeBatchVideoTargets(targets, { vastInstanceId: instanceId })
}

async function confirmBatchVideos() {
  const targets = batchVideoTargets.value
  const { prompts } = batchVideoConfirm.value
  batchVideoConfirm.value = { open: false, shots: [], prompts: false }
  if (prompts && targets.length) return batchVideoPrompts(targets.map(shot => shot.id))
  if (!targets.length || batchVideoSubmitting.value) return
  if (nativeRenderUnavailable.value) {
    toast.error(t('audioIntegration.nativeModelHelp'))
    return
  }
  if (!await confirmKeyframesForRender(targets)) return
  $renderNotifications?.requestPermission()
  const vastConfigId = vastAutoConfigId.value
  if (vastConfigId) {
    await withVastVideoPod(vastConfigId, vastOptions => executeBatchVideoTargets(targets, vastOptions), { batch: true })
  } else {
    await executeBatchVideoTargets(targets)
  }
}

// 配置变化后校验持久化的模型是否仍存在（配置被删/模型被移除时回退默认，避免把失效模型传给后端）
function pruneStaleModel(modelRef, optionsRef) {
  watch(optionsRef, opts => {
    if (!modelRef.value || !opts.length) return
    if (opts.some(o => o.key === modelRef.value)) return
    // 旧版本地存储只有裸模型名：能对上则升级为复合键，对不上回退默认
    const legacy = opts.filter(o => o.model === modelRef.value)
    modelRef.value = legacy.length ? legacy[0].key : ''
  }, { immediate: true })
}
pruneStaleModel(chatModel, textModelOptions)
pruneStaleModel(imageModel, imageModelOptions)
pruneStaleModel(videoModel, videoModelOptions)
const textModelMultiCfg = computed(() => hasMultiConfigs(textModelOptions.value))
const imageModelMultiCfg = computed(() => hasMultiConfigs(imageModelOptions.value))
const videoModelMultiCfg = computed(() => hasMultiConfigs(videoModelOptions.value))

// Production step helpers
// ========== 任务列表面板 ==========
async function loadGenTasks({ strict = false } = {}) {
  if (!epId.value) return
  try {
    const data = await taskAPI.listByEpisode(epId.value)
    genTasks.value = data?.tasks || []
    genMerges.value = data?.merges || []

    // 生成中/失败状态只存在内存里,页面刷新后丢失;从 sys_task 记录按分镜恢复,
    // 否则已失败的镜头刷新后会退化成"待生成"
    const videoTasks = genTasks.value.filter(t => t.type === 'video' && t.storyboard_id)
    // 每个分镜只取最新一条任务(created_at 降序、id 兜底),旧任务不干预当前状态
    const latestBySb = new Map()
    for (const t of videoTasks) {
      const prev = latestBySb.get(t.storyboard_id)
      if (!prev
        || String(t.created_at || '') > String(prev.created_at || '')
        || (String(t.created_at || '') === String(prev.created_at || '') && t.id > prev.id)) {
        latestBySb.set(t.storyboard_id, t)
      }
    }
    // pending/failed 全量重建而非与现有值并集——否则刷新恢复的"生成中"在任务失败后
    // 永不消退(videoTaskState 中 pending 优先于 failed,重试按钮还被禁用)
    const pending = new Set()
    const failed = {}
    for (const [sbId, t] of latestBySb) {
      if (t.status === 'processing') pending.add(sbId)
      // 分镜已有视频(失败后重试成功)时不再报历史错误
      else if (t.status === 'failed' && !hasVid(sbs.value.find(s => s.id === sbId))) failed[sbId] = t.error_msg || 'Task failed'
    }
    // 刚点击提交、任务记录尚未加载出来的本地状态保留,避免状态闪退
    for (const id of pendingVideoIds.value) if (!latestBySb.has(id)) pending.add(id)
    for (const id of Object.keys(failedVideoMessages.value)) {
      if (!latestBySb.has(Number(id))) failed[id] = failedVideoMessages.value[id]
    }
    pendingVideoIds.value = [...pending]
    failedVideoMessages.value = failed
  } catch (error) {
    if (strict) throw error
  }
}

function stopGenTasksPolling() {
  if (genTasksTimer) { clearInterval(genTasksTimer); genTasksTimer = null }
}

const resettingVideoTasks = ref(false)
const videoHistoryToReset = computed(() =>
  genTasks.value.filter(task => task.type === 'video'
    && ['completed', 'failed', 'cancelled'].includes(task.status))
)

async function resetVideoTaskHistory() {
  const tasks = videoHistoryToReset.value
  if (resettingVideoTasks.value || !tasks.length) return
  if (!window.confirm(t('episode.tasks.confirmReset', { n: tasks.length }))) return

  resettingVideoTasks.value = true
  try {
    const results = await Promise.allSettled(tasks.map(task => taskAPI.clearVideoHistory(task.id)))
    const removed = tasks.filter((_, index) => results[index].status === 'fulfilled')
    const removedIds = new Set(removed.map(task => task.id))
    genTasks.value = genTasks.value.filter(task => !removedIds.has(task.id))
    for (const task of removed) delete failedVideoMessages.value[task.storyboard_id]
    await loadGenTasks()

    if (removed.length) toast.success(t('episode.tasks.resetDone', { n: removed.length }))
    if (removed.length < tasks.length) toast.error(t('episode.tasks.resetIncomplete'))
  } finally {
    resettingVideoTasks.value = false
  }
}

const genTaskActiveCount = computed(() =>
  genTasks.value.filter(t => t.status === 'processing').length +
  genMerges.value.filter(m => m.status === 'processing' || m.status === 'pending').length
)
const genTaskDoneCount = computed(() =>
  genTasks.value.filter(t => t.status === 'completed').length +
  genMerges.value.filter(m => m.status === 'completed').length
)
const genTaskFailedCount = computed(() =>
  genTasks.value.filter(t => t.status === 'failed').length +
  genMerges.value.filter(m => m.status === 'failed').length
)

function genTaskTargetLabel(task) {
  if (task.storyboard_id) {
    const sb = sbs.value.find(x => x.id === task.storyboard_id)
    return t('episode.tasks.sbN', { n: sb?.storyboard_number ?? sb?.storyboardNumber ?? task.storyboard_id })
  }
  if (task.character_id) {
    const c = chars.value.find(x => x.id === task.character_id)
    return `${t('common.role')} · ${c?.name || task.character_id}`
  }
  if (task.scene_id) {
    const s = scenes.value.find(x => x.id === task.scene_id)
    return `${t('common.scene')} · ${s?.location || task.scene_id}`
  }
  if (task.prop_id) {
    const p = propItems.value.find(x => x.id === task.prop_id)
    return `${t('common.prop')} · ${p?.name || task.prop_id}`
  }
  return t('episode.tasks.generic')
}

// 统一行结构：image / video / merge 三类合并按时间倒序
const genTaskRows = computed(() => {
  const taskRows = genTasks.value.map(t => ({
    key: `task-${t.id}`,
    kind: t.type, // image | video
    id: t.id,
    targetLabel: genTaskTargetLabel(t),
    provider: t.provider || '',
    model: t.model || '',
    status: t.status || 'processing',
    errorMsg: t.error_msg || '',
    storyboardId: t.storyboard_id,
    recoverable: t.type === 'video' && t.error_code !== 'generation_failed' && !!(t.task_id || t.result_url),
    previewUrl: t.local_path || t.result_url || '',
    prompt: t.prompt || '',
    createdAt: t.created_at || '',
    completedAt: t.completed_at || '',
  }))
  const mergeRows = genMerges.value.map(m => ({
    key: `merge-${m.id}`,
    kind: 'merge',
    id: m.id,
    targetLabel: t('episode.tasks.fullMerge'),
    provider: m.provider || 'ffmpeg',
    model: m.model || '',
    status: m.status || 'pending',
    errorMsg: m.error_msg || '',
    previewUrl: m.merged_url || '',
    prompt: '',
    createdAt: m.created_at || '',
    completedAt: m.completed_at || '',
  }))
  return [...taskRows, ...mergeRows].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
})

function genTaskKindLabel(kind) {
  return kind === 'image' ? t('common.serviceType.image') : kind === 'video' ? t('common.serviceType.video') : t('episode.tasks.mergeKind')
}

function genTaskStatusLabel(status) {
  if (status === 'completed') return t('episode.status.done')
  if (status === 'cancelled') return t('episode.vid.renderCancelled')
  if (status === 'failed') return t('episode.status.failed')
  return t('episode.status.generating')
}

// 映射到现有 video-task-status 的样式类:is-done / is-pending / is-failed
function genTaskStateClass(status) {
  if (status === 'cancelled') return 'ready'
  if (status === 'completed') return 'done'
  if (status === 'failed') return 'failed'
  return 'pending'
}

// local_path 为站内相对路径补 '/',远端 result_url 原样使用
function genTaskPreviewSrc(url) {
  if (!url) return ''
  return /^https?:\/\//.test(url) ? url : '/' + url
}

function elapsedTaskTime(createdAt, completedAt) {
  const ms = Date.parse(completedAt) - Date.parse(createdAt)
  return Number.isFinite(ms) && ms >= 0 ? ms : null
}

function formatTaskTime(ms) {
  const seconds = Math.round(ms / 1000)
  const units = [
    [Math.floor(seconds / 3600), 'hour'],
    [Math.floor(seconds / 60) % 60, 'minute'],
    [seconds % 60, 'second'],
  ]
  return units.filter(([value, unit]) => value || (seconds === 0 && unit === 'second'))
    .map(([value, unit]) => new Intl.NumberFormat(locale.value, { style: 'unit', unit, unitDisplay: 'short' }).format(value))
    .join(' ')
}

function genTaskDuration(row) {
  const ms = elapsedTaskTime(row.createdAt, row.completedAt)
  return ms === null ? '' : formatTaskTime(ms)
}

const shotRenderHistory = computed(() => {
  const latest = new Map()
  const samples = new Map()
  for (const task of genTasks.value) {
    if (task.type !== 'video' || task.status !== 'completed' || !task.storyboard_id) continue
    const elapsed = elapsedTaskTime(task.created_at, task.completed_at)
    if (elapsed === null) continue

    let params
    try {
      params = JSON.parse(task.params || '{}') || {}
    } catch {
      params = {}
    }
    if (params.workflowPreset === 'lipsync_postpass' || params.audioDrivenMode === 'lipsync_postpass') continue

    const completed = Date.parse(task.completed_at)
    const previous = latest.get(task.storyboard_id)
    if (!previous || completed > previous.completed || (completed === previous.completed && task.id > previous.id)) {
      latest.set(task.storyboard_id, { id: task.id, completed, elapsed })
    }

    const duration = Number(params.duration)
    if (!Number.isFinite(duration) || duration <= 0 || !task.config_id || !task.model) continue
    const key = JSON.stringify([task.config_id, task.model, duration, params.workflowPreset || ''])
    if (!samples.has(key)) samples.set(key, [])
    samples.get(key).push(elapsed)
  }

  const estimates = new Map()
  for (const [key, durations] of samples) {
    durations.sort((a, b) => a - b)
    const middle = Math.floor(durations.length / 2)
    const median = durations.length % 2 ? durations[middle] : (durations[middle - 1] + durations[middle]) / 2
    estimates.set(key, { median, count: durations.length })
  }
  return { latest, estimates }
})

function shotRenderTiming(sb) {
  const { latest, estimates } = shotRenderHistory.value
  const last = latest.get(sb.id)
  const config = selectedVideoConfig.value
  const model = bareModelName(videoModel.value) || config?.model
  const preset = h3PresetForShot(sb, isComfyPodVideo.value) || ''
  const key = JSON.stringify([config?.id, model, Number(sb.duration || 10), preset])
  const estimate = config && model ? estimates.get(key) : null
  return {
    last: last ? t('episode.vid.renderTimingLast', { duration: formatTaskTime(last.elapsed) }) : '',
    estimate: estimate
      ? t('episode.vid.renderTimingEstimate', { duration: formatTaskTime(estimate.median), count: estimate.count })
      : '',
  }
}

// 后端任务在刷新/重启后仍可能运行，工作台持续同步，不依赖抽屉是否打开。
let refreshingTasks = false
watch(genTaskActiveCount, active => {
  stopGenTasksPolling()
  if (active > 0) genTasksTimer = setInterval(async () => {
    if (refreshingTasks) return
    refreshingTasks = true
    try { await refresh() } finally { refreshingTasks = false }
  }, 4000)
})

const productionBlockMessage = computed(() => {
  if (!scriptContent.value) return t('episode.prod.scriptFirst')
  return ''
})
const productionBlockActionLabel = computed(() => {
  if (!scriptContent.value) return t('episode.export.gotoScript')
  return t('episode.prod.goBack')
})
function goProductionBlockTarget() {
  if (!scriptContent.value) {
    panel.value = 'script'
    scriptStep.value = rawContent.value ? 1 : 0
    return
  }
  goMainStage('audio')
}
const stepLabels = computed(() => [t('episode.script.raw'), t('episode.script.rewrite')])

const charImgCount = computed(() => visualChars.value.filter(c => c.image_url || c.imageUrl).length)
const sceneImgCount = computed(() => scenes.value.filter(s => s.image_url || s.imageUrl).length)
const propImgCount = computed(() => propItems.value.filter(p => p.image_url || p.imageUrl).length)
const shotVidCount = computed(() => sbs.value.filter(s => s.video_url || s.videoUrl).length)
const approvedKeyframeCount = computed(() => sbs.value.filter(s => s.keyframe_review?.status === 'approved').length)
const visualCharTotal = computed(() => visualChars.value.length)
const pendingCharacterImageCount = computed(() => Math.max(visualCharTotal.value - charImgCount.value, 0))
const pendingSceneImageCount = computed(() => Math.max(scenes.value.length - sceneImgCount.value, 0))
const pendingAssetImageCount = computed(() => pendingCharacterImageCount.value + pendingSceneImageCount.value)
const assetTotalCount = computed(() => visualCharTotal.value + scenes.value.length + propItems.value.length)
const assetReadyCount = computed(() => charImgCount.value + sceneImgCount.value + propImgCount.value)

const prodTabDefs = computed(() => [
  { id: 'audio', label: audioStageName.value, icon: Volume2, badge: `${chars.value.length} Suara` },
  { id: 'assets', label: t('episode.prod.assets'), icon: FolderKanban, badge: assetTotalCount.value ? `${assetReadyCount.value}/${assetTotalCount.value}` : '' },
  { id: 'keyframes', label: t('keyframes.title'), icon: ImageIcon, badge: sbs.value.length ? `${approvedKeyframeCount.value}/${sbs.value.length}` : '' },
  { id: 'videos', label: t('episode.prod.videos'), icon: Clapperboard, badge: sbs.value.length ? `${shotVidCount.value}/${sbs.value.length}` : '' },
])

const mainStageDefs = computed(() => ([
  { id: 'script', label: t('episode.stage.script'), desc: t('episode.stage.scriptDesc'), icon: FileText },
  { id: 'audio', label: audioStageName.value, desc: audioMode.value === 'native' ? t('audioIntegration.native') : 'Dialog, suara tokoh, dan gerak bibir', icon: Volume2 },
  { id: 'assets', label: t('episode.prod.assets'), desc: t('episode.stage.assetsDesc'), icon: FolderKanban },
  { id: 'keyframes', label: t('keyframes.title'), desc: t('keyframes.checkHelp'), icon: ImageIcon },
  { id: 'videos', label: t('episode.stage.videos'), desc: t('episode.stage.videosDesc'), icon: Clapperboard },
  { id: 'export', label: t('episode.stage.export'), desc: t('episode.stage.exportDesc'), icon: Download },
]))

const sidebarSections = computed(() => ([
  {
    id: 'script',
    label: t('episode.stage.script'),
    items: [
      { key: 'script:raw', label: t('episode.script.raw'), desc: '', icon: FileText },
      { key: 'script:rewrite', label: t('episode.script.rewrite'), desc: '', icon: FileText },
    ],
  },
  {
    id: 'production',
    label: t('episode.stage.production'),
    items: [
      { key: 'prod:audio', label: audioStageName.value, desc: '', icon: Volume2 },
      { key: 'prod:assets', label: t('episode.prod.assets'), desc: '', icon: Users },
      { key: 'prod:keyframes', label: t('keyframes.title'), desc: '', icon: ImageIcon },
      { key: 'prod:videos', label: t('episode.prod.videos'), desc: '', icon: Clapperboard },
    ],
  },
  {
    id: 'export',
    label: t('episode.stage.export'),
    items: [
      { key: 'export:merge', label: t('episode.stage.mergeExport'), desc: '', icon: Download },
    ],
  },
]))

// 大环节状态:pending(未开始)/ active(进行中)/ done(已完成)/ none(不显示状态,导出用)
// 进行中 = 环节内有任意进度但未全部完成,或当前正处于该环节
function sectionState(sectionId) {
  if (sectionId === 'export') return 'none'
  const done = sectionId === 'script'
    ? mainStageDone('script')
    : mainStageDone('audio') && mainStageDone('assets') && mainStageDone('keyframes') && mainStageDone('videos')
  if (done) return 'done'

  const hasProgress = sectionId === 'script'
    ? !!(rawContent.value || scriptContent.value)
    : !!(chars.value.length || scenes.value.length || propItems.value.length || sbs.value.length || shotVidCount.value)
  const isCurrent = sectionId === 'script'
    ? panel.value === 'script'
    : panel.value === 'production'
  return (hasProgress || isCurrent) ? 'active' : 'pending'
}

const activeMainStage = computed(() => {
  if (panel.value === 'export') return 'export'
  if (panel.value === 'production') return prodTab.value
  return 'script'
})

function mainStageDone(stageId) {
  if (stageId === 'script') return !!scriptContent.value
  if (stageId === 'assets') return assetTotalCount.value > 0 && assetReadyCount.value === assetTotalCount.value
  if (stageId === 'keyframes') return sbs.value.length > 0 && approvedKeyframeCount.value === sbs.value.length
  if (stageId === 'videos') {
    return !!sbs.value.length && shotVidCount.value === sbs.value.length
  }
  if (stageId === 'audio') return sbs.value.length > 0 && (audioMode.value === 'native'
    ? selectedVideoSupportsNativeAudio.value
    : audioMasterStatus.value === 'locked' || (audioMasterStatus.value === 'unlocked' && !missingDialogueShots.value.length))
  if (stageId === 'export') return exportDone.value
  return false
}

function goMainStage(stageId) {
  if (stageId === 'script') {
    panel.value = 'script'
    scriptStep.value = Math.min(scriptStep.value, 1)
    return
  }
  if (stageId === 'audio' && scriptContent.value) return openAudio()
  if (productionTabs.includes(stageId)) {
    panel.value = 'production'
    prodTab.value = stageId
    return
  }
  panel.value = 'export'
}

const activeSubStepKey = computed(() => {
  if (panel.value === 'script') {
    if (scriptStep.value === 0) return 'script:raw'
    return 'script:rewrite'
  }
  if (panel.value === 'production') return `prod:${prodTab.value}`
  return 'export:merge'
})

const mainProgressSteps = computed(() => [
  { id: 'script', label: t('episode.stage.script') },
  { id: 'audio', label: audioStageName.value },
  { id: 'assets', label: t('episode.prod.assets') },
  { id: 'keyframes', label: t('keyframes.title') },
  { id: 'videos', label: t('episode.stage.videos') },
  { id: 'export', label: t('episode.stage.export') },
])
const currentMainIdx = computed(() => {
  const i = mainProgressSteps.value.findIndex(s => s.id === activeMainStage.value)
  return i < 0 ? 0 : i
})

function goSubStep(key) {
  if (key.startsWith('script:')) {
    panel.value = 'script'
    const stepMap = {
      'script:raw': 0,
      'script:rewrite': 1,
    }
    scriptStep.value = stepMap[key] ?? 0
    return
  }
  if (key.startsWith('prod:')) {
    goMainStage(key.slice(5))
    return
  }
  panel.value = 'export'
}

const pipelineTotal = 2
const pipelineProgress = computed(() =>
  ['script', 'production'].filter(id => sectionState(id) === 'done').length
)

const currentStageLabel = computed(() => {
  if (panel.value === 'script') return t('episode.stage.scriptStage', { step: stepLabels.value[scriptStep.value] })
  if (panel.value === 'production') return t('episode.stage.prodStage', { step: prodTabDefs.value[prodTabIdx.value]?.label || t('episode.stage.production') })
  return exportDone.value ? t('episode.stage.exportDone') : t('episode.stage.exportWaiting')
})

const currentMainStageLabel = computed(() => {
  const current = mainStageDefs.value.find(stage => stage.id === activeMainStage.value)
  return current?.label || t('episode.stage.workbench')
})

const currentSubStageLabel = computed(() => currentStageLabel.value)
const mobileSubSteps = computed(() => {
  if (panel.value === 'script') {
    return [
      { key: 'script:raw', label: t('episode.script.raw') },
      { key: 'script:rewrite', label: t('episode.script.rewrite') },
    ]
  }
  if (panel.value === 'production') {
    return prodTabDefs.value.map(item => ({
      key: `prod:${item.id}`,
      label: item.label,
      badge: item.badge,
    }))
  }
  return []
})

const totalDuration = computed(() => sbs.value.reduce((s, sb) => s + (sb.duration || 10), 0))
const selectedSb = ref(null)
const reviewNoteRevision = ref(0)
const shotReviewRevision = ref(0)
const shotDescriptionDrafts = ref({})
const shotDescriptionSaves = new Map()
const unconfirmedShotDescriptions = new Set()
const shotDescription = computed({
  get() {
    const shot = selectedSb.value
    return shot ? shotDescriptionDrafts.value[shot.id] ?? shot.description ?? '' : ''
  },
  set(value) {
    shotDescriptionDrafts.value[selectedSb.value.id] = value
  },
})
const selectedVideoPlayer = ref(null)
const shotDialoguePlayer = ref(null)
const selectedVideoRow = computed(() => allVideoTaskRows.value.find(task => task.id === selectedSb.value?.id))
const selectedVideoTaskNumber = computed(() => selectedVideoRow.value?.number ?? 1)
const selectedVideoTiming = computed(() => selectedSb.value ? shotRenderTiming(selectedSb.value) : {})

function saveShotDescription(shot) {
  const { id } = shot
  const description = shotDescriptionDrafts.value[id]
  const pending = shotDescriptionSaves.get(id)
  if (description === undefined || pending?.description === description) {
    return pending?.promise ?? Promise.resolve(true)
  }

  // Serialize saves so an older edit cannot reach the server after a newer one.
  const promise = Promise.resolve(pending?.promise).then(async () => {
    const current = sbs.value.find(sb => sb.id === id) || shot
    try {
      if (unconfirmedShotDescriptions.has(id) || description !== (current.description ?? '')) {
        await storyboardAPI.update(id, { description })
        unconfirmedShotDescriptions.delete(id)
        shot.description = description
        const latest = sbs.value.find(sb => sb.id === id)
        if (latest) latest.description = description
      }
      if (shotDescriptionSaves.get(id)?.promise === promise && shotDescriptionDrafts.value[id] === description) {
        delete shotDescriptionDrafts.value[id]
      }
      return true
    } catch (error) {
      unconfirmedShotDescriptions.add(id)
      toastError(error)
      return false
    } finally {
      if (shotDescriptionSaves.get(id)?.promise === promise) shotDescriptionSaves.delete(id)
    }
  })
  shotDescriptionSaves.set(id, { description, promise })
  return promise
}

function updateField(sb, field, value) {
  let val = value
  if (field === 'title' || field === 'video_prompt') {
    val = normalizeShotText(value)
  }
  const current = sb[field] ?? sb[toCamel(field)]
  if (current === val) return
  sb[field] = val
  const camelField = toCamel(field)
  if (camelField !== field) sb[camelField] = val
  storyboardAPI.update(sb.id, { [field]: val }).catch(e => toastError(e))
}

const continuityDrafts = reactive({})
const continuitySaves = reactive(new Map())
const shotContinuity = computed(() => {
  const shot = selectedSb.value
  return continuityDrafts[shot?.id] ?? {
    face: shot?.facial_continuity ?? '',
    visual: { start: '', change: '', end: '', customOpening: false, ...shot?.visual_continuity },
  }
})

async function saveShotContinuity(shot) {
  const { id } = shot
  const pending = continuitySaves.get(id)
  if (pending) {
    if (!await pending) return false
    return saveShotContinuity(shot)
  }
  const draft = continuityDrafts[id]
  if (draft === undefined) return true
  const { start, change, end, customOpening } = draft.visual
  const visual = { start: start.trim(), change: change.trim(), end: end.trim(), customOpening }
  const fields = { facial_continuity: draft.face.trim(), visual_continuity: visual }
  const save = (async () => {
    try {
      const result = await storyboardAPI.update(id, fields)
      const current = sbs.value.find(item => item.id === id)
      const update = { ...fields, keyframe_review: result.keyframe_review }
      Object.assign(shot, update)
      if (current && current !== shot) Object.assign(current, update)
      if (continuityDrafts[id] === draft) delete continuityDrafts[id]
      multishotOpeningRevision.value++
      return true
    } catch (error) {
      toastError(error)
      return false
    } finally {
      continuitySaves.delete(id)
    }
  })()
  continuitySaves.set(id, save)
  return save
}

async function refreshOpeningFrame() {
  await refresh()
  multishotOpeningRevision.value++
}

function toCamel(field) {
  return field.replace(/_([a-z])/g, (_, c) => c.toUpperCase())
}

function getStoryboardCharacterIds(sb) {
  return sb?.character_ids || sb?.characterIds || []
}

function getStoryboardCharacters(sb) {
  const ids = getStoryboardCharacterIds(sb)
  return visualChars.value.filter(char => ids.includes(char.id))
}

function getStoryboardScene(sb) {
  const sceneId = sb?.scene_id || sb?.sceneId
  if (!sceneId) return null
  return scenes.value.find(s => s.id === sceneId) || null
}

function isStoryboardCharacterSelected(sb, charId) {
  return getStoryboardCharacterIds(sb).includes(charId)
}

function toggleStoryboardCharacter(sb, charId) {
  const currentIds = getStoryboardCharacterIds(sb)
  const nextIds = currentIds.includes(charId)
    ? currentIds.filter(id => id !== charId)
    : [...currentIds, charId]
  updateField(sb, 'character_ids', nextIds)
}

function getStoryboardPropIds(sb) {
  return sb?.prop_ids || sb?.propIds || []
}

function getStoryboardProps(sb) {
  const ids = getStoryboardPropIds(sb)
  return propItems.value.filter(p => ids.includes(p.id))
}

function isStoryboardPropSelected(sb, propId) {
  return getStoryboardPropIds(sb).includes(propId)
}

function toggleStoryboardProp(sb, propId) {
  const currentIds = getStoryboardPropIds(sb)
  const nextIds = currentIds.includes(propId)
    ? currentIds.filter(id => id !== propId)
    : [...currentIds, propId]
  updateField(sb, 'prop_ids', nextIds)
}

function getSceneName(sb) {
  const scene = getStoryboardScene(sb)
  if (!scene) return ''
  return `${scene.location} · ${scene.time || t('episode.asset.noTime')}`
}

const sceneOptions = computed(() => [
  { label: t('episode.sb.unboundScene'), value: '' },
  ...scenes.value.map(s => ({ label: `${s.location} · ${s.time || t('episode.asset.noTime')}`, value: s.id })),
])


function sceneShotCount(sceneId) {
  return sbs.value.filter(sb => String(sb?.scene_id || sb?.sceneId || '') === String(sceneId)).length
}

watch(rawContent, v => { localRaw.value = v }, { immediate: true })
watch(scriptContent, v => { localScript.value = v }, { immediate: true })

async function refresh() {
  try {
    drama.value = await dramaAPI.get(dramaId)
    const ep = drama.value.episodes?.find(e => (e.episode_number || e.episodeNumber) === episodeNumber)
    if (ep) {
      episode.value = ep
      try { chars.value = await episodeAPI.characters(ep.id) } catch { chars.value = [] }
      try { scenes.value = await episodeAPI.scenes(ep.id) } catch { scenes.value = [] }
      try { propItems.value = await episodeAPI.props(ep.id) } catch { propItems.value = [] }
      const rawSbs = await episodeAPI.storyboards(ep.id)
      audioMasterStatus.value = rawSbs?.[0]?.audio_master_status ?? null
      sbs.value = (rawSbs || []).map(sb => ({
        ...sb,
        title: normalizeShotText(sb.title),
        videoPrompt: normalizeShotText(sb.videoPrompt),
        video_prompt: normalizeShotText(sb.video_prompt),
      }))
      selectedVideoSbIds.value = selectedVideoSbIds.value.filter(id => sbs.value.some(sb => sb.id === id))
      if (sbs.value.length) {
        const currentSelectedId = selectedSb.value?.id
        selectedSb.value = sbs.value.find(sb => sb.id === currentSelectedId) || sbs.value[0]
      } else {
        selectedSb.value = null
      }

      const epHasContent = !!(episode.value?.content)
      const epHasScript = !!(episode.value?.script_content || episode.value?.scriptContent)

      if (panelRestored) {
        // 已恢复到上次所在步骤，跳过自动重置（仅首次加载生效）
        panelRestored = false
      } else if (epHasScript || epHasContent) scriptStep.value = 1
      else scriptStep.value = 0
    }
  } catch (e) {
    toastError(e)
  }
  await Promise.all([loadGenTasks(), loadExportMerges()])
}

function saveRaw() { episodeAPI.update(epId.value, { content: localRaw.value }); episode.value.content = localRaw.value }
async function saveScr() {
  const script = localScript.value
  await episodeAPI.update(epId.value, { script_content: script })
  episode.value.script_content = script
}
const savingRewriteInput = ref(false)
async function doRewrite() {
  if (rn.value || savingRewriteInput.value || !epId.value) return
  savingRewriteInput.value = true
  try {
    await episodeAPI.update(epId.value, { content: localRaw.value })
    episode.value.content = localRaw.value
  } catch (error) {
    toastError(error)
    return
  } finally {
    savingRewriteInput.value = false
  }
  if (agentModeEnabled.value) return copyAgentEpisodePrompt('actionRewrite')
  const rewriteMessages = {
    id: writerBrief(audioMode.value) + '\nBaca sumber satu kali. Periksa format dan simpan seluruh naskah dengan save_script.',
    en: 'Please read the original novel/script, rewrite it into a formatted screenplay in English, and save it with save_script.',
    ja: '原作を読み込み、日本語のフォーマット済み脚本に書き直してsave_scriptで保存してください。',
    ko: '원작을 읽고 한국어 포맷 대본으로 각색한 뒤 save_script로 저장하세요.',
    zh: '请读取剧本并改写为中文格式化剧本，然后保存',
  }
  const currentLang = outputLanguage.value || 'id'
  const msg = rewriteMessages[currentLang] || rewriteMessages.en
  runAgent('script_rewriter', msg, dramaId, epId.value, onScriptReady, chatModelOverride(), chatConfigId())
}
const preparingAudio = ref(false)
async function onScriptReady() {
  await refresh()
  if (panel.value === 'script' && scriptContent.value) {
    if (outputLanguage.value === 'id' && sbs.value.length) {
      toast.warning('Naskah tersimpan. Papan cerita lama tetap tersimpan. Cocokkan dialog sebelum render.')
      return
    }
    await openAudio(false)
  }
}

async function openAudio(saveChanges = true) {
  if (preparingAudio.value || !epId.value) return
  preparingAudio.value = true
  try {
    if (saveChanges && localScript.value.trim() && localScript.value !== scriptContent.value) await saveScr()
    if (!sbs.value.length) {
      const { created } = await episodeAPI.prepareAudio(epId.value)
      await refresh()
      if (created) toast.success(t('episode.prod.audioPrepared', { n: created }))
    }
    panel.value = 'production'
    prodTab.value = 'audio'
    return true
  } catch (error) {
    toastError(error)
  } finally {
    preparingAudio.value = false
  }
}

async function skipRewrite() {
  const raw = (localRaw.value || rawContent.value || '').trim()
  if (!raw) {
    toast.warning(t('episode.script.rawRequired'))
    return
  }
  localScript.value = raw
  if (await openAudio()) toast.success(t('episode.script.skipDone'))
}
// 资产提取：按类型独立的异步任务（后端任务表驱动），三类可并行；前端轮询状态直到完成
// label 渲染时求值（语言切换即时生效），key 为逻辑值
const EXTRACT_TARGETS = computed(() => [
  { key: 'characters', label: t('common.role') },
  { key: 'scenes', label: t('common.scene') },
  { key: 'props', label: t('common.prop') },
])
const extractingTargets = ref([])
const extractingLabels = computed(() => EXTRACT_TARGETS.value.filter(x => extractingTargets.value.includes(x.key)).map(x => x.label).join(t('common.listJoin')))
function isExtracting(target) { return extractingTargets.value.includes(target) }

async function doExtract(target) {
  if (isExtracting(target) || !epId.value) return
  if (agentModeEnabled.value) return copyAgentEpisodePrompt('actionAssetType', { kind: target })
  extractingTargets.value.push(target)
  try {
    if (localScript.value !== scriptContent.value) await saveScr()
  } catch (error) {
    extractingTargets.value = extractingTargets.value.filter(x => x !== target)
    toastError(error)
    return
  }
  episodeAPI.extract(epId.value, target, chatModelOverride(), chatConfigId())
    .then(() => pollExtractStatus(target))
    .catch(e => {
      extractingTargets.value = extractingTargets.value.filter(x => x !== target)
      toastError(e)
    })
}
function doExtractAll() {
  if (agentModeEnabled.value) return copyAgentEpisodePrompt('actionAssets')
  EXTRACT_TARGETS.value.forEach(x => doExtract(x.key))
}

function pollExtractStatus(target, attempts = 150) {
  const label = EXTRACT_TARGETS.value.find(x => x.key === target)?.label || target
  const tick = async (left) => {
    try {
      const st = await episodeAPI.extractStatus(epId.value)
      const task = st?.[target]
      if (task && task.status !== 'running') {
        extractingTargets.value = extractingTargets.value.filter(x => x !== target)
        if (task.status === 'done') {
          toast.success(t('episode.extract.done', { type: label }))
          await refresh()
        } else {
          toastError(task.error, { fallback: 'episode.extract.failed' })
        }
        return
      }
    } catch {}
    if (left > 0) setTimeout(() => tick(left - 1), 2500)
    else {
      extractingTargets.value = extractingTargets.value.filter(x => x !== target)
      toast.warning(t('errors.timeout'))
    }
  }
  setTimeout(() => tick(attempts), 2500)
}

/** 页面加载后恢复仍在运行的提取任务状态（刷新页面不丢进度展示） */
async function syncExtractStatus() {
  if (!epId.value) return
  try {
    const st = await episodeAPI.extractStatus(epId.value)
    for (const x of EXTRACT_TARGETS.value) {
      if (st?.[x.key]?.status === 'running' && !isExtracting(x.key)) {
        extractingTargets.value.push(x.key)
        pollExtractStatus(x.key)
      }
    }
  } catch {}
  try {
    const vp = await episodeAPI.videoPromptsStatus(epId.value)
    if (vp?.status === 'running' && !videoPromptBatch.value.running) {
      videoPromptBatch.value = { running: true, total: vp.total || 0, completed: vp.completed || 0 }
      pollVideoPromptBatch()
    }
  } catch {}
}

// ─── 批量视频提示词：后端异步逐分镜生成，前端轮询进度 ──────────
const videoPromptBatch = ref({ running: false, total: 0, completed: 0 })
const videoPromptBatchSubmitting = ref(false)
// 单个视频提示词生成：按分镜 ID 跟踪，允许不同分镜并行生成（不走全局 rn 锁）
const videoPromptGeneratingIds = ref([])
async function batchVideoPrompts(ids) {
  if (videoPromptBatch.value.running || videoPromptBatchSubmitting.value || !epId.value) return
  if (!sbs.value.length) { toast.warning(t('episode.sb.breakFirst')); return }
  videoPromptBatchSubmitting.value = true
  const feedback = startAiFeedback('prompts')
  try {
    const shots = ids?.length ? sbs.value.filter(shot => ids.includes(shot.id)) : sbs.value
    const saved = await Promise.all(shots.map(saveShotDescription))
    if (saved.includes(false)) { feedback.dismiss(); return }
    const res = await episodeAPI.generateVideoPrompts(epId.value, chatModelOverride(), chatConfigId(), ids)
    if (!res?.total) {
      if (res?.already_running) {
        videoPromptBatch.value = { running: true, total: 0, completed: 0 }
        pollVideoPromptBatch(undefined, feedback)
      } else {
        feedback.dismiss()
        toast.info(ids ? t('episode.sb.selectedMissing') : t('episode.sb.allHavePrompts'))
      }
      return
    }
    videoPromptBatch.value = { running: true, total: res.total, completed: 0 }
    pollVideoPromptBatch(undefined, feedback)
  } catch (e) {
    feedback.failure(e)
  } finally {
    videoPromptBatchSubmitting.value = false
  }
}

function pollVideoPromptBatch(attempts = 240, feedback) {
  const tick = async (left) => {
    try {
      const st = await episodeAPI.videoPromptsStatus(epId.value)
      if (st && st.status !== 'running') {
        videoPromptBatch.value = { running: false, total: 0, completed: 0 }
        await refresh()
        if (st.status === 'done') {
          if (st.failed) {
            if (feedback) feedback.failure(t('episode.sb.batchDoneFailed', { n: st.failed }))
            else toast.warning(t('episode.sb.batchDoneFailed', { n: st.failed }))
          } else if (feedback) feedback.success()
          else toast.success(t('episode.sb.batchDone'))
        } else {
          if (feedback) feedback.failure(st.error)
          else toastError(st.error, { fallback: 'episode.sb.batchFailed' })
        }
        return
      }
      if (st) {
        const prev = videoPromptBatch.value.completed
        videoPromptBatch.value = { running: true, total: st.total || 0, completed: st.completed || 0 }
        if ((st.completed || 0) !== prev) await refresh() // 每完成一条刷新，提示词逐步出现
      }
    } catch {}
    if (left > 0) setTimeout(() => tick(left - 1), 2500)
    else {
      videoPromptBatch.value = { running: false, total: 0, completed: 0 }
      if (feedback) feedback.warning()
      else toast.warning(t('errors.timeout'))
    }
  }
  setTimeout(() => tick(attempts), 2500)
}
function doBreakdown() {
  if (rn.value || !epId.value) return
  if (agentModeEnabled.value) return copyAgentEpisodePrompt('actionStoryboard')
  const charList = chars.value.length
    ? chars.value.map(c => `${c.name}(ID:${c.id})`).join('、')
    : (outputLanguage.value === 'id' ? '（Belum ada karakter di episode ini）' : outputLanguage.value === 'en' ? '(No characters in this episode yet)' : '（当前集还没有角色）')
  const sceneList = scenes.value.length
    ? scenes.value.map(s => `${s.location} · ${s.time || (outputLanguage.value === 'id' ? 'Waktu belum diatur' : outputLanguage.value === 'en' ? 'Time unset' : '未设时间')}(ID:${s.id})`).join('、')
    : (outputLanguage.value === 'id' ? '（Belum ada adegan di episode ini）' : outputLanguage.value === 'en' ? '(No scenes in this episode yet)' : '（当前集还没有场景）')
  const propList = propItems.value.length
    ? propItems.value.map(p => `${p.name}(ID:${p.id})`).join('、')
    : (outputLanguage.value === 'id' ? '（Belum ada properti di episode ini）' : outputLanguage.value === 'en' ? '(No props in this episode yet)' : '（当前集还没有道具）')

  let promptMsg = ''
  if (outputLanguage.value === 'id') {
    promptMsg = `Silakan baca naskah episode saat ini dan pecah menjadi baris storyboard, satu baris untuk SATU potongan kamera, serta buatkan video_prompt sekaligus untuk setiap baris.
Model video saat ini: ${effectiveVideoModelLabel.value}. Sesuaikan video_prompt dengan karakteristik visual model tersebut.

Karakter yang ada di episode: ${charList}
Adegan yang ada di episode: ${sceneList}
Properti yang ada di episode: ${propList}

Tulis deskripsi, image_prompt, video_prompt dan arahan audio dalam bahasa Indonesia. Pertahankan istilah teknis, nama aset dan ucapan naskah.
${audioMode.value === 'native' ? 'Video dengan audio bawaan. Sisakan waktu untuk pengucapan dan jeda alami.' : 'Ikuti waktu Audio Induk jika tersedia. Jangan mengarang waktu rekaman.'}

Aturan format dan pengikatan (SANGAT PENTING):
- Satu baris = satu potongan kamera. Jangan menggabungkan beberapa potongan, sudut, atau sub-shot dalam satu baris dan jangan memakai penanda 【Shot N】 di description. Pergantian penutur, reaksi, atau sudut baru menjadi baris baru.
- Isi shot_type, angle, movement, duration, description, result, dialogue, image_prompt, dan video_prompt dengan lengkap.
- Samakan kamera gambar pembuka dan video. Untuk penutur yang terlihat, utamakan Medium Close-up setinggi mata dari dada ke atas, wajah 35–45% tinggi gambar, mata dan bibir tajam, latar lembut, kamera stabil. Gunakan Close-up untuk emosi atau reaksi dan sudut balik saat penutur berganti. Untuk berjalan tanpa dialog gunakan Medium Shot.
- Untuk dialog, pilih satu shot_type dari Medium Close-up, Close-up, atau Extreme Close-up kecuali pengguna meminta kamera khusus. Jika diminta, ikuti arahan itu di shot_type dan image_prompt serta tambahkan baris "Kamera: ukuran shot dan arahan" di video_prompt.
- Simpan dialog di dialogue dengan format Nama: "ucapan", satu penutur per baris, nama persis dari daftar karakter, dan urutan kalimat sesuai naskah. Pertahankan penanda (O.S.) dan Narration:; jangan menampilkan mulut penutur di luar frame.
- Tulis kondisi pembuka dan urutan aksi yang terlihat di description. Letakkan menoleh, menunduk, tersenyum, atau meraih properti di jeda, bukan di tengah suku kata. Catat posisi kiri/kanan layar, arah hadap, latar, dan kondisi akhir di result untuk baris berikutnya.
- Arahkan pandangan ke lawan bicara atau objek, bukan ke lensa. Untuk dua tokoh duduk bersebelahan, gunakan satu shot frontal dengan kepala saling menoleh dan pertahankan arah layar saat potong.
- Setiap baris harus mengikat character_ids dari daftar karakter di atas jika karakternya muncul.
- Setiap baris sedapat mungkin mencocokkan scene_id dari daftar adegan di atas.
- Ikat prop_ids jika ada properti kunci yang muncul.
- Hanya shot lingkungan kosong murni yang boleh tanpa karakter.`
  } else if (outputLanguage.value === 'en') {
    promptMsg = `Please break down the script of this episode into storyboard rows — one row per SINGLE camera cut — and generate video_prompt for each row simultaneously.
Video model: ${effectiveVideoModelLabel.value}. Adjust video_prompt to this model's visual characteristics.

Existing characters: ${charList}
Existing scenes: ${sceneList}
Existing props: ${propList}

Binding & formatting requirements (MANDATORY):
- One row = one camera cut. Never combine several cuts, angles, or sub-shots in one row, and never use 【Shot N】 markers in description. A speaker change, a reaction, or a new angle becomes a new row.
- Fill shot_type, angle, movement, duration, description, result, dialogue, image_prompt, and video_prompt completely.
- Match the opening and video framing. Prefer a steady eye-level Medium Close-up for visible speakers, chest up, face 35–45% of frame height, sharp eyes and lips, soft background. Use Close-up for emotion and reactions, reverse angles on speaker changes and Medium Shot for silent walking.
- Use one Medium Close-up, Close-up, or Extreme Close-up for dialogue unless the user requests another framing. For an explicit request match shot_type and image_prompt and add a separate "Camera: shot size and direction" line in video_prompt.
- Keep dialogue in the dialogue field as Name: "line", one speaker per row, exact character names, and source wording order. Preserve (O.S.) and Narration: markers; never show the off-screen speaker's mouth moving.
- Write the opening condition and ordered visible action in description. Put turning, lowering the head, smiling, or reaching for a prop in pauses, not in the middle of a syllable. Record screen-left/right position, facing direction, background, and the closing condition in result for the next row.
- Direct eyelines to the conversation partner or object, never into the lens. For two characters seated side by side, use a single frontal shot with heads turned toward each other and preserve screen direction across the cut.
- Bind character_ids from the existing characters list whenever characters appear.
- Match scene_id from existing scenes where applicable.
- Bind prop_ids if key props appear.
- Only pure empty environmental shots may omit characters.`
  } else {
    promptMsg = `请基于当前集剧本拆分分镜，一行只对应一个镜头，并为每一行同时生成 video_prompt（视频生成提示词）。
本次视频模型：${effectiveVideoModelLabel.value}，请按该模型的画面特性生成 video_prompt。

当前集已有角色：${charList}
当前集已有场景：${sceneList}
当前集已有道具：${propList}

绑定与格式要求（必须遵守）：
- 一行只对应一个镜头，不得在一行内合并多个镜头、角度或子镜头，description 中不得使用【Shot N】子镜头标记。说话人切换、反应或新角度都必须另起一行。
- 完整填写 shot_type、angle、movement、duration、description、result、dialogue、image_prompt、video_prompt。
- 首帧和视频保持一致。出镜说话者优先使用平视、稳定的胸部以上中近景，脸部占画面高度的35–45%，眼睛和嘴唇清晰，背景柔和。情绪与反应用特写，换人说话时用反打，无对白行走用中景。
- 对话默认选用 Medium Close-up、Close-up 或 Extreme Close-up。用户指定镜头时优先遵循要求，保持 shot_type 和 image_prompt 一致，并在 video_prompt 中单独写一行“镜头：景别与运镜要求”。
- 对话写入 dialogue，格式为 角色名：台词，一行一个说话人，角色名必须来自上方列表，台词顺序与剧本一致。保留 (O.S.) 与 Narration: 标记；不要让画外说话人的嘴部动作出现在画面中。
- description 写开场状态和可见动作顺序。转头、低头、微笑、伸手拿道具等动作放在停顿处，不要切在音节中间。在 result 中记录画面左右位置、朝向、背景和结束状态，供下一行衔接。
- 视线看向对话对象或相关物体，不看镜头。两人并排坐时使用单一正面镜头，头部转向对方，并在切换镜头时保持画面方向。
- 每个镜头必须根据剧本内容，从上述当前集已有角色中选出出场的角色绑定 character_ids（ID 必须来自上述列表；有角色出场就必须绑定，不要遗漏）
- 每个镜头尽量匹配上述已有场景填写 scene_id（ID 必须来自上述列表），不要凭空创造新场景
- 每个镜头出现关键道具（被使用、交接、特写或在画面中明显可见）时，从上述当前集已有道具中绑定 prop_ids（ID 必须来自上述列表）；没有道具出现可传空数组
- 只有纯环境空镜头才可以不绑定角色`
  }

  runAgent('storyboard_breaker', promptMsg, dramaId, epId.value, onBreakdownDone, chatModelOverride(), chatConfigId())
}

/** 拆分完成后刷新并自动补齐缺失的视频提示词（兜住 Agent 漏写/截断） */
async function onBreakdownDone() {
  await refresh()
  const missing = sbs.value.filter(sb => !(sb.video_prompt || sb.videoPrompt || '').trim())
  if (!sbs.value.length) throw new Error(t('aiFeedback.noScenes'))
  if (missing.length) void batchVideoPrompts()
}

// 按需为单个分镜生成视频提示词：由 prompt_generator 读取分镜字段生成并保存到 video_prompt
async function genVideoPrompt(sb) {
  if (!sb || videoPromptGeneratingIds.value.includes(sb.id)) return
  const idx = sbs.value.indexOf(sb) + 1
  const cfg = selectedVideoConfig.value
  const label = cfg ? `${cfg.name} (${cfg.provider})` : '默认'
  const charNames = getStoryboardCharacters(sb).map(c => c.name).join('、') || '无'
  const propNames = getStoryboardProps(sb).map(p => p.name).join('、') || '无'
  videoPromptGeneratingIds.value.push(sb.id)
  let genMsg = ''
  if (outputLanguage.value === 'id') {
    genMsg = `Silakan buatkan video_prompt untuk storyboard #${idx}(ID:${sb.id}). Model video: ${label}.
Info storyboard: durasi ${sb.duration || 10}s; adegan: ${getSceneName(sb) || 'Belum diikat'}; karakter: ${charNames}; properti: ${propNames}.

Panggil read_storyboard_context. Tulis video_prompt dalam bahasa Indonesia untuk satu potongan kamera. Urutkan aksi dari awal hingga akhir sesuai durasi, pertahankan ucapan, (O.S.) dan waktu dialog yang tersedia. Gunakan @NamaKarakter / @NamaAdegan / @NamaProperti persis sesuai daftar. Simpan dengan update_storyboard.`
  } else if (outputLanguage.value === 'en') {
    genMsg = `Please generate video_prompt for storyboard #${idx}(ID:${sb.id}). Video model: ${label}.
Storyboard info: duration ${sb.duration || 10}s; scene: ${getSceneName(sb) || 'None'}; characters: ${charNames}; props: ${propNames}.

Call read_storyboard_context to read the visual description (containing sub-shots 【Shot N】 and dialogue/narration), atmosphere, and duration. Produce video_prompt with consecutive time ranges paced for the action and dialogue, from 0 to the storyboard duration, use @CharacterName / @SceneName / @PropName, then save with update_storyboard. DO NOT use Chinese characters like 【镜头}.`
  } else {
    genMsg = `请为分镜 #${idx}(ID:${sb.id})生成视频提示词(video_prompt)。视频模型:${label},请根据该模型的画面特性生成。

该分镜信息:时长 ${sb.duration || 10}s;场景:${getSceneName(sb) || '未绑定'};角色:${charNames};道具:${propNames}。

请先调用 read_storyboard_context 获取该分镜的画面描述(含【Shot N】或【镜头N】子镜头与台词/旁白)、氛围及时长,据此生成 video_prompt(按动作和台词长短划分连续时间段并逐行书写，从0秒到分镜总时长、用 @角色名/@场景名/@道具名 引用参考素材；段落内允许多镜头切镜,但不跨场景,切镜点对齐 description 的子镜头结构),然后调用 update_storyboard 保存到分镜 ID:${sb.id}。只更新 video_prompt 字段,不要改动其他字段,不要重新拆分整集。`
  }

  const feedback = startAiFeedback('prompt', { n: idx })
  try {
    if (!await saveShotDescription(sb)) { feedback.dismiss(); return }
    await api.post(`/agent/prompt_generator/chat`, {
      message: genMsg,
      drama_id: dramaId,
      episode_id: epId.value,
      model: chatModelOverride() || undefined,
      config_id: chatConfigId() || undefined,
    })
    feedback.success()
    await refresh()
  } catch (e) {
    feedback.failure(e)
  } finally {
    videoPromptGeneratingIds.value = videoPromptGeneratingIds.value.filter(id => id !== sb.id)
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function watchAsyncResult(check, attempts = 24, delay = 2500, onTimeout) {
  void (async () => {
    for (let i = 0; i < attempts; i++) {
      await sleep(delay)
      // refresh() 偶发网络错误不应让轮询整体崩溃退出（#136：6 个调用点
      // 都没兜底，refresh 一次失败即提前停止 pending 永不清理）
      try { await refresh() } catch { /* 静默，不影响下一轮 */ }
      if (check()) return
    }
    // 轮询耗尽仍未完成：清掉本次挂的 pending 状态，避免「一直显示生成中」
    // 但图片没出来（#136）。onTimeout 由调用方传，负责 toast/记录失败等。
    try { onTimeout?.() } catch { /* 清理回调本身不应再抛 */ }
    toast.warning(t('errors.timeout'))
  })()
}

function assetImageOptions(kind) {
  return {
    character: { api: characterAPI, items: visualChars, pending: pendingCharImageIds, empty: 'allCharsDone' },
    scene: { api: sceneAPI, items: scenes, pending: pendingSceneImageIds, empty: 'allScenesDone' },
    prop: { api: propAPI, items: propItems, pending: pendingPropImageIds, empty: 'allPropsDone' },
  }[kind]
}

const refreshingAssets = ref(false)
async function refreshAgentAssets() {
  const id = epId.value
  refreshingAssets.value = true
  try {
    const results = await Promise.all([episodeAPI.characters(id), episodeAPI.scenes(id), episodeAPI.props(id)])
    if (epId.value !== id) return
    chars.value = results[0]
    scenes.value = results[1]
    propItems.value = results[2]
  } catch (error) { toastError(error) }
  finally { refreshingAssets.value = false }
}

const missingAssetGroups = computed(() => ['character', 'scene', 'prop'].map(kind => {
  const { items, pending } = assetImageOptions(kind)
  const ids = items.value.filter(item => !item.image_url && !item.imageUrl && !pending.value.includes(item.id)).map(item => item.id)
  return { kind, ids }
}))
const missingAssetCount = computed(() => missingAssetGroups.value.reduce((sum, group) => sum + group.ids.length, 0))

function copyAssetImageTask(groups = missingAssetGroups.value) {
  const scope = groups.filter(group => group.ids.length).map(group => group.kind + ' IDs ' + group.ids.join(', ')).join(' | ')
  if (scope && epId.value) return copyAgentEpisodePrompt('actionImages', { scope })
}

async function createAssetImages(kind, ids) {
  const { api: assets, pending } = assetImageOptions(kind)
  const targets = ids.filter(id => !pending.value.includes(id))
  if (!targets.length) return
  if (agentModeEnabled.value) return copyAssetImageTask([{ kind, ids: targets }])
  pending.value.push(...targets)
  const feedback = startAiFeedback('images', { n: targets.length })
  const model = bareModelName(imageModel.value) || undefined
  const config = ownerConfigId(imageModelOptions.value, imageModel.value)
  const episodeId = epId.value
  try {
    const settings = [episodeId, model, config, chatModelOverride(), chatConfigId()]
    let jobs
    if (kind === 'character' && targets.length > 1) {
      const batch = await characterAPI.batchImages(targets, ...settings)
      jobs = batch.ids.map(id => waitForAiTask(id))
    } else {
      jobs = targets.map(async id => {
        const task = await assets.generateImage(id, ...settings)
        return await waitForAiTask(task.image_generation_id)
      })
    }
    const results = await Promise.allSettled(jobs)
    await refresh()
    const tasks = results.filter(item => item.status === 'fulfilled').map(item => item.value)
    const detail = { done: tasks.filter(task => task?.status === 'completed').length, total: targets.length }
    const rejected = results.find(item => item.status === 'rejected')
    const failed = tasks.find(task => task?.status === 'failed')
    if (rejected || failed || results.length < targets.length) {
      feedback.failure(rejected?.reason ?? failed?.error_msg ?? failed?.errorMsg
        ?? t('aiFeedback.imageBatchIncomplete', detail))
    } else if (tasks.some(task => !task)) feedback.warning()
    else if (tasks.some(task => task?.status === 'cancelled')) feedback.cancelled()
    else feedback.success()
  } catch (error) {
    feedback.failure(error)
  } finally {
    pending.value = pending.value.filter(id => !targets.includes(id))
  }
}

function genCharImg(id) { return createAssetImages('character', [id]) }
function genSceneImg(id) { return createAssetImages('scene', [id]) }
function genPropImg(id) { return createAssetImages('prop', [id]) }
function isPendingPropImage(id) { return pendingPropImageIds.value.includes(id) }

function batchAssetImages(kind) {
  const { items, empty } = assetImageOptions(kind)
  const ids = items.value.filter(item => !(item.image_url || item.imageUrl)).map(item => item.id)
  if (ids.length) return createAssetImages(kind, ids)
  toast.info(t('episode.image.' + empty))
}
function batchCharImages() { return batchAssetImages('character') }
function batchSceneImages() { return batchAssetImages('scene') }
function batchPropImages() { return batchAssetImages('prop') }
function getVideoUrl(s) { return s?.video_url || s?.videoUrl || s?.composed_video_url || s?.composedVideoUrl || null }
function getPlaybackVideoUrl(s) { if (audioMode.value === 'native') return s?.video_url || s?.videoUrl || null; return s?.composed_video_url || s?.composedVideoUrl || s?.lip_sync_video_url || s?.lipSyncVideoUrl || getVideoUrl(s) }
function hasVid(s) { return !!getVideoUrl(s) }
function exportVideoUrl(s) {
  if (audioMode.value === 'native') return s?.video_url || s?.videoUrl
  if (mergeAudioOpts.use_mixed_audio) return getPlaybackVideoUrl(s)
  return getVideoUrl(s)
}

// ===== 分镜视频历史（一个分镜可能生成多个视频,sys_task 留存全部记录）=====
const sbVideoHistory = ref([])
const previewVideoUrl = ref('') // 空表示当前分镜；历史视频可以是本地路径或远程 URL
const playerLoadFailed = ref(false)
function videoSourceUrl(value) {
  if (!value) return ''
  return /^https?:\/\//i.test(value) ? value : '/' + value.replace(/^\/+/, '')
}
// 未保存完成的新结果先在线播放；下载完成后 refresh 回写的本地视频自动接替。
// 不把临时签名 URL 写入分镜主视频，避免影响本地拼接导出。
const playerVideoUrl = computed(() => {
  if (previewVideoUrl.value) return videoSourceUrl(previewVideoUrl.value)
  const task = latestVideoTask(selectedSb.value?.id)
  const pendingResult = task && task.status !== 'completed' ? taskVideoPath(task) : ''
  return videoSourceUrl(pendingResult || getPlaybackVideoUrl(selectedSb.value))
})
const playerIsRemote = computed(() => /^https?:\/\//i.test(playerVideoUrl.value))
watch(playerVideoUrl, () => { playerLoadFailed.value = false })

// 注意:/tasks 返回原始行(camelCase),/episodes/:id/generation-tasks 返回 snake_case,两种命名都兼容
function taskVideoPath(t) { return t?.local_path || t?.localPath || t?.result_url || t?.resultUrl || '' }
function taskCreatedAt(t) { return t?.created_at || t?.createdAt || '' }
function isCurrentVideo(t) { const p = taskVideoPath(t); return !!p && p === getVideoUrl(selectedSb.value) }

watch([() => selectedSb.value?.id, () => getVideoUrl(selectedSb.value)], async ([storyboardId], _, onCleanup) => {
  previewVideoUrl.value = ''
  sbVideoHistory.value = []
  if (!storyboardId) return
  let current = true
  onCleanup(() => { current = false })
  try {
    const rows = await taskAPI.list({ type: 'video', storyboard_id: storyboardId })
    if (!current) return
    sbVideoHistory.value = (Array.isArray(rows) ? rows : [])
      .filter(t => t.status === 'completed' && taskVideoPath(t))
      .sort((a, b) => taskCreatedAt(b).localeCompare(taskCreatedAt(a)))
  } catch { /* The selected shot remains playable without its render history. */ }
}, { flush: 'sync' })

function previewHistoryVideo(t) {
  if ((t.storyboard_id ?? t.storyboardId) !== selectedSb.value?.id) return
  previewVideoUrl.value = isCurrentVideo(t) ? '' : taskVideoPath(t)
}

async function setAsMainVideo() {
  const sb = selectedSb.value
  if (!sb || !previewVideoUrl.value || playerIsRemote.value) return
  try {
    await storyboardAPI.update(sb.id, { video_url: previewVideoUrl.value })
    sb.video_url = previewVideoUrl.value
    sb.videoUrl = previewVideoUrl.value
    toast.success(t('episode.vid.setMainDone'))
  } catch (e) { toastError(e, { fallback: 'episode.vid.setMainFailed' }) }
}

async function removeHistoryVideo(t) {
  try {
    await taskAPI.del(t.id)
    sbVideoHistory.value = sbVideoHistory.value.filter(x => x.id !== t.id)
    if (previewVideoUrl.value === taskVideoPath(t)) previewVideoUrl.value = ''
    toast.success(t('episode.vid.historyDeleted'))
  } catch (e) { toastError(e, { fallback: 'common.deleteFailed' }) }
}

function formatHistoryTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const p = n => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function getEpisodeReferenceNames() {
  return [...visualChars.value.map(c => c.name), ...propItems.value.map(p => p.name), ...scenes.value.map(s => s.location)]
}

function getShotReferenceSelection(sb) {
  return selectShotReferences({
    videoPrompt: sb?.video_prompt || sb?.videoPrompt || '',
    sceneId: sb?.scene_id || sb?.sceneId,
    location: sb?.location,
    time: sb?.time,
    characterIds: getStoryboardCharacterIds(sb),
    propIds: getStoryboardPropIds(sb),
  }, { characters: visualChars.value, scenes: scenes.value, props: propItems.value })
}

const keyframeBusy = ref(false)
const keyframeLocation = computed(() => {
  const shot = selectedSb.value
  const { scene } = getShotReferenceSelection(shot)
  return [scene?.location || shot?.location, scene?.time || shot?.time].filter(Boolean).join(' · ')
})

function keyframeStatusLabel(shot) {
  return t(`keyframes.status.${shot.keyframe_review?.status || 'missing'}`)
}

const approvableKeyframes = computed(() =>
  sbs.value.filter(sb =>
    sb.keyframe_review?.status !== 'approved'
    && sb.keyframe_review?.openingFrame
    && !sb.keyframe_review?.timelineStale
    && sb.keyframe_review?.revision
  ),
)
const approvedKeyframes = computed(() =>
  sbs.value.filter(sb => sb.keyframe_review?.status === 'approved' && sb.keyframe_review?.revision),
)

async function applyKeyframeReview(shot, approved) {
  if (!await saveShotContinuity(shot)) return false
  const revision = shot.keyframe_review?.revision
  if (!revision) return false
  const review = await storyboardAPI.saveKeyframeReview(shot.id, revision, approved)
  const current = sbs.value.find(item => item.id === shot.id)
  if (current?.keyframe_review?.revision === revision) current.keyframe_review = review
  return true
}

async function saveKeyframeReview(shot, approved) {
  if (keyframeBusy.value) return
  keyframeBusy.value = true
  try {
    await applyKeyframeReview(shot, approved)
  } catch (error) {
    toastError(error)
    if (error instanceof ApiError && error.status === 409) await refresh()
  } finally {
    keyframeBusy.value = false
  }
}

async function saveBulkKeyframeReview(approved) {
  if (keyframeBusy.value) return
  const targets = approved ? approvableKeyframes.value : approvedKeyframes.value
  if (!targets.length) return
  keyframeBusy.value = true
  let updated = 0
  try {
    for (const shot of targets) {
      if (await applyKeyframeReview(shot, approved)) updated++
    }
    if (updated) {
      toast.success(t(approved ? 'keyframes.approveAllSuccess' : 'keyframes.unapproveAllSuccess', { n: updated }))
    }
  } catch (error) {
    toastError(error)
    if (error instanceof ApiError && error.status === 409) await refresh()
  } finally {
    keyframeBusy.value = false
  }
}

async function saveKeyframeAsset(shot, asset) {
  if (keyframeBusy.value || asset.automatic) return
  keyframeBusy.value = true
  const toggle = ids => ids.includes(asset.id) ? ids.filter(id => id !== asset.id) : [...ids, asset.id]
  const changes = {
    scene: () => ({ scene_id: asset.bound ? null : asset.id }),
    character: () => ({ character_ids: toggle(getStoryboardCharacterIds(shot)) }),
    prop: () => ({ prop_ids: toggle(getStoryboardPropIds(shot)) }),
  }
  try {
    await storyboardAPI.update(shot.id, changes[asset.kind]())
    await refresh()
  } catch (error) {
    toastError(error)
  } finally {
    keyframeBusy.value = false
  }
}

async function confirmKeyframesForRender(shots) {
  try {
    for (const shot of shots) {
      if (!await saveShotContinuity(shot)) return false
    }
    const current = await episodeAPI.storyboards(epId.value)
    const requested = new Set(shots.map(shot => shot.id))
    const missing = current.filter(shot => requested.has(shot.id)
      && shot.visual_continuity?.customOpening && !shot.first_frame_image)
    if (missing.length) {
      toast.error(t('keyframes.continuity.missingForRender', { shots: missing.map(shotNumberOf).join(', ') }))
      return false
    }
    const approved = new Set(current.filter(shot => shot.keyframe_review?.status === 'approved').map(shot => shot.id))
    const pending = shots.filter(shot => !approved.has(shot.id))
    return !pending.length || window.confirm(t('keyframes.confirmRender', {
      shots: pending.map(shotNumberOf).join(', '),
    }))
  } catch (error) {
    toastError(error)
    return false
  }
}

const incomingKeyframeAnchor = computed(() => {
  const shot = selectedSb.value
  return videoSourceUrl(shot?.previous_shot_anchor_image || shot?.continuity_first_frame_image)
})
const previousKeyframeShot = computed(() => {
  const shot = selectedSb.value
  if (!shot) return null
  const index = sbs.value.findIndex(item => item.id === shot.id)
  const previous = index > 0 ? sbs.value[index - 1] : null
  if (!previous) return null
  const scene = getShotReferenceSelection(shot).scene
  const previousScene = getShotReferenceSelection(previous).scene
  if (scene?.id && previousScene?.id) return scene.id === previousScene.id ? previous : null
  return shot.location && shot.location === previous.location && (shot.time || '') === (previous.time || '')
    ? previous : null
})
const keyframeFromCharacter = ref(false)
const positionStillPath = ref('')
watch(() => selectedSb.value?.id, () => {
  keyframeFromCharacter.value = false
  positionStillPath.value = ''
}, { flush: 'sync' })
const positionStillOptions = computed(() => {
  const shot = selectedSb.value
  if (!shot) return []
  const scene = getShotReferenceSelection(shot).scene
  const stills = new Map()
  for (const candidate of sbs.value) {
    if (candidate.id === shot.id) continue
    const image = candidate.first_frame_image || candidate.firstFrameImage
    if (!image || stills.has(image)) continue
    const candidateScene = getShotReferenceSelection(candidate).scene
    const sameScene = scene?.id && candidateScene?.id
      ? scene.id === candidateScene.id
      : shot.location && shot.location === candidate.location && (shot.time || '') === (candidate.time || '')
    if (sameScene) stills.set(image, { path: image, url: videoSourceUrl(image), number: shotNumberOf(candidate) })
  }
  return [...stills.values()]
})
const keyframeReferences = computed(() => {
  if (!selectedSb.value) return []
  const { scene, characters, props } = getShotReferenceSelection(selectedSb.value)
  const refs = new Map()
  const add = (path, label) => {
    const url = videoSourceUrl(path)
    if (url && !refs.has(url)) refs.set(url, { url, label })
  }
  if (positionStillOptions.value.some(item => item.path === positionStillPath.value)) {
    add(positionStillPath.value, 'Still patokan posisi: jaga jarak, sisi layar, arah hadap, dan letak properti.')
  }
  add(scene?.image_url || scene?.imageUrl, `Lokasi: ${scene?.location}`)
  for (const character of speakersFirst(characters, selectedSb.value.dialogue)) {
    const face = characterFaceReference(character)
    add(face, `Identitas wajah: ${character.name}`)
    add(character.image_url || character.imageUrl, `${face ? 'Kostum dan proporsi' : 'Wajah dan kostum'}: ${character.name}`)
  }
  for (const prop of props) add(prop.image_url || prop.imageUrl, `Properti: ${prop.name}`)
  const previous = previousKeyframeShot.value
  if (!keyframeFromCharacter.value && !shotContinuity.value.visual.customOpening) add(previous?.last_frame_image || previous?.lastFrameImage,
    'Akhir shot sebelumnya: acuan posisi, arah pandang dan properti')
  const shot = selectedSb.value
  const blocking = videoSourceUrl(shot.blender_blocking_url || shot.blenderBlockingUrl)
  if (blocking) {
    let markers = []
    try {
      const params = JSON.parse(shot.blender_params || shot.blenderParams || 'null')
      if (Array.isArray(params?.actorMarkers)) {
        markers = params.actorMarkers.flatMap(marker => {
          const actor = characters.find(character => character.id === marker.character_id)
          return actor ? [`${actor.name} = ${marker.color}`] : []
        })
      }
    } catch { /* Denah lama mungkin belum menyimpan warna penanda. */ }
    refs.set(blocking, {
      url: blocking,
      label: [
        'Denah Blender untuk shot ini: utamakan posisi, jarak, arah hadap, dan komposisi kameranya.',
        markers.length ? `Warna penanda posisi: ${markers.join(', ')}.` : '',
        'Ikuti gambar lokasi dan karakter untuk identitas dan warna kostum.',
      ].filter(Boolean).join(' '),
    })
  }
  return [...refs.values()]
})
const keyframeGenerationTask = computed(() => {
  const shotId = selectedSb.value?.id
  if (!shotId) return null
  return genTasks.value.find(task => {
    if (task.type !== 'image' || task.storyboard_id !== shotId) return false
    try { return JSON.parse(task.params || '{}')?.frameType === 'keyframe_preview' } catch { return false }
  }) || null
})
async function generateShotKeyframe(shotId, prompt, references, aspectRatio) {
  const [width, height] = aspectRatio.split(':').map(Number)
  const scale = Math.max(width, height) || 16
  const size = width > 0 && height > 0
    ? `${Math.max(1, Math.round(width * 1920 / scale))}x${Math.max(1, Math.round(height * 1920 / scale))}`
    : '1080x1920'
  const task = await taskAPI.generate({
    type: 'image',
    storyboard_id: shotId,
    drama_id: dramaId,
    frame_type: 'keyframe_preview',
    prompt,
    size,
    reference_images: references,
    model: bareModelName(imageModel.value) || undefined,
    config_id: ownerConfigId(imageModelOptions.value, imageModel.value),
  })
  if (task?.id) {
    genTasks.value = [{
      id: task.id, type: 'image', storyboard_id: shotId, status: task.status || 'processing',
      params: task.params, local_path: task.localPath, error_msg: task.errorMsg,
    }, ...genTasks.value.filter(item => item.id !== task.id)]
  }
  await loadGenTasks()
  return task?.id
}
const keyframePrompt = computed(() => {
  const shot = selectedSb.value
  if (!shot) return ''
  const refs = keyframeReferences.value.map((item, i) => `Gambar ${i + 1} = ${item.label}`)
  const description = shotDescriptionDrafts.value[shot.id] ?? shot.description
  const imagePrompt = shot.image_prompt || shot.imagePrompt
  const videoPrompt = shot.video_prompt || shot.videoPrompt
  const timeline = shot.keyframe_review?.timeline
  const firstTurn = timeline?.turns[0]
  const delay = firstTurn ? (firstTurn.startMs - timeline.startMs) / 1000 : 0
  const { face, visual } = shotContinuity.value
  const useOwnOpening = keyframeFromCharacter.value || visual.customOpening
  const source = useOwnOpening ? (description || imagePrompt || videoPrompt) : (imagePrompt || description || videoPrompt)
  return [
    `Buat satu gambar sinematik rasio ${dramaAspectRatio.value} sebagai frame pembuka adegan berikut.`,
    ...refs,
    keyframeLocation.value,
    keyframeCamera(shot, source),
    delay > 0 && `Ucapan pertama mulai ${delay.toFixed(2)} detik setelah awal shot. Pada gambar pembuka, tampilkan pose dan ekspresi sebelum tokoh berbicara.`,
    !useOwnOpening && previousKeyframeShot.value && [
      'Kontinuitas: gambar pembuka ini terjadi tepat setelah shot sebelumnya.',
      previousKeyframeShot.value.description && `Konteks shot sebelumnya: ${previousKeyframeShot.value.description}`,
      'Pertahankan keadaan akhir tokoh dan properti. Jika denah Blender tersedia, gunakan denah tersebut sebagai acuan posisi dan kamera untuk shot ini. Gambar hanya momen pembuka; tunda perubahan yang terjadi sesudahnya.',
    ].filter(Boolean).join(' '),
    source,
    face.trim() && `Kondisi wajah untuk shot ini: ${face.trim()}. Sesuaikan pantulan cahaya, warna kulit dan riasan dengan kondisi ini.`,
    visual.start.trim() && `Kondisi visual pada frame pertama: ${visual.start.trim()}. Tampilkan kondisi ini sebelum aksi atau perubahan yang terjadi selama shot.`,
    'Gunakan komposisi pada awal aksi. Pertahankan identitas, pakaian, tata ruang dan properti sesuai acuan. Tunjukkan pose, arah pandang, posisi tokoh dan ruang untuk gerakan kamera berikutnya. Keluarkan satu gambar utuh.',
  ].filter(Boolean).join('\n\n')
})
const renderedVideoParams = computed(() => {
  const shot = selectedSb.value
  const video = videoSourceUrl(getVideoUrl(shot))
  if (!video) return null
  const task = genTasks.value.find(task => task.storyboard_id === shot.id && task.type === 'video'
    && task.status === 'completed' && videoSourceUrl(task.local_path) === video)
  try {
    return JSON.parse(task?.params || 'null')
  } catch {
    return null
  }
})
const renderedKeyframe = computed(() => videoSourceUrl(renderedVideoParams.value?.openingReference?.frame || renderedVideoParams.value?.firstFrameUrl))
const staleRenderedKeyframe = computed(() => selectedSb.value?.render_input_issues?.includes('opening_changed') ?? false)
const renderedReferences = computed(() => {
  const params = renderedVideoParams.value
  const urls = [...(params?.referenceImageUrls || [])]
  if (['h3_audio_driven', PI_H3_PRESET].includes(params?.workflowPreset) && params.firstFrameUrl && !urls.includes(params.firstFrameUrl)) {
    urls.push(params.firstFrameUrl)
  }
  return urls.map(videoSourceUrl)
})

function getShotReferenceImages(sb) {
  return planVideoReferences(sb, isComfyPodVideo.value).urls
}

function planVideoReferences(sb, isComfy) {
  const manualFrame = sb.first_frame_image || sb.firstFrameImage
  const provider = selectedVideoConfig.value?.provider
  const reserveNumberedAnchor = !manualFrame && (provider === 'volcengine' || provider === 'aliyun')
  return planShotVideoReferences(getShotReferenceSelection(sb), {
    dialogue: sb.dialogue,
    limit: isComfy ? 9 : refImageLimit.value,
    openingFrame: isComfy ? manualFrame : '',
    reserveOpening: isComfy ? (!manualFrame || usesDrivenAudio(sb, isComfy)) : reserveNumberedAnchor,
  })
}

const videoReferencePreview = computed(() => {
  const shot = selectedSb.value
  if (!shot) return []
  const { references } = planVideoReferences(shot, isComfyPodVideo.value)
  const items = references.map(item => ({ ...item, url: videoSourceUrl(item.url) }))
  const manualFrame = videoSourceUrl(shot.first_frame_image || shot.firstFrameImage)
  const frame = manualFrame || incomingKeyframeAnchor.value
  if (!frame || items.some(item => item.url === frame)) return items
  if (isComfyPodVideo.value && items.length < 9) return [...items, { url: frame, role: 'opening' }]
  const provider = selectedVideoConfig.value?.provider
  const usesNumberedAnchor = provider === 'volcengine' || (provider === 'aliyun' && items.length > 0)
  if (usesNumberedAnchor && !manualFrame && items.length < refImageLimit.value) {
    return [...items, { url: frame, role: 'opening' }]
  }
  return items
})

// 右侧参考素材面板：本集全部可绑定素材（场景单选、角色/道具多选），bound 标记是否已绑定
// kind 为英文 code（逻辑值）；typeLabel 为显示名（渲染时求值）
function shotBindableAssets(sb) {
  const out = []
  const selection = getShotReferenceSelection(sb)
  for (const char of visualChars.value) {
    const imageUrl = char.image_url || char.imageUrl || ''
    out.push({
      key: `character-${char.id}`,
      id: char.id,
      kind: 'character',
      typeLabel: t('common.role'),
      name: char.name || t('episode.asset.unnamedChar'),
      meta: char.role || t('episode.asset.charPortrait'),
      imageUrl,
      ready: !!imageUrl,
      bound: selection.characters.includes(char),
      automatic: selection.characters.includes(char) && !getStoryboardCharacterIds(sb).includes(char.id),
    })
  }
  for (const scene of scenes.value) {
    const imageUrl = scene.image_url || scene.imageUrl || ''
    out.push({
      key: `scene-${scene.id}`,
      id: scene.id,
      kind: 'scene',
      typeLabel: t('common.scene'),
      name: `${scene.location} · ${scene.time || t('episode.asset.noTime')}`,
      meta: scene.time || t('episode.asset.sceneImage'),
      imageUrl,
      ready: !!imageUrl,
      bound: selection.scene?.id === scene.id,
      automatic: selection.scene?.id === scene.id && !getStoryboardScene(sb),
    })
  }
  for (const prop of propItems.value) {
    const imageUrl = prop.image_url || prop.imageUrl || ''
    out.push({
      key: `prop-${prop.id}`,
      id: prop.id,
      kind: 'prop',
      typeLabel: t('common.prop'),
      name: prop.name || t('episode.asset.unnamedProp'),
      meta: prop.type || t('episode.asset.propSingleImage'),
      imageUrl,
      ready: !!imageUrl,
      bound: selection.props.includes(prop),
      automatic: selection.props.includes(prop) && !getStoryboardPropIds(sb).includes(prop.id),
    })
  }
  // 固定顺序（角色→场景→道具，按资产原顺序）：点击绑定/解绑不重排，避免跳动
  return out
}

// 右侧参考素材面板渲染用：当前分镜可绑定的全部素材
const refBindableAssets = computed(() => {
  const sb = selectedSb.value
  return sb ? shotBindableAssets(sb) : []
})

const keyframeAssets = computed(() => refBindableAssets.value.map(asset => {
  const character = asset.kind === 'character' && visualChars.value.find(item => item.id === asset.id)
  return { ...asset, imageUrl: videoSourceUrl(asset.imageUrl || (character && characterFaceReference(character))) }
}))

// 右栏「绑定参考图」：当前分镜已绑定素材（生成时作为参考图提交），按分组顺序平铺展示

// 参考面板分组顺序（kind code 驱动，label 渲染时求值）
const REF_KINDS = computed(() => ([
  { kind: 'character', label: t('common.role') },
  { kind: 'scene', label: t('common.scene') },
  { kind: 'prop', label: t('common.prop') },
]))

// 右侧面板切换绑定：场景单选（切换/解绑），角色/道具多选（kind code 判断，不依赖显示文案）
function toggleShotBind(sb, asset) {
  if (asset.automatic) return
  if (asset.kind === 'scene') {
    const current = sb?.scene_id || sb?.sceneId
    updateField(sb, 'scene_id', current === asset.id ? null : asset.id)
    return
  }
  if (asset.kind === 'character') {
    toggleStoryboardCharacter(sb, asset.id)
    return
  }
  toggleStoryboardProp(sb, asset.id)
}

// 视频提示词 @ 引用候选：仅当前分镜已绑定的角色与道具（按名字引用）、场景（按地点引用），展示顺序：角色 → 场景 → 道具
// kind 为逻辑值（MentionTextarea 按 kind 着色/选图标），group 为显示文案
const mentionOptions = computed(() => {
  const sb = selectedSb.value
  if (!sb) return []
  const { scene, characters, props } = getShotReferenceSelection(sb)
  return [
    ...characters.map(c => ({
      label: c.name,
      value: c.name,
      kind: 'character',
      group: t('common.role'),
      image: thumbOf(assetImageSrc(c)),
    })),
    ...characters.filter(c => c.voice_audio_url || c.voiceAudioUrl).map(c => ({
      label: c.name,
      value: c.name,
      aliases: [`${c.name}音色`],
      trigger: '#',
      kind: 'voice',
      group: t('characterVoice.title'),
    })),
    ...(scene ? [{
      label: `${scene.location} · ${scene.time || t('episode.asset.noTime')}`,
      value: scene.location,
      kind: 'scene',
      group: t('common.scene'),
      image: thumbOf(assetImageSrc(scene)),
    }] : []),
    ...props.map(p => ({
      label: p.name,
      value: p.name,
      kind: 'prop',
      group: t('common.prop'),
      image: thumbOf(assetImageSrc(p)),
    })),
  ]
})

// 按参考图顺序（场景图在前、角色图居中、道具图在后）为 @名字 建立索引映射，供视频提示词引用替换
function getShotReferenceIndexMap(sb, referenceImages) {
  const nameToIndex = new Map()
  const push = (name, url) => {
    const index = referenceImages.indexOf(url)
    if (name && index >= 0 && !nameToIndex.has(name)) nameToIndex.set(name, index + 1)
  }
  const { scene, characters, props } = getShotReferenceSelection(sb)
  push(scene?.location || '', scene?.image_url || scene?.imageUrl)
  for (const char of characters) {
    push(char.name || '', characterFaceReference(char))
    push(char.name || '', char?.image_url || char?.imageUrl)
  }
  for (const prop of props) {
    push(prop.name || '', prop?.image_url || prop?.imageUrl)
  }
  return nameToIndex
}

// 将视频提示词里的 @名字 替换为 @图片N名字（N 为参考图序号，1 起），生成时使用
function resolveVideoPromptRefs(sb, { urls: referenceImages, legacy }, isComfy) {
  const source = sb.video_prompt || sb.videoPrompt || ''
  const prompt = remapShotReferenceNumbers(source, legacy, referenceImages)
  const map = getShotReferenceIndexMap(sb, referenceImages)
  const resolvedPrompt = matchShotAssetMentions(prompt, getEpisodeReferenceNames(), name =>
    map.has(name) ? `@图片${map.get(name)} ${name}` : `@${name}`)
  const { scene, characters } = getShotReferenceSelection(sb)
  const sceneIndex = referenceImages.indexOf(scene?.image_url || scene?.imageUrl)
  const sceneGuide = sceneIndex >= 0
    ? `Scene location: ${[scene.location, scene.time].filter(Boolean).join(' — ')}. Keep the shot in the setting shown in @图片${sceneIndex + 1} throughout. Preserve its architecture, layout and indoor or outdoor setting. Apply production styling within that environment.`
    : ''
  const identities = []
  for (const character of characters) {
    const name = character.name?.trim()
    const faceIndex = referenceImages.indexOf(characterFaceReference(character))
    const costumeIndex = referenceImages.indexOf(character.image_url || character.imageUrl)
    const identityIndex = faceIndex >= 0 ? faceIndex : costumeIndex
    if (!name || identityIndex < 0) continue
    const costume = costumeIndex >= 0 && costumeIndex !== identityIndex
      ? ` Match clothing and proportions to @图片${costumeIndex + 1}.` : ''
    identities.push(`${name}: match the facial identity in @图片${identityIndex + 1} throughout the shot.${costume}`)
  }
  const identityGuide = identities.length ? `Character identity references:\n${identities.join('\n')}` : ''
  const sheetGuide = identities.length && isComfy
    ? 'If a character reference contains a sheet of the same character, use its neutral close-up for facial identity, its standing view for costume and proportions, and the expression that matches the shot. Render one person per character.'
    : ''
  return [sceneGuide, identityGuide, sheetGuide, resolvedPrompt].filter(Boolean).join('\n\n')
}

function pickFile(accept, cb) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = accept
  input.onchange = () => { const f = input.files?.[0]; if (f) cb(f) }
  input.click()
}

// ===== 资产图片手动上传（角色形象 / 场景图 / 道具图）=====
// 上传类型显示名渲染时求值
const assetUploadLabelMap = computed(() => ({
  character: t('episode.asset.charPortrait'),
  face: 'potret wajah',
  scene: t('episode.asset.sceneImage'),
  prop: t('episode.asset.propImage'),
}))
const uploadingAssetKeys = ref([])
function isUploadingAsset(kind, id) { return uploadingAssetKeys.value.includes(`${kind}:${id}`) }
function uploadAssetImage(kind, item) {
  const { id } = item
  const assetName = kind === 'scene' ? item.location : item.name
  pickFile('image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp', async (file) => {
    const key = `${kind}:${id}`
    if (!uploadingAssetKeys.value.includes(key)) uploadingAssetKeys.value.push(key)
    try {
      const res = await uploadAPI.image(file, kind === 'face' ? undefined : assetName)
      // 与生图回写保持一致：存相对路径（static/...），前端展示时补前导斜杠
      const payload = { image_url: res.path, local_path: res.path }
      if (kind === 'face') await characterAPI.update(id, { face_image_url: res.path })
      else if (kind === 'character') await characterAPI.update(id, payload)
      else if (kind === 'scene') await sceneAPI.update(id, payload)
      else await propAPI.update(id, payload)
      toast.success(t('episode.upload.assetDone', { type: assetUploadLabelMap.value[kind] || '' }))
      await refresh()
    } catch (e) {
      toastError(e)
    } finally {
      uploadingAssetKeys.value = uploadingAssetKeys.value.filter(k => k !== key)
    }
  })
}

async function removeCharacterFace(character) {
  const key = `face:${character.id}`
  uploadingAssetKeys.value.push(key)
  try {
    await characterAPI.update(character.id, { face_image_url: null })
    character.face_image_url = null
    character.faceImageUrl = null
  } catch (error) {
    toastError(error)
  } finally {
    uploadingAssetKeys.value = uploadingAssetKeys.value.filter(item => item !== key)
  }
}

// Vast.ai GPU Konfirmasi Sewa & Proteksi Biaya
const vastConfirmOpen = ref(false)
const vastConfirmLoading = ref(false)
const vastConfirmOffer = ref(null)
const vastGpuChoices = ref([])
const vastConfirmCredit = ref(null)
let pendingVastAction = null
const vastAutoConfigId = computed(() => {
  const cfg = selectedVideoConfig.value
  if (cfg?.provider !== 'vastai') return null
  if (!cfg.base_url) return cfg.id
  try { return new URL(cfg.base_url).hostname === 'console.vast.ai' ? cfg.id : null } catch { return null }
})

async function onVastConfirm(offer) {
  vastConfirmOpen.value = false
  if (pendingVastAction) {
    const action = pendingVastAction
    pendingVastAction = null
    await action(offer)
  }
}
function onVastCancel() {
  vastConfirmOpen.value = false
  pendingVastAction = null
}

async function withVastVideoPod(configId, action, { batch = false } = {}) {
  if (vastConfirmLoading.value || vastConfirmOpen.value) return
  let preflight
  try {
    vastConfirmLoading.value = true
    const readPreflight = () => settingsAPI.vastPreflight(configId)
    preflight = await (batch ? waitForBatchBackend(readPreflight) : readPreflight())
  } catch (error) {
    toastError(error, { fallback: 'episode.vid.batchPodUnavailable' })
    return
  } finally {
    vastConfirmLoading.value = false
  }
  if (preflight.pod.phase === 'stopping' || preflight.pod.phase === 'stopped') {
    toast.info(t(preflight.pod.phase === 'stopped' ? 'components.vastPod.stoppedNotice' : 'components.vastPod.status.stopping'))
    return
  }
  if (preflight.pod.instanceId) {
    if (preflight.pod.phase === 'ready') {
      toast.info(t('components.vastConfirm.reusingActive', { id: preflight.pod.instanceId, gpu: preflight.pod.gpuName }))
    }
    return action({ vastInstanceId: preflight.pod.instanceId })
  }
  if (preflight.gpuChoices?.length) {
    vastGpuChoices.value = preflight.gpuChoices
    vastConfirmOffer.value = preflight.offer
    vastConfirmCredit.value = preflight.credit
    pendingVastAction = (offer) => action({ vastOfferId: offer.id })
    vastConfirmOpen.value = true
    return
  }
  toast.info(t(preflight.pod.phase === 'renting' ? 'components.vastPod.status.renting' : 'components.vastPod.noOffer'))
}

async function waitForBatchVastInstance(configId) {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    const pod = await waitForBatchBackend(() => settingsAPI.vastPodStatus(configId))
    if (['failed', 'destroying', 'stopping', 'stopped'].includes(pod.phase)) break
    if (pod.instanceId) return pod.instanceId
    await sleep(2000)
  }
  throw new Error(t('episode.vid.batchPodUnavailable'))
}

function isBatchConnectionError(error) {
  return error instanceof TypeError || [500, 502, 503, 504].includes(error?.status)
}

async function waitForBatchBackend(read) {
  const deadline = Date.now() + 180_000
  while (!episodeViewClosed) {
    try {
      return await read()
    } catch (error) {
      if (!isBatchConnectionError(error) || Date.now() >= deadline) throw error
      await sleep(4000)
    }
  }
  throw new Error(t('episode.vid.batchStatusUnavailable'))
}

async function submitMultishot(options) {
  if (multishotSubmitting.value || batchVideoSubmitting.value || !isComfyPodVideo.value) return
  const openingRevision = multishotOpeningRevision.value
  if (!await confirmKeyframesForRender(sbs.value.filter(shot => options.shotIds.includes(shot.id)))) return
  if (openingRevision !== multishotOpeningRevision.value) {
    toast.info(t('keyframes.continuity.previewChanged'))
    return
  }
  const episodeId = epId.value
  const configId = selectedVideoConfig.value?.id
  const aspectRatio = dramaAspectRatio.value
  const lead = options.shotIds[0]
  const forceNew = latestVideoTask(lead)?.status === 'failed'
  if (forceNew && !window.confirm(t('episode.recovery.confirmNew'))) return
  const submit = async (pod = {}) => {
    if (multishotSubmitting.value || episodeViewClosed || epId.value !== episodeId) return
    multishotSubmitting.value = true
    const feedback = startAiFeedback('sequence')
    try {
      const task = await episodeAPI.renderMultishot(episodeId, { ...options, ...pod, configId, aspectRatio, forceNew })
      trackRenderNotification(task.id, lead)
      multishotRevision.value++
      void waitForAiTask(task.id).then(result => reportAiTask(result, feedback))
      await refresh()
    } catch (error) { feedback.failure(error) }
    finally { multishotSubmitting.value = false }
  }
  if (vastAutoConfigId.value) return withVastVideoPod(vastAutoConfigId.value, submit)
  return submit()
}

async function genVid(sb, opts = {}) {
  if (isPendingVideo(sb.id)) return
  if (!opts.batchConfirmed && batchVideoSubmitting.value) return
  if (nativeRenderUnavailable.value) {
    const message = t('audioIntegration.nativeModelHelp')
    if (opts.batchConfirmed) throw new ApiError(message, 400)
    toast.error(message)
    return
  }
  if (needsShotDialogueAudio(sb, opts.isComfyProvider)) {
    const message = t('episode.vid.needDialogueAudio')
    if (opts.batchConfirmed) throw new ApiError(message, 400)
    toast.error(message)
    return
  }
  if (!opts.batchConfirmed && !opts.vastConfirmed && !await confirmKeyframesForRender([sb])) return
  const latest = latestVideoTask(sb.id)
  if (opts.batchConfirmed && !opts.forceNew && latest?.error_code === 'submission_unknown') {
    toast.error(t('episode.recovery.unknownSubmission'))
    return
  }
  const forceNew = opts.forceNew || latest?.status === 'failed'
  if (forceNew && !opts.batchConfirmed && !opts.vastConfirmed && !window.confirm(t('episode.recovery.confirmNew'))) return
  if (!await saveShotContinuity(sb)) {
    if (opts.batchConfirmed) throw new ApiError(t('keyframes.continuity.saveFailed'), 400)
    return
  }
  if (isPendingVideo(sb.id)) return
  if (!opts.batchConfirmed && !opts.vastConfirmed) $renderNotifications?.requestPermission()
  const vastConfigId = vastAutoConfigId.value
  if (vastConfigId && !opts.vastConfirmed) {
    return withVastVideoPod(vastConfigId, vastOptions =>
      genVid(sb, { ...opts, ...vastOptions, vastConfirmed: true, configId: vastConfigId }))
  }

  const audioUrls = []
  const sbAudio = sb.audio_url || sb.audioUrl
  const isComfyProvider = opts.isComfyProvider ?? isComfyPodVideo.value
  const firstFrame = sb.first_frame_image || sb.firstFrameImage || undefined
  const referencePlan = planVideoReferences(sb, isComfyProvider)
  const referenceImages = referencePlan.urls
  if (referencePlan.omittedFaces.length) {
    const message = `Slot referensi wajah penuh untuk ${referencePlan.omittedFaces.join(', ')}.`
    if (opts.batchConfirmed) throw new ApiError(message, 400)
    toast.error(message)
    return
  }
  const drivenAudio = usesDrivenAudio(sb, isComfyProvider) ? sbAudio : undefined
  if (sbAudio && audioMode.value !== 'native' && !isComfyProvider) {
    audioUrls.push(sbAudio)
  }
  const params = {
    storyboard_id: sb.id,
    drama_id: dramaId,
    prompt: resolveVideoPromptRefs(sb, referencePlan, isComfyProvider),
    duration: Number(sb.duration || 10),
    aspect_ratio: dramaAspectRatio.value,
    generate_audio: true,
    model: opts.batchConfirmed ? opts.model : (bareModelName(videoModel.value) || undefined),
    config_id: opts.configId || vastConfigId || ownerConfigId(videoModelOptions.value, videoModel.value),
    vast_instance_id: opts.vastInstanceId,
    vast_offer_id: opts.vastOfferId,
    first_frame_url: firstFrame,
    expected_manual_frame_url: firstFrame || null,
    expected_dialogue_audio_url: audioMode.value === 'native' ? undefined : (sbAudio || null),
    reference_image_urls: referenceImages,
    reference_audio_urls: audioUrls.length ? audioUrls : undefined,
    driven_audio_url: drivenAudio,
    workflow_preset: h3PresetForShot(sb, isComfyProvider, opts.workflow),
  }
  if (!params.prompt.trim() && !referenceImages.length && !params.first_frame_url && !sb.continuity_first_frame_image) {
    if (opts.batchConfirmed) throw new ApiError(t('episode.vid.needRefOrPrompt'), 400)
    toast.error(t('episode.vid.needRefOrPrompt'))
    return
  }
  try {
    delete failedVideoMessages.value[sb.id]
    if (!isPendingVideo(sb.id)) pendingVideoIds.value.push(sb.id)
    const body = { type: 'video', ...params, force_new: !!forceNew }
    if (opts.batchConfirmed) {
      body.request_id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte =>
        byte.toString(16).padStart(2, '0')).join('')
    }
    const submit = () => taskAPI.generate(body)
    const generation = await (opts.batchConfirmed ? waitForBatchBackend(submit) : submit())
    if (opts.batchConfirmed && !generation?.id) throw new Error(t('episode.vid.batchStatusUnavailable'))
    trackRenderNotification(generation?.id, sb.id)
    if (!opts.silent) toast.info(t('episode.vid.generating'))
    if (!opts.batchConfirmed) {
      await refresh()
      pollVideoGeneration(generation?.id, sb.id)
    }
    return generation?.id
  } catch (e) {
    pendingVideoIds.value = pendingVideoIds.value.filter(item => item !== sb.id)
    failedVideoMessages.value = {
      ...failedVideoMessages.value,
      [sb.id]: e.message || t('episode.vid.genFailed'),
    }
    if (opts.batchConfirmed) throw e
    toastError(e, { fallback: 'episode.vid.genFailed' })
  }
}
async function pollVideoGeneration(generationId, storyboardId, sequential = false) {
  if (!generationId) {
    watchAsyncResult(() => {
      const target = sbs.value.find(s => s.id === storyboardId)
      const done = !!(target?.video_url || target?.videoUrl)
      if (done) pendingVideoIds.value = pendingVideoIds.value.filter(item => item !== storyboardId)
      return done
    }, 60, 4000, () => {
      // 4 分钟还没出来：清掉 pending（#136）
      pendingVideoIds.value = pendingVideoIds.value.filter(item => item !== storyboardId)
    })
    return
  }
  for (let i = 0; !episodeViewClosed && (sequential || i < 120); i++) {
    await sleep(4000)
    if (episodeViewClosed) return false
    try {
      const readTask = () => taskAPI.get(generationId)
      const res = await (sequential ? waitForBatchBackend(readTask) : readTask())
      if (sequential && !res?.status) throw new Error(t('episode.vid.batchStatusUnavailable'))
      if (!sequential || res.status === 'failed' || res.status === 'cancelled' ||
        res.status === 'completed') await refresh()
      if (res?.status === 'completed') {
        pendingVideoIds.value = pendingVideoIds.value.filter(item => item !== storyboardId)
        delete failedVideoMessages.value[storyboardId]
        if (!sequential) toast.success(t('episode.vid.genDone'))
        return res
      }
      if (res?.status === 'cancelled') return res
      if (res?.status === 'failed') {
        pendingVideoIds.value = pendingVideoIds.value.filter(item => item !== storyboardId)
        const errMsg = res?.error_msg || res?.errorMsg || t('episode.vid.genFailed')
        failedVideoMessages.value = {
          ...failedVideoMessages.value,
          [storyboardId]: errMsg,
        }
        if (sequential) return res
        if ((res.error_code || res.errorCode) === 'comfy_tracking_unknown') {
          toast.error(t('episode.recovery.renderStatusUnknown'))
        } else {
          toastError(errMsg, { fallback: 'episode.vid.genFailed' })
        }
        return res
      }
    } catch {
      if (sequential) throw new Error(t('episode.vid.batchStatusUnavailable'))
    }
  }
  // 页面等待结束不代表上游失败；后续由任务列表轮询继续跟踪。
  await loadGenTasks()
}
const mergeAudioOpts = reactive({
  include_subtitles: false,
  frame_rate: 24,
  fit_mode: 'cover',
  use_mixed_audio: true,
  include_bgm: true,
  auto_ducking: true,
  bgm_volume: 0.25,
})
const muxingShotId = ref(null)
const lipsyncingShotId = ref(null)
const blenderRenderingId = ref(null)

async function muxShotAudioAction(sb) {
  if (!sb || muxingShotId.value) return
  muxingShotId.value = sb.id
  try {
    await storyboardAPI.muxAudio(sb.id)
    await refresh()
    toast.success('Audio dialog berhasil digabungkan ke video shot!')
  } catch (e) { toastError(e) }
  finally { muxingShotId.value = null }
}

async function lipsyncShotAction(sb) {
  if (!sb || lipsyncingShotId.value || isPendingVideo(sb.id)) return
  lipsyncingShotId.value = sb.id
  const feedback = startAiFeedback('lipsync')
  try {
    const task = await storyboardAPI.lipsync(sb.id, { config_id: ownerConfigId(videoModelOptions.value, videoModel.value) })
    await refresh()
    const result = await waitForAiTask(task?.task_id ?? task?.id)
    reportAiTask(result, feedback)
  } catch (e) { feedback.failure(e) }
  finally { lipsyncingShotId.value = null }
}

async function renderBlenderBlockingAction(shotId, layout) {
  if (blenderRenderingId.value) throw new Error('Blender sedang merender. Tunggu sampai selesai.')
  blenderRenderingId.value = shotId
  try {
    await blenderAPI.blocking(shotId, { ...layout, set_as_first_frame: false, include_depth: false })
    await refresh()
  } finally {
    blenderRenderingId.value = null
  }
}

async function renderBlenderSequenceAction(sb) {
  if (!sb || blenderRenderingId.value) return
  blenderRenderingId.value = sb.id
  try {
    const res = await blenderAPI.sequence(sb.id, { duration_sec: Number(sb.duration || 4) })
    toast.success(`Frame sequence Blender selesai (${res.frame_count} frame)!`)
  } catch (e) { toastError(e) }
  finally { blenderRenderingId.value = null }
}

async function doMerge(ids) {
  if (exportMerging.value) return
  if (!ids.length) {
    toast.error(t('episode.export.selectFirst'))
    return
  }

  const episodeId = epId.value
  const audioOptions = {
    ...mergeAudioOpts,
    aspect_ratio: dramaAspectRatio.value,
    ...(audioMode.value === 'native' ? { use_mixed_audio: false, include_bgm: false } : {}),
    include_subtitles: audioMasterStatus.value === 'locked' && mergeAudioOpts.include_subtitles,
  }
  mergeSubmitting.value = true
  try {
    const submit = token => mergeAPI.merge(episodeId, ids, { ...audioOptions, reviewed_render_token: token })
    let result
    try {
      result = await submit()
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409 || !error.details?.review_token) throw error
      if (episodeViewClosed || epId.value !== episodeId) return
      const issues = error.details.issues.map(issue => t('renderInputs.shotIssue', {
        n: issue.shot_number,
        reasons: issue.reasons.map(reason => t(`renderInputs.${reason}`)).join(' '),
      }))
      if (!window.confirm([t('renderInputs.confirm'), ...issues].join('\n\n'))) return
      result = await submit(error.details.review_token)
    }
    const { merge_id: mergeId } = result
    if (episodeViewClosed || epId.value !== episodeId) return
    if (!exportMerges.value.some(merge => merge.id === mergeId)) {
      exportMerges.value = [{ id: mergeId, status: 'processing', created_at: new Date().toISOString() }, ...exportMerges.value]
    }
    void loadExportMerges()
  } catch (e) {
    if (!episodeViewClosed && epId.value === episodeId) toastError(e, { fallback: 'episode.export.mergeFailed' })
  } finally {
    mergeSubmitting.value = false
  }
}
async function loadConfigs() {
  try {
    const [imgCfgs, vidCfgs, txtCfgs] = await Promise.all([
      aiConfigAPI.list('image'),
      aiConfigAPI.list('video'),
      aiConfigAPI.list('text'),
    ])
    imageConfigs.value = imgCfgs || []
    videoConfigs.value = vidCfgs || []
    if (!videoModelOptions.value.some(option => option.key === videoModel.value)) videoModel.value = ''
    textConfigs.value = txtCfgs || []
  } catch (e) { console.error('Failed to load AI configs', e) }
}

onMounted(loadEpisodeAgentMode)
onMounted(async () => { await refresh(); loadConfigs(); syncExtractStatus() })

// ===== 应用内引导（工作台）：沿左侧进度栏走 6 步流水线 =====
const EPISODE_TOUR = [
  { element: '.studio-topbar-main', titleKey: 'tour.episode.topbar.title', descKey: 'tour.episode.topbar.desc', popoverSide: 'bottom' },
  { element: '.pipe-section:nth-of-type(1)', titleKey: 'tour.episode.script.title', descKey: 'tour.episode.script.desc', popoverSide: 'right' },
  { element: '.pipe-section:nth-of-type(2)', titleKey: 'tour.episode.assets.title', descKey: 'tour.episode.assets.desc', popoverSide: 'right' },
  { element: '.pipe-section:nth-of-type(2) .pipe-item:last-child', titleKey: 'tour.episode.videos.title', descKey: 'tour.episode.videos.desc', popoverSide: 'right' },
  { element: '.studio-actions .tour-help-btn', titleKey: 'tour.episode.help.title', descKey: 'tour.episode.help.desc', popoverSide: 'bottom', popoverAlign: 'end' },
]
function episodeTourSteps() {
  if (!mobilePipelineToggle.value?.offsetWidth) return EPISODE_TOUR
  return [
    EPISODE_TOUR[0],
    { ...EPISODE_TOUR[1], element: '.pipeline-toggle', popoverSide: 'bottom' },
    EPISODE_TOUR[4],
  ]
}
onMounted(() => setTimeout(() => { if (videoLanguage.value || scriptContent.value.trim()) autoTour('episode', episodeTourSteps(), t) }, 900))

// ===== MEJA KERJA PRODUKSI AUDIO MANDIRI =====
const workbenchVoiceSpecs = computed(() => chars.value.map(c => ({
  name: c.name,
  role: c.role || 'Karakter',
  voiceArchetype: c.voice_direction || c.voiceDirection || t('audioIntegration.directionHelp'),
  settings: c.voice_id || c.voiceId ? `ElevenLabs Voice ID: ${c.voice_id || c.voiceId}` : t('audioIntegration.customVoice'),
  dialogueText: sbs.value.flatMap(sb => (sb.dialogue || '').split('\n'))
    .filter(line => parseDialogueSpeaker(line.split(/[:：]/, 1)[0]).speaker.toLowerCase() === c.name.trim().toLowerCase()).join('\n'),
})))

const workbenchBgmSpecs = [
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

const parsedBgmTracks = computed(() => {
  try {
    const raw = episode.value?.bgm_tracks || episode.value?.bgmTracks
    if (raw) return typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {}
  return {}
})

const activeBgmList = computed(() => {
  const tracks = parsedBgmTracks.value || {}
  return workbenchBgmSpecs.map((spec, idx) => {
    const track = tracks[idx] || {}
    return {
      ...spec,
      index: idx,
      audioUrl: track.url || (idx === 0 ? (episode.value?.bgm_audio_url || episode.value?.bgmAudioUrl || '') : ''),
      audioName: track.name || (idx === 0 ? (episode.value?.bgm_audio_name || episode.value?.bgmAudioName || '') : ''),
    }
  })
})

const totalDialogReady = computed(() => dialogueShots.value.filter(s => s.audio_url || s.audioUrl).length)
const totalBgmReady = computed(() => activeBgmList.value.filter(b => b.audioUrl).length)

async function copyText(text, label = 'Teks') {
  try {
    await writeClipboardText(text)
    toast.success(`${label} berhasil disalin ke clipboard!`)
  } catch {
    toast.error('Gagal menyalin ke clipboard.')
  }
}

// ====== RESET PRODUKSI AUDIO ======
async function resetAllAudio() {
  const audioCount = sbs.value.filter(s => s.audio_url || s.audioUrl).length
  const dialogueCount = sbs.value.filter(s => (s.dialogue || '').trim().length > 0).length

  if (!audioCount && !dialogueCount) {
    toast('Tidak ada data audio/dialog yang perlu direset.')
    return
  }

  const lines = []
  if (dialogueCount) lines.push(`• ${dialogueCount} hasil ekstrak dialog (field dialogue)`)
  if (audioCount) lines.push(`• ${audioCount} file audio dialog per shot`)
  const msg = `Ini akan menghapus:\n${lines.join('\n')}\n\nLanjutkan?`
  if (!window.confirm(msg)) return

  const toastId = toast.loading('Mereset semua data audio & dialog produksi...')
  let errors = 0
  for (const sb of sbs.value) {
    const patch = {}
    if (sb.audio_url || sb.audioUrl) {
      patch.audio_url = ''
      patch.audio_name = ''
    }
    if ((sb.dialogue || '').trim().length > 0) {
      patch.dialogue = ''
    }
    if (Object.keys(patch).length) {
      try {
        await storyboardAPI.update(sb.id, patch)
      } catch { errors++ }
    }
  }
  await refresh()
  if (errors) {
    toast.error(`Reset selesai dengan ${errors} error.`, { id: toastId })
  } else {
    toast.success('Semua data audio & dialog produksi berhasil direset!', { id: toastId })
  }
}

// ====== PROMPT EKSTRAK DIALOG DARI AI CHAT ======
async function copyExtractDialoguePrompt() {
  const epTitle = episode.value?.title || 'Episode'
  const dramaTitle = drama?.value?.title || ''
  const charList = chars.value.map(c => `- ${c.name} (${c.role || 'Karakter'})`).join('\n')
  const script = scriptContent.value.trim()

  // Daftar shot sebagai referensi nomor urut
  const shotList = sbs.value.map((sb, i) =>
    `Shot #${i + 1}: ${sb.title || `Shot ${i + 1}`}`
  ).join('\n')

  let sourceSection = ''
  if (script) {
    // Gunakan naskah tulis ulang AI sebagai sumber utama
    sourceSection = `NASKAH TULIS ULANG (sumber utama untuk dialog):
${script}

DAFTAR SHOT STORYBOARD (referensi nomor urut):
${shotList}`
  } else {
    // Fallback: gunakan deskripsi storyboard
    const sbList = sbs.value.map((sb, i) => {
      const desc = (sb.description || sb.result || '').trim()
      return `Shot #${i + 1}: ${sb.title || `Shot ${i + 1}`}\nNarasi: ${desc}`
    }).join('\n\n')
    sourceSection = `DESKRIPSI STORYBOARD (sumber untuk rekonstruksi dialog):
${sbList}`
  }

  const prompt = `Kamu adalah penulis naskah drama profesional. Tugasmu adalah mengekstrak dan memetakan dialog ke tiap shot storyboard berdasarkan naskah berikut.

KONTEKS DRAMA:
Judul: ${dramaTitle ? dramaTitle + ' — ' : ''}${epTitle}
Genre: Drama post-apocalyptic / survival romance

KARAKTER:
${charList || '- (tidak ada data karakter)'}

${sourceSection}

TUGAS:
Cocokkan dialog dari naskah ke nomor shot yang sesuai. Tiap shot berlangsung beberapa detik — perhatikan urutan adegan dan konteksnya.

ATURAN OUTPUT WAJIB:
1. Output HARUS berupa JSON array saja — mulai langsung dengan '[', tidak ada teks sebelum atau sesudahnya
2. Format: { "shot": <nomor>, "dialogue": "<dialog>" }
3. Salin ucapan sesuai bahasa naskah tanpa menambah kata atau arahan akting. Pertahankan (O.S.) dan label narator. Format dialog: NamaKarakter: "kalimat yang diucapkan" (pisahkan antar karakter dengan \\n)
4. Shot murni visual tanpa ucapan → "dialogue": ""
5. Total elemen harus = ${sbs.value.length} (satu per shot)

CONTOH FORMAT:
[
  {"shot":1,"dialogue":""},
  {"shot":2,"dialogue":"Rani: \\"Sudah pulang?\\""},
  {"shot":3,"dialogue":"Raka (O.S.): \\"Baru sampai.\\""}
]

OUTPUT JSON:
`

  await copyText(prompt, 'Salin petunjuk ekstraksi dialog dari Naskah')
}

// ====== IMPORT HASIL EKSTRAK DIALOG DARI AI ======
const showImportDialogueModal = ref(false)
const importDialogueJson = ref('')

const importDialogueParsed = computed(() => {
  const raw = importDialogueJson.value.trim()
  if (!raw) return []

  // Coba ekstrak blok JSON array dari teks
  const jsonBlock = raw.match(/\[[\s\S]*\]/)
  const jsonStr = jsonBlock ? jsonBlock[0] : raw

  // --- Percobaan 1: JSON.parse langsung ---
  try {
    const arr = JSON.parse(jsonStr)
    if (Array.isArray(arr)) {
      return arr.filter(x => typeof x.shot === 'number').map(x => ({
        shot: x.shot,
        dialogue: (x.dialogue || '').trim(),
      }))
    }
  } catch {}

  // --- Percobaan 2: Perbaiki tanda kutip tidak ter-escape di dalam dialogue ---
  // AI sering mengembalikan: "dialogue": "Sun Jiao: "Nama?"\n..." (kutip tidak di-escape)
  try {
    // Split per shot-object menggunakan batas "}, {" atau "},\n{"
    // lalu ekstrak shot+dialogue dari tiap potongan secara manual
    const results = []
    // Pecah array menjadi per-objek shot
    const chunks = jsonStr
      .replace(/^\s*\[/, '')   // hapus [ awal
      .replace(/\]\s*$/, '')   // hapus ] akhir
      .split(/\},?\s*\{/)      // split di },{ atau }, {
    for (const chunk of chunks) {
      // Ekstrak nomor shot
      const shotMatch = chunk.match(/"shot"\s*:\s*(\d+)/)
      if (!shotMatch) continue
      const shotNum = parseInt(shotMatch[1], 10)
      // Ekstrak isi dialogue: ambil semua teks setelah "dialogue": " sampai akhir chunk
      // Gunakan regex greedy — cocok ke " terakhir sebelum akhir chunk
      const dlgMatch = chunk.match(/"dialogue"\s*:\s*"([\s\S]*)"/)
      if (!dlgMatch) {
        results.push({ shot: shotNum, dialogue: '' })
        continue
      }
      let dialogue = dlgMatch[1]
      // Bersihkan: hapus trailing whitespace/kutip sisa
      dialogue = dialogue.replace(/\\n/g, '\n').trimEnd()
      results.push({ shot: shotNum, dialogue })
    }
    if (results.length > 0) return results
  } catch {}

  return []
})

async function applyImportedDialogue() {
  const items = importDialogueParsed.value
  if (!items.length) return
  const toastId = toast.loading(`Menerapkan ${items.length} data dialog ke storyboard...`)
  let updated = 0
  let errors = 0
  for (const item of items) {
    const sb = sbs.value[item.shot - 1]
    if (!sb) continue
    try {
      await storyboardAPI.update(sb.id, { dialogue: item.dialogue })
      updated++
    } catch { errors++ }
  }
  await refresh()
  showImportDialogueModal.value = false
  importDialogueJson.value = ''
  if (errors) {
    toast.error(`Selesai: ${updated} berhasil, ${errors} error.`, { id: toastId })
  } else {
    toast.success(`${updated} dialog berhasil diimpor ke storyboard!`, { id: toastId })
  }
}

async function copyShotPromptFinal(sb, idx) {
  const info = getShotAudioInfo(sb)
  if (!info.hasDialogue) return
  const shotNum = idx + 1
  const title = sb.title || `Shot ${shotNum}`

  // Cari voice spec untuk karakter yang ada di dialog shot ini
  const lines = info.dialogue.split('\n').filter(l => l.trim())
  const charSpecs = workbenchVoiceSpecs.value.filter(v =>
    info.dialogue.toLowerCase().includes(v.name.toLowerCase())
  )

  let prompt = `=== PROMPT FINAL VOICEOVER — Shot #${shotNum}: ${title} ===\n\n`
  prompt += `📋 DIALOG:\n${info.dialogue}\n\n`

  if (charSpecs.length) {
    prompt += `🎙️ PENGATURAN SUARA PER KARAKTER:\n`
    for (const c of charSpecs) {
      prompt += `\n@${c.name} (${c.role})\n`
      prompt += `  Karakter Suara : ${c.voiceArchetype}\n`
      prompt += `  ElevenLabs     : ${c.settings}\n`
    }
    prompt += '\n'
  }

  prompt += `💡 INSTRUKSI:\n`
  prompt += `Baca dialog di atas dengan penuh emosi sesuai karakter. `
  prompt += `Pastikan intonasi alami dan sesuai konteks adegan film drama post-apocalyptic. `
  prompt += `Simpan hasil audio dengan nama file: ${String(shotNum).padStart(2, '0')}.mp3`

  await copyText(prompt, `Prompt Final Shot #${shotNum}`)
}

async function copyAllAudioDialogue() {
  const epTitle = episode.value?.title || 'Episode'
  let prompt = `=== PROMPT FINAL VOICEOVER — ${epTitle} (LENGKAP 1 EPISODE) ===\n\n`

  // Daftar pengaturan suara per karakter
  prompt += `🎙️ PENGATURAN SUARA KARAKTER:\n`
  for (const v of workbenchVoiceSpecs.value) {
    prompt += `\n@${v.name} (${v.role})\n`
    prompt += `  Karakter Suara : ${v.voiceArchetype}\n`
    prompt += `  ElevenLabs     : ${v.settings}\n`
  }

  prompt += `\n${'─'.repeat(60)}\n`
  prompt += `📋 NASKAH LENGKAP PER SHOT:\n\n`

  sbs.value.forEach((sb, i) => {
    const info = getShotAudioInfo(sb)
    if (!info.hasDialogue) return
    prompt += `Shot #${i + 1} — ${sb.title || `Shot ${i + 1}`}\n`
    prompt += `${info.dialogue}\n`
    prompt += `[Simpan sebagai: ${String(i + 1).padStart(2, '0')}.mp3]\n\n`
  })

  prompt += `${'─'.repeat(60)}\n`
  prompt += `💡 INSTRUKSI:\n`
  prompt += `Baca setiap dialog dengan penuh emosi sesuai karakter dan konteks adegan. `
  prompt += `Intonasi harus alami, sinematik, sesuai film drama post-apocalyptic. `
  prompt += `Ekspor setiap shot sebagai file terpisah sesuai nama yang tertera (01.mp3, 02.mp3, dst.) `
  prompt += `ATAU ekspor sebagai 1 file audio utuh episode.`

  await copyText(prompt, 'Prompt Final Voiceover Lengkap Episode')
}

const episodeHasBgm = computed(() => !!(episode.value?.bgm_audio_url || episode.value?.bgmAudioUrl))
const storyboardBgmCues = computed(() => sbs.value.flatMap((shot, index) => {
  const cue = (shot.bgm_prompt || shot.bgmPrompt || '').trim()
  return cue ? [`Shot ${shot.storyboard_number || index + 1} — ${isNoMusicCue(cue) ? 'Tanpa musik' : cue}`] : []
}).join('\n'))

const episodeBgmPrompt = computed(() => {
  return '[Instrumental] Cinematic post-apocalyptic dark suspense, deep sub-bass drones, tense acoustic guitar and cello melody, mysterious atmospheric synth pads, steady heartbeat pulse, 78 BPM, film score quality, ready for 90s short drama.'
})

async function uploadEpisodeBgm(event) {
  const file = event?.target?.files?.[0]
  if (!file || !epId.value) return
  const toastId = toast.loading('Mengunggah musik latar BGM episode...')
  try {
    const res = await uploadAPI.audio(file)
    const cleanUrl = res.url.replace(/^\/+/, '')
    await episodeAPI.update(epId.value, {
      bgm_audio_url: cleanUrl,
      bgm_audio_name: file.name,
    })
    await refresh()
    toast.success('Musik BGM Episode berhasil diunggah!', { id: toastId })
  } catch (err) {
    toast.error('Gagal mengunggah BGM: ' + (err.message || 'Error'), { id: toastId })
  } finally {
    if (event?.target) event.target.value = ''
  }
}

async function removeEpisodeBgm() {
  if (!epId.value) return
  if (!window.confirm('Hapus musik latar (BGM) episode ini?')) return
  try {
    await episodeAPI.update(epId.value, {
      bgm_audio_url: '',
      bgm_audio_name: '',
    })
    await refresh()
    toast.success('BGM Episode telah dihapus.')
  } catch {
    toast.error('Gagal menghapus BGM.')
  }
}

async function copyAllBgmPrompts() {
  const parts = activeBgmList.value.map(b => `${b.phase} - ${b.title} (${b.tempo}):\nPrompt: ${b.prompt}`)
  await copyText(parts.join('\n\n'), 'Semua Prompt Soundtrack BGM')
}

const dragOverSbId = ref(null)

function markShotAudioDrop(sb, event) {
  if (audioMasterStatus.value !== 'unlocked') return
  event.preventDefault()
  dragOverSbId.value = sb.id
}

async function handleDropShotAudio(sb, event) {
  if (audioMasterStatus.value !== 'unlocked') return
  event.preventDefault()
  dragOverSbId.value = null
  const file = event?.dataTransfer?.files?.[0]
  if (!file || !sb) return
  if (!/\.(mp3|wav|m4a|aac|ogg)$/i.test(file.name) && !file.type.startsWith('audio/')) {
    toast.error('File yang dijatuhkan harus berupa file audio (.mp3, .wav, .m4a).')
    return
  }
  await processShotAudioUpload(sb, file)
}

async function uploadShotAudio(sb, event) {
  const file = event?.target?.files?.[0]
  if (!file || !sb) return
  await processShotAudioUpload(sb, file)
  if (event?.target) event.target.value = ''
}

async function processShotAudioUpload(sb, file) {
  const shotNum = sbs.value.indexOf(sb) + 1
  const toastId = toast.loading(`Mengunggah trek audio dialog Shot #${shotNum}...`)
  try {
    const res = await uploadAPI.audio(file)
    const cleanUrl = res.url.replace(/^\/+/, '')
    await storyboardAPI.update(sb.id, {
      audio_url: cleanUrl,
      audio_name: file.name,
    })
    await refresh()
    toast.success(`Audio dialog Shot #${shotNum} berhasil dipasangkan! (${file.name})`, { id: toastId })
  } catch (err) {
    toast.error('Gagal mengunggah audio: ' + (err.message || 'Error'), { id: toastId })
  }
}

async function removeShotAudio(sb) {
  if (!sb) return
  const shotNum = sbs.value.indexOf(sb) + 1
  if (!window.confirm(`Hapus audio dialog untuk Shot #${shotNum}?`)) return
  try {
    await storyboardAPI.update(sb.id, {
      audio_url: '',
      audio_name: '',
    })
    await refresh()
    toast.success(`Audio dialog Shot #${shotNum} telah dihapus.`)
  } catch (err) {
    toast.error('Gagal menghapus audio.')
  }
}

async function batchUploadAudio(event) {
  const files = Array.from(event?.target?.files || []).filter(f => /\.(mp3|wav|m4a|aac|ogg)$/i.test(f.name) || f.type.startsWith('audio/'))
  if (!files.length) return
  const toastId = toast.loading(`Memetakan dan mengunggah ${files.length} file audio ke storyboard...`)
  let matchedCount = 0
  const total = sbs.value.length

  for (const file of files) {
    let targetIdx = detectAudioShotIndex(file.name, total)
    if (targetIdx < 0) {
      targetIdx = sbs.value.findIndex(s => !s.audio_url && !s.audioUrl)
    }
    if (targetIdx >= 0 && targetIdx < total) {
      const targetSb = sbs.value[targetIdx]
      try {
        const res = await uploadAPI.audio(file)
        await storyboardAPI.update(targetSb.id, {
          audio_url: res.url.replace(/^\/+/, ''),
          audio_name: file.name,
        })
        matchedCount++
      } catch (err) {
        console.warn('Gagal upload audio:', file.name, err)
      }
    }
  }
  await refresh()
  if (event?.target) event.target.value = ''
  if (matchedCount > 0) {
    toast.success(`Berhasil mengunggah & mencocokkan ${matchedCount} file audio ke storyboard episode!`, { id: toastId })
  } else {
    toast.error('Gagal mencocokkan file audio dengan shot storyboard.', { id: toastId })
  }
}

function detectAudioShotIndex(filename, totalShots) {
  const clean = filename.toLowerCase()
  if (/ending|anchor|cliffhanger|final/i.test(clean)) return totalShots - 1
  const patterns = [
    /(?:shot|scene|sc|sh|dialog|dialogue|audio)[_-]?0*(\d+)/i,
    /(?:^|[^\d])0*(\d+)(?:\.mp3|\.wav|\.m4a|\.aac|\.ogg|$)/i,
  ]
  for (const p of patterns) {
    const match = clean.match(p)
    if (match && match[1]) {
      const num = parseInt(match[1], 10)
      if (num >= 1 && num <= totalShots) return num - 1
    }
  }
  return -1
}

/**
 * Returns audio/dialogue info for a storyboard shot.
 * - hasDialogue: true when the shot has actual spoken dialogue
 * - isSilent: true when it's a visual-only shot (no dialogue)
 * - dialogue: the full dialogue text (may be multi-character)
 * - sceneDesc: truncated scene description for silent shots
 */
function getShotAudioInfo(sb) {
  const dialogueText = ((sb.dialogue ?? sb.dialog ?? '') + '').trim()
  const hasDialogue = dialogueText.length > 0
  const rawDesc = sb.description || sb.result || ''
  const sceneDesc = rawDesc.length > 120 ? rawDesc.slice(0, 120) + '…' : rawDesc
  return {
    hasDialogue,
    isSilent: !hasDialogue,
    dialogue: dialogueText,
    sceneDesc,
  }
}

async function uploadPhaseBgm(idx, spec, event) {
  const file = event?.target?.files?.[0]
  if (!file || !epId.value) return
  const toastId = toast.loading(`Mengunggah soundtrack BGM ${spec.title}...`)
  try {
    const res = await uploadAPI.audio(file)
    const cleanUrl = res.url.replace(/^\/+/, '')
    const tracks = { ...(parsedBgmTracks.value || {}) }
    tracks[idx] = { url: cleanUrl, name: file.name, title: spec.title }
    const updates = {
      bgm_tracks: JSON.stringify(tracks),
    }
    if (idx === 0) {
      updates.bgm_audio_url = cleanUrl
      updates.bgm_audio_name = file.name
    }
    await episodeAPI.update(epId.value, updates)
    await refresh()
    toast.success(`Soundtrack BGM ${spec.title} berhasil diunggah!`, { id: toastId })
  } catch (err) {
    toast.error('Gagal mengunggah BGM: ' + (err.message || 'Error'), { id: toastId })
  } finally {
    if (event?.target) event.target.value = ''
  }
}

async function removePhaseBgm(idx) {
  if (!epId.value) return
  if (!window.confirm('Hapus musik latar (BGM) ini?')) return
  try {
    const tracks = { ...(parsedBgmTracks.value || {}) }
    delete tracks[idx]
    const updates = {
      bgm_tracks: JSON.stringify(tracks),
    }
    if (idx === 0) {
      updates.bgm_audio_url = ''
      updates.bgm_audio_name = ''
    }
    await episodeAPI.update(epId.value, updates)
    await refresh()
    toast.success('BGM telah dihapus.')
  } catch {
    toast.error('Gagal menghapus BGM.')
  }
}

// ===== AKOMODASI VIDEO EKSTERNAL & EKSTRAKSI JANGKAR AKHIR =====
async function uploadShotVideo(sb, event) {
  const file = event?.target?.files?.[0]
  if (!file || !sb) return
  const shotNum = sbs.value.indexOf(sb) + 1
  const toastId = toast.loading(`Mengunggah video untuk Shot #${shotNum}...`)
  try {
    const res = await uploadAPI.video(file)
    const updatePayload = {
      video_url: res.url.replace(/^\/+/, ''),
    }

    // Jika ini shot terakhir, ekstrak frame akhirnya secara otomatis
    if (sbs.value.indexOf(sb) === sbs.value.length - 1) {
      try {
        const frameDataUrl = await extractVideoEndingFrame(file)
        if (frameDataUrl) {
          const imgFile = dataURLtoFile(frameDataUrl, `anchor_shot_${shotNum}.jpg`)
          const imgRes = await uploadAPI.image(imgFile)
          updatePayload.last_frame_image = imgRes.url.replace(/^\/+/, '')
        }
      } catch (e) {
        console.warn('Gagal ekstrak frame akhir otomatis:', e)
      }
    }

    await storyboardAPI.update(sb.id, updatePayload)
    await refresh()
    toast.success(`Video untuk Shot #${shotNum} berhasil diperbarui!`, { id: toastId })
  } catch (err) {
    toast.error('Gagal mengunggah video: ' + (err.message || 'Error'), { id: toastId })
  } finally {
    if (event?.target) event.target.value = ''
  }
}

async function captureAndSaveLastFrame(sb) {
  if (!sb) return
  const videoUrl = getVideoUrl(sb)
  if (!videoUrl) return
  const shotNum = sbs.value.indexOf(sb) + 1
  const toastId = toast.loading('Mengekstrak frame akhir dari video...')
  try {
    const fullUrl = videoSourceUrl(videoUrl)
    const frameDataUrl = await extractVideoEndingFrame(fullUrl)
    if (!frameDataUrl) throw new Error('Gagal mengekstrak frame dari video.')
    const imgFile = dataURLtoFile(frameDataUrl, `anchor_shot_${shotNum}.jpg`)
    const imgRes = await uploadAPI.image(imgFile)
    await storyboardAPI.update(sb.id, {
      last_frame_image: imgRes.url.replace(/^\/+/, ''),
    })
    await refresh()
    toast.success('Frame akhir berhasil ditangkap sebagai Jangkar Kontinuitas Episode!', { id: toastId })
  } catch (err) {
    toast.error('Gagal menangkap frame: ' + (err.message || 'Error'), { id: toastId })
  }
}

function extractVideoEndingFrame(source) {
  return new Promise((resolve, reject) => {
    try {
      const video = document.createElement('video')
      video.crossOrigin = 'anonymous'
      video.preload = 'metadata'
      video.src = typeof source === 'string' ? source : URL.createObjectURL(source)
      video.onloadedmetadata = () => {
        const dur = video.duration || 1
        video.currentTime = Math.max(0, dur - 0.05)
      }
      video.onseeked = () => {
        const canvas = document.createElement('canvas')
        canvas.width = video.videoWidth || 1280
        canvas.height = video.videoHeight || 720
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
          resolve(canvas.toDataURL('image/jpeg', 0.92))
        } else {
          resolve('')
        }
      }
      video.onerror = () => reject(new Error('Gagal memuat video.'))
    } catch (e) {
      reject(e)
    }
  })
}

function dataURLtoFile(dataurl, filename) {
  const arr = dataurl.split(',')
  const mime = arr[0].match(/:(.*?);/)?.[1] || 'image/jpeg'
  const bstr = atob(arr[1])
  let n = bstr.length
  const u8arr = new Uint8Array(n)
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n)
  }
  return new File([u8arr], filename, { type: mime })
}
</script>

<style scoped>
.language-choice { margin: auto; width: min(420px, 90vw); display: grid; gap: 16px; padding: 24px; }
.language-choice p { line-height: 1.55; opacity: .8; }
.language-choice select { width: 100%; height: 42px; }
.language-choice option { color: #151515; background: white; }
.character-face-controls { display:flex; align-items:center; flex-wrap:wrap; gap:6px; }
.character-face-preview { padding:0; border:0; background:none; cursor:pointer; }
.character-face-preview img { display:block; width:36px; height:36px; object-fit:cover; border-radius:4px; }
.audio-mode-card { padding:16px; }
.audio-mode-card p { font-size:12px; line-height:1.6; margin:8px 0; }
.audio-mode-card summary { cursor:pointer; margin:12px 0; }
.audio-native-preview { white-space:pre-wrap; overflow-wrap:anywhere; font-size:11px; line-height:1.6; max-height:280px; overflow:auto; color:var(--text-1); }

/* ===== STUDIO MEJA KERJA PRODUKSI AUDIO MANDIRI ===== */
.audio-workbench {
  display: flex;
  flex-direction: column;
  flex: 1;
  overflow: hidden;
  height: 100%;
  background: var(--surface-base, #f7f8fa);
}
.audio-bar-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.audio-workbench-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 18px 24px;
}
.audio-workbench-body > * {
  flex-shrink: 0;
}
.audio-workbench-body details > summary {
  cursor: pointer;
  font-weight: 600;
}
.audio-workbench-body .audio-bar-actions {
  margin: 10px 0;
}

.ac-col-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
  padding-right: 4px;
}
.as-empty-note {
  font-size: 12px;
  color: var(--text-2, #5c6370);
  background: var(--surface-raised, #ffffff);
  border: 1px dashed var(--border, #e7e9ee);
  border-radius: 8px;
  padding: 24px;
  text-align: center;
}

/* Kolom Samping (Sidebar Cards) */
.ac-col-side {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.ac-card {
  background: var(--surface-raised, #ffffff);
  border: 1px solid var(--border, #e7e9ee);
  box-shadow: var(--shadow-sm, 0 1px 2px rgba(16,24,40,0.05));
  border-radius: var(--radius, 10px);
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ac-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.ac-card-head strong {
  color: var(--text-0, #17181a);
  font-size: 13.5px;
  font-weight: 600;
}
.ac-card-desc {
  font-size: 12px;
  color: var(--text-2, #5c6370);
  margin: 0;
  line-height: 1.45;
}
.ac-card-desc strong {
  color: var(--text-0, #17181a);
}
.ac-voice-full-card {
  border-left: 4px solid #0284c7;
}
.ac-bgm-card {
  border-left: 4px solid #a855f7;
}
.ac-bgm-prompt-box {
  background: var(--bg-2, #f1f3f6);
  border: 1px solid var(--border, #e7e9ee);
  border-radius: 8px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.prompt-box-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-1, #3a3f47);
}
.prompt-box-code {
  font-size: 11px;
  color: var(--text-0, #17181a);
  background: var(--surface-raised, #ffffff);
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--border, #e7e9ee);
  white-space: pre-wrap;
  word-break: break-word;
  margin: 0;
  max-height: 80px;
  overflow-y: auto;
}
.ac-voice-list-card {
  border-left: 4px solid #0284c7;
}
.ac-voice-scroll {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 280px;
  overflow-y: auto;
  padding-right: 4px;
}
.ac-mini-voice-item {
  background: var(--bg-2, #f1f3f6);
  border: 1px solid var(--border, #e7e9ee);
  border-radius: 8px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ac-mini-voice-item .as-pill-tag {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--surface-raised, #ffffff);
  border: 1px solid var(--border, #e7e9ee);
  color: var(--text-2, #5c6370);
}

/* Shot Audio Card */
.as-shot-audio-card {
  background: var(--surface-raised, #ffffff);
  border: 1px solid var(--border, #e7e9ee);
  box-shadow: var(--shadow-sm, 0 1px 2px rgba(16,24,40,0.05));
  border-radius: var(--radius, 10px);
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: all 0.2s ease;
}
.as-shot-audio-card.is-drop-active {
  border: 2px dashed #0284c7;
  background: rgba(2, 132, 199, 0.05);
}
.as-card-dropzone-active {
  border: 2px dashed #0284c7;
  background: rgba(2, 132, 199, 0.1);
  border-radius: 8px;
  padding: 16px;
  text-align: center;
  font-size: 12px;
  font-weight: 600;
  color: #0284c7;
}
.as-file-hint {
  font-size: 10px;
  color: var(--text-2, #5c6370);
  background: var(--bg-2, #f1f3f6);
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid var(--border, #e7e9ee);
}
.as-shot-top {
  display: flex;
  align-items: center;
  gap: 8px;
}
.as-shot-num {
  font-size: 11px;
  font-weight: 700;
  color: var(--accent, #f97316);
  background: rgba(249, 115, 22, 0.10);
  border: 1px solid rgba(249, 115, 22, 0.20);
  padding: 2px 7px;
  border-radius: 4px;
}
.as-shot-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-0, #17181a);
  flex: 1;
}
.as-status-chip {
  font-size: 10.5px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 4px;
}
.as-status-chip.ready {
  background: rgba(22, 163, 74, 0.12);
  color: #15803d;
  border: 1px solid rgba(22, 163, 74, 0.25);
}
.as-status-chip.pending {
  background: rgba(217, 119, 6, 0.12);
  color: #b45309;
  border: 1px solid rgba(217, 119, 6, 0.25);
}
/* silent shot muted gray badge */
.as-status-chip.silent {
  background: var(--bg-2, #f1f3f6);
  color: var(--text-2, #5c6370);
  border: 1px solid var(--border, #e7e9ee);
}

/* Dialogue block — green tinted box for shots with dialogue */
.as-dialogue-block {
  background: rgba(22, 163, 74, 0.07);
  border: 1px solid rgba(22, 163, 74, 0.22);
  border-radius: 8px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dialogue-block-label {
  font-size: 10.5px;
  font-weight: 700;
  color: #15803d;
  letter-spacing: 0.01em;
}

/* Silent block — muted gray for visual-only shots */
.as-silent-block {
  background: var(--bg-2, #f1f3f6);
  border: 1px solid var(--border, #e7e9ee);
  border-radius: 8px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.silent-block-label {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--text-2, #5c6370);
  letter-spacing: 0.01em;
}
.as-scene-desc-text {
  font-size: 11.5px;
  color: var(--text-1, #3a3f47);
  line-height: 1.5;
  font-style: italic;
}
.silent-note-text {
  font-size: 11px;
  color: var(--text-2, #5c6370);
  line-height: 1.4;
  margin-top: 2px;
}

/* Silent shot card — slightly dimmer */
.as-shot-audio-card.is-silent-shot {
  opacity: 0.80;
}

/* Workflow guide card in sidebar */


/* ===== MODAL: Import Dialog dari AI ===== */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  z-index: 999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
.modal-box {
  background: var(--surface-raised, #ffffff);
  border: 1px solid var(--border, #e7e9ee);
  border-radius: 14px;
  box-shadow: 0 8px 40px rgba(0,0,0,0.18);
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px 22px;
  width: 100%;
  max-height: 90vh;
  overflow-y: auto;
}
.aidialog-import-box {
  max-width: 620px;
}
.modal-box-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.modal-box-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 700;
  color: var(--text-0, #17181a);
}
.modal-box-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  border-top: 1px solid var(--border, #e7e9ee);
  padding-top: 12px;
}
.aidialog-step {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.aidialog-step-num {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  min-width: 24px;
  border-radius: 50%;
  background: var(--accent, #f97316);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  margin-top: 2px;
}
.aidialog-step-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.aidialog-step-body strong {
  font-size: 13px;
  color: var(--text-0, #17181a);
}
.aidialog-step-sub {
  font-size: 11.5px;
  color: var(--text-2, #5c6370);
}
.aidialog-textarea {
  width: 100%;
  background: var(--bg-2, #f1f3f6);
  border: 1px solid var(--border, #e7e9ee);
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 11.5px;
  color: var(--text-0, #17181a);
  resize: vertical;
  min-height: 160px;
  margin-top: 6px;
  outline: none;
  line-height: 1.5;
}
.aidialog-textarea:focus {
  border-color: var(--accent, #f97316);
}
.aidialog-preview {
  background: var(--bg-2, #f1f3f6);
  border: 1px solid var(--border, #e7e9ee);
  border-radius: 8px;
  padding: 10px 12px;
}
.aidialog-preview-title {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--text-1, #3a3f47);
  margin-bottom: 8px;
}
.aidialog-preview-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 200px;
  overflow-y: auto;
}
.aidialog-preview-row {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  font-size: 11px;
  opacity: 0.55;
}
.aidialog-preview-row.has-dialog {
  opacity: 1;
}
.aidialog-shot-num {
  font-weight: 700;
  color: var(--accent, #f97316);
  min-width: 56px;
  font-family: monospace;
  font-size: 10.5px;
}
.aidialog-preview-text {
  color: var(--text-1, #3a3f47);
  line-height: 1.4;
  white-space: pre-line;
}
.aidialog-error {
  font-size: 12px;
  color: #dc2626;
  background: rgba(220, 38, 38, 0.08);
  border: 1px solid rgba(220, 38, 38, 0.25);
  border-radius: 6px;
  padding: 8px 12px;
}
.as-dialogue-quote {
  font-size: 12.5px;
  color: var(--text-0, #17181a);
  font-style: normal;
  line-height: 1.5;
  background: var(--bg-2, #f1f3f6);
  padding: 9px 12px;
  border-radius: 6px;
  border-left: 3px solid var(--accent, #f97316);
}
.as-audio-playback {
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: rgba(22, 163, 74, 0.08);
  border: 1px solid rgba(22, 163, 74, 0.25);
  border-radius: 8px;
  padding: 8px 10px;
}
.as-audio-filename {
  font-size: 11.5px;
  font-weight: 600;
  color: #15803d;
}
.as-native-audio {
  height: 32px;
  width: 100%;
}
.as-audio-upload-action {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

/* Inspector Lip-Sync & Audio */
.video-audio-lipsync-section {
  border-top: 1px solid var(--border, #e7e9ee);
  padding-top: 12px;
  margin-top: 8px;
}
.video-audio-player-card {
  background: rgba(22, 163, 74, 0.08);
  border: 1px solid rgba(22, 163, 74, 0.25);
  border-radius: 8px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.audio-head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.audio-filename {
  font-size: 11px;
  font-weight: 600;
  color: #15803d;
  max-width: 240px;
}
.video-audio-ctrl {
  width: 100%;
  height: 28px;
}
.audio-status-callout {
  font-size: 11px;
  color: var(--text-1, #3a3f47);
  line-height: 1.35;
}
.video-audio-upload-card {
  background: var(--bg-2, #f1f3f6);
  border: 1px dashed var(--border, #e7e9ee);
  border-radius: 8px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.audio-cue-text {
  font-size: 11px;
  color: var(--text-2, #5c6370);
  font-style: italic;
}
.video-task-audio-tag {
  font-size: 10.5px;
  color: #15803d;
  background: rgba(22, 163, 74, 0.12);
  border: 1px solid rgba(22, 163, 74, 0.25);
  padding: 1px 5px;
  border-radius: 3px;
  font-weight: 600;
}
.ext-video-single-section {
  border-top: 1px solid var(--border-color, #1f2937);
  padding-top: 12px;
  margin-top: 8px;
}
.last-frame-preview-box {
  background: #000000;
  border: 1px solid rgba(245, 158, 11, 0.35);
  border-radius: 6px;
  padding: 6px;
}
.last-frame-thumb {
  width: 100%;
  max-height: 140px;
  object-fit: cover;
  border-radius: 4px;
  display: block;
}
.capture-anchor-action {
  margin-top: 4px;
}
.as-col {
  display: flex;
  flex-direction: column;
  background: var(--surface-secondary, #111827);
  border: 1px solid var(--border-color, #1f2937);
  border-radius: 10px;
  overflow: hidden;
}
.as-col-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  background: rgba(255, 255, 255, 0.03);
  border-bottom: 1px solid var(--border-color, #1f2937);
}
.as-col-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: #f3f4f6;
}
.as-count {
  font-size: 11px;
  font-family: monospace;
  color: #9ca3af;
  background: rgba(255, 255, 255, 0.06);
  padding: 2px 7px;
  border-radius: 4px;
}
.as-col-body {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-y: auto;
  flex: 1;
}
.as-empty-note {
  font-size: 12px;
  color: #6b7280;
  text-align: center;
  padding: 24px 12px;
}
/* Kolom Voiceover */
.as-voice-card {
  background: rgba(255, 255, 255, 0.02);
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 8px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.as-voice-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.as-char-name {
  font-size: 13.5px;
  color: #60a5fa;
}
.as-pill-tag {
  font-size: 10.5px;
  background: rgba(96, 165, 250, 0.15);
  color: #93c5fd;
  padding: 1px 6px;
  border-radius: 4px;
}
.as-voice-settings {
  font-size: 11px;
  color: #a78bfa;
  background: rgba(167, 139, 250, 0.08);
  border: 1px dashed rgba(167, 139, 250, 0.25);
  padding: 6px 8px;
  border-radius: 6px;
  word-break: break-all;
}
.as-voice-desc {
  font-size: 11.5px;
  color: #9ca3af;
  line-height: 1.4;
}
.as-script-box {
  background: rgba(0, 0, 0, 0.25);
  border-radius: 6px;
  padding: 8px 10px;
  border: 1px solid rgba(255, 255, 255, 0.05);
}
.as-box-label {
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #6b7280;
  margin-bottom: 4px;
  font-weight: 600;
}
.as-box-text {
  font-size: 11.5px;
  color: #e5e7eb;
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.45;
  margin: 0;
  max-height: 140px;
  overflow-y: auto;
}
/* Kolom BGM */
.as-bgm-card {
  background: rgba(255, 255, 255, 0.02);
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 8px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.as-bgm-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.as-bgm-phase {
  font-size: 10px;
  font-weight: 700;
  color: #c084fc;
  letter-spacing: 0.04em;
  background: rgba(192, 132, 252, 0.12);
  padding: 2px 6px;
  border-radius: 4px;
}
.as-bpm {
  font-size: 11px;
  color: #9ca3af;
}
.as-bgm-title {
  font-size: 13px;
  color: #f3f4f6;
}
.as-bgm-desc {
  font-size: 11px;
  color: #9ca3af;
  margin: 0;
  line-height: 1.4;
}
.as-bgm-code {
  font-size: 10.5px;
  color: #e2e8f0;
  background: rgba(0, 0, 0, 0.25);
  padding: 8px;
  border-radius: 6px;
  line-height: 1.4;
  border-left: 2px solid #a855f7;
  word-break: break-word;
}
.text-purple {
  color: #c084fc;
}
.voice-reference-hint {
  margin: 8px 0 0;
  font-size: 11px;
  line-height: 1.6;
  color: var(--text-3);
}
/* ===== Studio Layout ===== */
.studio {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 8px;
  gap: 8px;
  background: var(--surface-base);
  /* 选中态:中性反色(浅色近黑/深色近白),与进行中(蓝脉冲)/已完成(绿勾)区分,
     遵循「颜色只承担状态指示」——选中不是状态,保持无色 */
  --sel: var(--text-0);
  --sel-bg: var(--bg-active);
  --sel-text: var(--text-0);
  --sel-glow: var(--bg-hover);
}

.studio-topbar {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
  min-height: 40px;
  padding: 4px 10px;
  border-radius: var(--radius-lg);
  background: var(--header-bg);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-card);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
}

.studio-topbar-main,
.sidebar,
.main {
  background: var(--surface-raised);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-card);
}

.studio-topbar-main {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 0;
  border: 0;
  box-shadow: none;
  backdrop-filter: none;
  background: transparent;
  min-width: 0;
}

/* 用更高特异性压过后面的 .back-btn{height:40px}，保持顶栏紧凑 */
.studio-topbar .topbar-back {
  width: auto;
  min-width: 72px;
  padding: 0 12px;
  min-height: 44px;
  border-radius: var(--radius-pill);
  white-space: nowrap;
  font-size: 11px;
}

.studio-identity {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.studio-overline {
  display: none;
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--text-3);
}

.studio-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.studio-title {
  font-size: 13px;
  line-height: 1;
  letter-spacing: -0.04em;
  overflow-wrap: anywhere;
}

.studio-episode-chip {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 8px;
  border-radius: var(--radius-pill);
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: 9px;
  font-weight: 700;
}

.studio-meta-row {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  min-width: 0;
}

.studio-meta-pill {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 8px;
  border-radius: var(--radius-pill);
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: 8px;
  font-weight: 600;
  white-space: nowrap;
}

.studio-meta-pill.is-stage {
  display: none;
}
.studio-meta-pill.is-progress {
  background: var(--success-bg);
  color: var(--success);
}
.studio-meta-inline {
  font-size: 9px;
  color: var(--text-3);
  font-weight: 600;
  white-space: nowrap;
}

.studio-topbar-side {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  min-width: 0;
}

.studio-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.studio-topbar .btn {
  min-height: 44px;
  padding: 0 9px;
  font-size: 10.5px;
  white-space: nowrap;
}
.studio-topbar .btn-icon { min-width: 44px; padding: 0; }

.studio-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 8px;
}

/* ===== Sidebar ===== */
.sidebar {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-height: 0;
  border-radius: var(--radius);
}
.pipeline-toggle {
  width: 100%;
  min-height: 44px;
  justify-content: flex-start;
  border-radius: 0;
  text-align: left;
  white-space: normal;
}
.pipeline-toggle svg { flex-shrink: 0; }
.pipeline-toggle span { min-width: 0; overflow-wrap: anywhere; }
.pipeline-toggle:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.pipeline-chevron { margin-inline-start: auto; }
.pipeline-open .pipeline-chevron { transform: rotate(180deg); }
.back-btn {
  min-width: 40px; width: auto; height: 40px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  gap: 6px;
  padding: 0 12px;
  border: none; border-radius: var(--radius-pill);
  background: var(--overlay-track); color: var(--text-1);
  cursor: pointer; transition: all 0.18s var(--ease-out);
  font-size: 12px;
  font-weight: 650;
  line-height: 1;
}
.back-btn:hover {
  background: var(--bg-active);
  color: var(--text-0);
}
.back-btn:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3.5px var(--button-focus);
}

/* Pipeline Nav */
.pipeline { display: none; flex: 1; min-height: 0; overflow-y: auto; padding: 8px 10px; flex-direction: column; gap: 8px; }
.pipeline-open .pipeline { display: flex; max-height: min(48dvh, 360px); }
.pipe-section { display: flex; flex-direction: column; gap: 2px; }
.pipe-section-label {
  display: flex; align-items: center; gap: 5px;
  font-size: 10.5px; font-weight: 700; color: var(--text-3);
  text-transform: uppercase; letter-spacing: 0.06em;
  padding: 0 7px 2px;
}
/* 分组标题保持中性灰,状态色只在左侧小指示器上 */
.pipe-section-state {
  width: 13px; height: 13px; border-radius: 999px; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
}
.pipe-section.is-done .pipe-section-state {
  background: var(--success-bg); color: var(--success);
  border: 1px solid var(--success-bg);
}
.pipe-section-dot {
  width: 5px; height: 5px; border-radius: 999px;
  background: var(--text-3); opacity: 0.55;
}
.pipe-section-pulse {
  width: 6px; height: 6px; border-radius: 999px;
  background: var(--accent);
  animation: pipeSectionPulse 1.6s var(--ease-out) infinite;
}
@keyframes pipeSectionPulse {
  0% { box-shadow: 0 0 0 0 var(--accent-glow); }
  70% { box-shadow: 0 0 0 5px transparent; }
  100% { box-shadow: 0 0 0 0 transparent; }
}
.pipe-section-tag {
  font-size: 9.5px; font-weight: 600; letter-spacing: 0.03em;
  color: var(--text-2); background: var(--bg-2);
  border-radius: 999px; padding: 1px 5px;
  text-transform: none;
}
/* 子步骤进行中:与大环节同步的脉冲点 */
.pipe-item.doing { color: var(--text-1); }
.pipe-item.doing .pipe-icon {
  background: var(--accent-bg);
  border-color: var(--accent-glow);
}
.pipe-item-pulse {
  width: 6px; height: 6px; border-radius: 999px;
  background: var(--accent);
  animation: pipeSectionPulse 1.6s var(--ease-out) infinite;
}
.pipe-item {
  position: relative;
  display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 10px;
  padding: 7px 10px;
  min-height: 44px;
  border-radius: var(--radius);
  font-size: 13px; font-weight: 600;
  background: transparent; border: 1px solid transparent; color: var(--text-2); cursor: pointer;
  transition: all 0.18s var(--ease-out); width: 100%; text-align: left;
}
.pipe-item:hover {
  background: var(--bg-hover);
  border-color: transparent;
  color: var(--text-0);
}
.pipe-item.active {
  background: var(--sel-bg);
  color: var(--sel-text);
  border-color: transparent;
  box-shadow: none;
}
/* ChatFire 签名：激活步骤左侧 3px 品牌色圆角指示条 */
.pipe-item.active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 9px;
  bottom: 9px;
  width: 3px;
  border-radius: 999px;
  background: var(--accent);
}
.pipe-item:focus-visible {
  outline: none;
  border-color: var(--action-primary);
  box-shadow: 0 0 0 3px var(--button-focus), var(--button-shadow);
}
.pipe-item.done { color: var(--text-2); }
.pipe-item-sub {
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  padding: 5px 8px;
  position: relative;
  min-height: 34px;
}

.pipe-item-sub:not(:last-child)::after {
  content: '';
  position: absolute;
  left: 15px;
  top: 23px;
  bottom: -6px;
  width: 1px;
  background: var(--border);
}

.pipe-icon {
  width: 16px; height: 16px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  background: var(--bg-2); border: 1px solid var(--border);
  color: var(--text-3); flex-shrink: 0; transition: all 0.15s;
  position: relative;
  z-index: 1;
}
.pipe-item.active .pipe-icon { background: var(--sel); border-color: var(--sel); color: var(--surface-raised); }
.pipe-item.done .pipe-icon { background: var(--success-bg); border-color: var(--success-bg); color: var(--success); }
.pipe-item.active.done .pipe-icon { background: var(--sel); border-color: var(--sel); color: var(--surface-raised); }
.icon-active { background: var(--sel) !important; border-color: var(--sel) !important; color: var(--surface-raised) !important; }
.icon-done { background: var(--success-bg) !important; border-color: var(--success-bg) !important; color: var(--success) !important; }
.pipe-item.active.done .icon-done { background: var(--sel) !important; border-color: var(--sel) !important; color: var(--surface-raised) !important; }

.pipe-label { flex: 1; font-size: 12.5px; }
.pipe-copy { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.pipe-sub {
  display: none;
  font-size: 10px;
  line-height: 1.35;
  color: var(--text-3);
  font-weight: 500;
}
.pipe-badge {
  font-size: 9px; font-weight: 700; padding: 1px 5px;
  border-radius: 99px; background: var(--bg-3); color: var(--text-3);
  font-family: var(--font-mono);
}
.pipe-badge.badge-done { background: var(--success-bg); color: var(--success); }
.pipe-spinner { width: 10px; height: 10px; border: 1.5px solid var(--accent-bg); border-top-color: var(--accent); border-radius: 50%; animation: spin 0.8s linear infinite; }

/* Sidebar Bottom */
.sidebar-bottom {
  padding: 9px 10px 10px;
  border-top: 1px solid var(--border);
  display: flex; flex-direction: column; gap: 7px;
  flex-shrink: 0;
  background: var(--surface-soft);
}
/* 收起/展开按钮 */
.sidebar-toggle {
  display: flex; align-items: center; justify-content: center; gap: 5px;
  width: 100%; min-height: 22px;
  border: none; border-radius: 6px;
  background: transparent; color: var(--text-3);
  font: 600 11px var(--font-body);
  cursor: pointer; transition: background 0.14s, color 0.14s;
}
.sidebar-toggle:hover { background: var(--bg-hover); color: var(--text-0); }
.sidebar-toggle-icon { transition: transform 0.22s var(--ease-out); flex-shrink: 0; }
.sidebar.collapsed .sidebar-toggle-icon { transform: rotate(180deg); }

/* ===== 收起态：窄图标栏 ===== */
/* 收起态：进行中步骤的角标脉冲点 */
.pipe-mini-pulse {
  position: absolute; top: -3px; right: -3px;
  width: 7px; height: 7px; border-radius: 50%;
  background: var(--accent);
  border: 1.5px solid var(--surface-raised);
  animation: pipeSectionPulse 1.6s var(--ease-out) infinite;
}
.sidebar-bottom { display: none; }
/* 步骤跑马灯：四段主流程进度条，当前段流动光效 */
.sidebar-progress {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 2px 2px 4px;
}
.sidebar-progress-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.sidebar-progress-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-1);
}
.sidebar-progress-count {
  flex-shrink: 0;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-3);
}
.sidebar-progress-track {
  display: flex;
  gap: 4px;
}
.sidebar-progress-seg {
  position: relative;
  flex: 1;
  height: 5px;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: var(--overlay-track);
  cursor: pointer;
  overflow: hidden;
  transition: background 0.2s var(--ease-out), transform 0.15s var(--ease-out);
}
.sidebar-progress-seg:hover { transform: scaleY(1.6); }
.sidebar-progress-seg:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px var(--button-focus);
}
.sidebar-progress-seg.done { background: var(--success); }
.sidebar-progress-seg.current { background: var(--accent-bg); }
/* 跑马灯流动光：当前段内的渐变高光持续滑动 */
.sidebar-progress-seg.current .sidebar-progress-seg-fill {
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg,
    var(--accent) 0%,
    color-mix(in srgb, var(--accent) 30%, #fff 70%) 50%,
    var(--accent) 100%);
  background-size: 220% 100%;
  animation: seg-marquee 1.5s linear infinite;
}
.sidebar-progress-seg:not(.current) .sidebar-progress-seg-fill { display: none; }
@keyframes seg-marquee {
  from { background-position: 220% 0; }
  to { background-position: -220% 0; }
}
.sidebar-progress-labels {
  display: flex;
  gap: 4px;
}
.sidebar-progress-labels span {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: center;
  font-size: 10.5px;
  color: var(--text-3);
}
.sidebar-progress-labels span.done { color: var(--success); }
.sidebar-progress-labels span.on {
  color: var(--accent-text);
  font-weight: 700;
}
.refresh-btn {
  width: 100%; display: flex; align-items: center; justify-content: center; gap: 6px;
  min-height: 28px;
  padding: 0 10px; font-size: 12.5px; font-weight: 650; color: var(--button-text);
  background: var(--button-bg); border: 1px solid var(--button-border); border-radius: var(--button-radius);
  cursor: pointer; transition: all 0.18s var(--ease-out);
  box-shadow: var(--button-shadow);
}
.refresh-btn:hover {
  background: var(--button-bg-hover);
  border-color: var(--button-border-hover);
  color: var(--button-text-hover);
  box-shadow: var(--button-shadow-hover);
}
.refresh-btn:focus-visible {
  outline: none;
  border-color: var(--action-primary);
  box-shadow: 0 0 0 3px var(--button-focus), var(--button-shadow-hover);
}

/* ===== Main Content ===== */
.main { flex: 1; display: flex; flex-direction: column; min-width: 0; min-height: 0; border-radius: var(--radius); }
.content-panel { flex: 1; display: flex; flex-direction: column; position: relative; min-height: 0; }
.stage-subnav {
  align-self: flex-start;
  margin: 4px 12px 0;
  max-width: calc(100% - 24px);
  overflow-x: auto;
  flex-shrink: 0;
}
.stage-subnav-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  /* 压过全局 .seg-item{padding:7px 16px}，收紧子导航高度 */
  padding: 4px 13px;
  font-size: 12px;
}
.stage-subnav-item.active {
  background: var(--seg-active-bg);
  color: var(--text-0);
  box-shadow: 0 1px 4px rgba(0,0,0,0.12);
}
.stage-subnav-item.done {
  color: var(--text-1);
}
.stage-subnav-item.active.done {
  color: var(--text-0);
}
.stage-subnav-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--success);
}

/* Toolbar */
.step-toolbar {
  display: flex; align-items: center; flex-wrap: wrap; gap: 10px;
  min-height: 44px;
  padding: 8px 12px; border-bottom: 1px solid var(--border);
  background: var(--surface-raised); flex-shrink: 0;
}
.prod-toolbar { background: var(--surface-raised); }
.toolbar-left { display: flex; align-items: center; gap: 8px; flex: 1; }
.toolbar-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.step-indicator { display: flex; align-items: center; gap: 8px; }
.step-num {
  width: 26px; height: 26px; border-radius: 10px;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--accent-bg);
  font-family: var(--font-mono); font-size: 10px; font-weight: 800; color: var(--accent-text); letter-spacing: 0.05em;
}
.step-name { font-size: 12.5px; font-weight: 700; color: var(--text-1); font-family: var(--font-display); }
.char-count { font-size: 11px; color: var(--text-3); font-family: var(--font-mono); }

/* Editor Area */
.step-editor { flex: 1; display: flex; flex-direction: column; min-height: 0; }
.fill-textarea {
  flex: 1; min-height: 16rem; border: none; border-radius: 0; padding: 14px 12px;
  font-size: 16px; line-height: 1.9; resize: vertical; outline: none;
  font-family: var(--font-body); background: var(--bg-input); color: var(--text-0);
}
.fill-textarea:focus { box-shadow: none; }

/* Step Empty State */
.step-empty {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  flex: 1; min-height: 300px; gap: 10px; padding: 28px 12px;
  animation: fadeIn 0.3s var(--ease-out);
}
.empty-visual {
  width: 72px; height: 72px; border-radius: 22px;
  background: var(--bg-1); color: var(--accent);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-sm);
  display: flex; align-items: center; justify-content: center;
  margin-bottom: 8px;
}
.empty-title { font-size: 22px; font-weight: 700; font-family: var(--font-display); color: var(--text-0); }
.empty-desc { font-size: 13px; color: var(--text-2); max-width: 420px; text-align: center; line-height: 1.8; }
.step-empty-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; justify-content: center; }

/* Step Loading */
.step-loading {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  flex: 1; gap: 12px;
}
.loading-text { font-size: 13px; color: var(--text-2); }

.storyboard-ref-list {
  min-height: 0;
  overflow-y: auto;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
/* 嵌入中栏时：不自带内边距；高度封顶内部滚动，避免把下方提示词顶出首屏 */
.storyboard-ref-list.is-embedded { overflow: visible; padding: 0; }
.video-scene-options .storyboard-ref-list.is-embedded { max-height: 300px; overflow-y: auto; }
/* 视频列表选择模式快捷操作：复用分段芯片样式，去掉顶部虚线分隔 */
.storyboard-ref-group {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
}
.storyboard-ref-group + .storyboard-ref-group {
  margin-top: 4px;
}
.storyboard-ref-group-label {
  grid-column: 1 / -1;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-3);
  letter-spacing: 0.02em;
  padding: 0 2px;
}
.storyboard-ref-goto {
  flex-shrink: 0;
  align-self: center;
  border: none;
  background: transparent;
  padding: 0 2px;
  border-radius: var(--radius-sm, 6px);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--accent);
  cursor: pointer;
}
.storyboard-ref-goto:hover {
  background: var(--accent-bg);
}
.storyboard-ref-item {
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  padding: 5px 7px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: var(--surface-raised);
  cursor: pointer;
  transition: border-color 0.15s var(--ease-out), opacity 0.15s var(--ease-out);
}
.storyboard-ref-item:hover { border-color: var(--accent); }
.storyboard-ref-item:not(.bound) {
  background: transparent;
  border-color: var(--border);
  opacity: 0.72;
}
.storyboard-ref-item:not(.bound):hover { opacity: 1; border-color: var(--accent); }
.storyboard-ref-item:not(.bound) .storyboard-ref-main .storyboard-ref-name { color: var(--text-2); }
.storyboard-ref-item.bound {
  border-color: var(--accent);
  background: var(--accent-bg);
}
.storyboard-ref-item.bound:hover { border-color: var(--accent); }
.storyboard-ref-thumb {
  width: 30px;
  aspect-ratio: 1;
  border-radius: var(--radius-sm);
  border: 1px solid var(--surface-outline);
  overflow: hidden;
  background: var(--bg-2);
  color: var(--text-3);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 800;
}
.storyboard-ref-thumb:disabled { cursor: default; }
.storyboard-ref-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.storyboard-ref-main { min-width: 0; display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 6px; }
.storyboard-ref-name {
  flex: none;
  max-width: 42%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-0);
}
.storyboard-ref-state {
  flex-shrink: 0;
  margin-left: auto;
  font-size: 10px;
  color: var(--text-3);
}
.storyboard-ref-state.is-ready { color: var(--success); }
.storyboard-ref-meta {
  flex: 1;
  min-width: 0;
  font-size: 10.5px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.storyboard-ref-empty {
  padding: 14px 10px;
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.5;
  border: 1px dashed var(--surface-outline);
  border-radius: var(--radius);
}
.detail-panel { flex: 1; display: flex; flex-direction: column; overflow-y: auto; min-width: 0; }
.detail-head { display: flex; align-items: center; gap: 8px; padding: 9px 14px; border-bottom: 1px solid var(--border); flex-shrink: 0; }
.detail-head-copy { display: flex; flex-direction: column; gap: 2px; }
.detail-head-title { font-size: 14px; font-weight: 700; color: var(--text-0); }
.detail-body { padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; }
.detail-hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: 12px;
  border-radius: var(--radius-lg);
  background: var(--surface-raised);
  border: 1px solid var(--border);
}
.detail-hero-copy { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.detail-hero-label {
  font-size: 10px; font-weight: 700; letter-spacing: 0.12em;
  text-transform: uppercase; color: var(--text-3);
}
.detail-hero-text { font-size: 13px; color: var(--text-1); line-height: 1.7; }
.detail-status-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.detail-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--radius-lg);
  background: var(--surface-raised);
  border: 1px solid var(--border);
}
.detail-section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.detail-section-title { font-size: 12px; font-weight: 700; color: var(--text-0); }
.detail-section-copy { font-size: 11px; color: var(--text-3); }

/* Field */
.field { display: flex; flex-direction: column; gap: 5px; }
.field-label { font-size: 12px; font-weight: 500; color: var(--text-1); }
.field-row { display: flex; flex-wrap: wrap; gap: 12px; }
.field-grid { display: grid; gap: 12px; }
.field-grid-2, .field-grid-4 { grid-template-columns: minmax(0, 1fr); }
.locked-config {
  display: inline-flex;
  align-items: center;
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  background: var(--surface-muted);
  border: 1px solid var(--surface-outline);
  color: var(--text-1);
  font-size: 11px;
  font-weight: 600;
}
.locked-config-banner {
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--text-2);
}

/* Production tabs */
.prod-tabs { display: flex; gap: 4px; background: var(--bg-2); border-radius: var(--radius); padding: 2px; }
.prod-tab {
  display: flex; align-items: center; gap: 4px; min-height: 26px; padding: 0 10px; font-size: 11px;
  border: 1px solid transparent; background: transparent; color: var(--text-2); cursor: pointer;
  border-radius: calc(var(--radius) - 2px); transition: all 0.18s var(--ease-out); font-weight: 650;
  line-height: 1;
}
.prod-tab:hover { color: var(--text-0); background: var(--button-bg); border-color: var(--button-border); }
.prod-tab.active { background: var(--accent-bg); color: var(--accent-text); font-weight: 650; border-color: var(--accent-glow); box-shadow: none; }
.prod-tab:focus-visible {
  outline: none;
  border-color: var(--action-primary);
  box-shadow: 0 0 0 3px var(--button-focus), var(--button-shadow);
}
.prod-tab-badge { font-size: 10px; font-family: var(--font-mono); padding: 0 4px; background: var(--bg-3); border-radius: 99px; }
.prod-tab.active .prod-tab-badge { background: var(--accent-bg); color: var(--accent-text); }

/* Production content */
.prod-content { flex: 1; overflow-y: auto; padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 10px; }
.prod-section-bar { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }

/* 资产栏动作：提取（虚线中性）与批量生成（强调色）视觉分组 */
.asset-bar-actions { align-items: center; flex-wrap: wrap; }
.asset-mcp-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 10px 16px; background: var(--surface-container); font-size: 12px; }
.asset-mcp-bar .dim { flex: 1 1 240px; }
.asset-bar-divider { width: 1px; height: 16px; margin: 0 4px; background: var(--surface-outline-strong); }
.asset-btn-extract {
  background: transparent;
  color: var(--text-2);
  box-shadow: none;
  border: 1px dashed var(--surface-outline-strong);
}
.asset-btn-extract:hover { background: var(--surface-muted); color: var(--text-1); }
.asset-btn-batch {
  background: var(--accent-bg);
  color: var(--accent-text);
  box-shadow: none;
}
.asset-btn-batch:hover { background: var(--accent); color: var(--on-accent); }

/* 资产分区标题：新增入口 + 卡片删除按钮 */
.asset-section-title { display: flex; align-items: center; gap: 8px; }
.asset-add-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px dashed var(--surface-outline-strong);
  background: transparent;
  color: var(--text-3);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s;
}
.asset-add-btn:hover { color: var(--accent-text); border-color: var(--accent-text); }
.character-asset-card, .asset-click-card { position: relative; }
.asset-del-btn {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 3;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: rgba(0, 0, 0, 0.5);
  color: #fff;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.15s, background 0.15s;
}
.asset-del-btn:hover { background: var(--action-danger); }
.character-asset-card:hover .asset-del-btn,
.asset-click-card:hover .asset-del-btn { opacity: 1; }

/* 分镜勾选：选择后批量生成视频提示词 */
.shot-check {
  flex: none;
  width: 14px;
  height: 14px;
  border-radius: 4px;
  border: 1.5px solid var(--surface-outline-strong);
  background: transparent;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--on-accent);
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}
.shot-check:hover { border-color: var(--accent); }
.shot-check.on { background: var(--accent); border-color: var(--accent); }
.shot-quick-btn {
  border: none;
  background: transparent;
  color: var(--accent-text);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  padding: 0;
  white-space: nowrap;
}
.shot-quick-btn:hover { text-decoration: underline; }
/* 多选模式：头部快捷操作独立一行，分段芯片样式 */
.shot-quick-actions {
  display: flex;
  gap: 6px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed var(--surface-outline);
}
.shot-quick-actions .shot-quick-btn {
  flex: 1;
  padding: 5px 0;
  border-radius: 6px;
  background: var(--bg-2);
  color: var(--text-2);
  text-align: center;
  transition: background 0.15s, color 0.15s;
}
.shot-quick-actions .shot-quick-btn:hover {
  background: var(--accent-bg);
  color: var(--accent-text);
  text-decoration: none;
}

/* 新增资产弹窗 */
.asset-create-dialog { width: 440px; max-width: calc(100vw - 48px); }
.asset-create-body { display: flex; flex-direction: column; gap: 10px; }

/* Asset grid */
.asset-section-title {
  margin-top: 2px;
  font-size: 12px;
  font-weight: 800;
  color: var(--text-1);
  letter-spacing: 0.04em;
}
.prop-name-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.prop-name-row .asset-name {
  min-width: 0;
}
.asset-props-empty {
  padding: 14px;
  border: 1px dashed var(--surface-outline);
  border-radius: var(--radius);
  color: var(--text-3);
  font-size: 12px;
  text-align: center;
}
.asset-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 190px), 1fr)); gap: 12px; align-items: stretch; }
.character-asset-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr));
  justify-content: start;
  gap: 10px;
}
.asset-card {
  display: flex; flex-direction: column; overflow: hidden;
  transition: transform 0.18s var(--ease-out), box-shadow 0.18s var(--ease-out), border-color 0.18s var(--ease-out);
}
.asset-card:hover { transform: translateY(-2px); box-shadow: var(--shadow-lift); }
.asset-click-card,
.character-asset-card {
  cursor: pointer;
}
.asset-click-card:focus-visible,
.character-asset-card:focus-visible {
  outline: none;
  border-color: var(--accent-glow);
  box-shadow: 0 0 0 3px var(--button-focus), var(--shadow-panel);
}
.character-asset-card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-height: 0;
  transition: transform 0.18s var(--ease-out), box-shadow 0.18s var(--ease-out), border-color 0.18s var(--ease-out);
}
.character-asset-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-lift);
  border-color: var(--border-strong);
}
.character-portrait {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  align-self: start;
  margin: 0;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--bg-2);
  overflow: hidden;
}
.character-portrait img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.character-portrait-empty {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
}
.character-asset-main {
  min-width: 0;
  width: 100%;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.character-asset-overview {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.character-asset-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}
.character-title-block {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.character-name-row {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  flex-wrap: wrap;
}
.character-name {
  font-size: 13px;
  line-height: 1.25;
  color: var(--text-0);
}
.character-asset-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.studio-model-picks {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  min-width: 0;
  gap: 6px 10px;
}
.asset-final-prompt {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-top: 7px;
  border-top: 1px solid var(--border);
  font-size: 10.5px;
  line-height: 1.5;
}
.afp-label {
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.05em;
  color: var(--text-3);
}
.afp-text {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  word-break: break-word;
  color: var(--text-2);
}
.afp-text.dim { color: var(--text-3); }
.asset-final {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  word-break: break-word;
  color: var(--text-2);
}
.asset-final .afp-label { margin-right: 4px; }
.character-visual-summary {
  max-width: 100%;
  display: flex;
  gap: 8px;
  overflow: hidden;
  color: var(--text-3);
  font-size: 10.5px;
  line-height: 1.45;
  white-space: nowrap;
}
.character-visual-summary span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.asset-cover { position: relative; aspect-ratio: 1; background: var(--bg-2); overflow: hidden; }
.asset-cover.wide { aspect-ratio: 16/9; }
.asset-cover img { width: 100%; height: 100%; object-fit: cover; }
.previewable-image { cursor: zoom-in; transition: transform 0.18s var(--ease-out), filter 0.18s var(--ease-out); }
.previewable-image:hover { transform: scale(1.015); filter: saturate(1.04); }
.asset-cover-badge {
  position: absolute;
  top: 7px;
  left: 7px;
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(255,255,255,0.85);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  box-shadow: 0 1px 4px rgba(0,0,0,0.08);
  color: var(--text-2);
  font-size: 9.5px;
  font-weight: 700;
}
.asset-cover-badge.is-ready {
  background: var(--success-bg);
  color: var(--tag-success-text);
}
.asset-cover-badge.is-pending {
  background: var(--accent-bg);
  color: var(--accent-text);
}
.asset-cover-empty { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: var(--text-3); }
.asset-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 9px 11px 8px;
  min-width: 0;
}
.asset-name {
  font-size: 13px;
  font-weight: 650;
  color: var(--text-0);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.asset-meta { font-size: 11px; line-height: 1.5; }
.asset-desc {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  word-break: break-word;
}
.asset-light {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.asset-foot { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; padding: 7px 11px; border-top: 1px solid var(--border); }

/* Frame grid */
.frame-grid { display: flex; flex-direction: column; gap: 8px; }
.frame-row {
  display: flex; flex-direction: column; align-items: stretch; gap: 14px;
  padding: 12px 14px; cursor: pointer;
  border-radius: var(--radius-lg);
  transition: all 0.15s;
  border: 1.5px solid transparent;
}
.frame-row:hover { background: var(--bg-0); border-color: var(--border); }
.frame-row.active {
  background: var(--bg-0);
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-glow);
}
.frame-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.frame-top { display: flex; align-items: center; gap: 8px; }
.frame-num {
  font-size: 13px; font-family: var(--font-mono); font-weight: 800;
  color: var(--accent);
}
.frame-badge {
  font-size: 11px; font-weight: 600; padding: 2px 8px;
  border-radius: 20px;
  background: var(--accent-bg); color: var(--accent);
  border: 1px solid var(--accent-glow);
  white-space: nowrap;
}
.frame-desc {
  font-size: 12px; line-height: 1.5; color: var(--text-1);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
  overflow: hidden;
}
.frame-meta { display: flex; align-items: center; gap: 6px; }
.frame-thumbs { display: flex; gap: 8px; flex-shrink: 0; }
.frame-thumb-wrap { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; align-items: center; }
.frame-thumb-label { font-size: 10px; font-weight: 600; color: var(--text-3); }
.frame-thumb {
  position: relative; width: 100%; aspect-ratio: 16/9;
  border-radius: 6px; overflow: hidden;
  background: var(--bg-2); cursor: pointer;
  transition: all 0.15s; border: 1.5px solid var(--border);
}
.frame-thumb:hover { border-color: var(--accent); box-shadow: 0 2px 8px rgba(0,0,0,0.2); }
.frame-thumb img { width: 100%; height: 100%; object-fit: cover; }
.frame-thumb-empty { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: var(--text-3); }
.frame-re {
  position: absolute; top: 3px; right: 3px; width: 18px; height: 18px;
  border-radius: 50%; background: rgba(0,0,0,0.5); color: #fff;
  display: none; align-items: center; justify-content: center;
}
.frame-thumb:hover .frame-re { display: flex; }
.frame-scroll { flex: 1; overflow-y: auto; padding: 10px 12px; }
.dot { width: 7px; height: 7px; border-radius: 50%; background: var(--bg-3); flex-shrink: 0; }
.dot.ok { background: var(--success); }
.dot.pending {
  background: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-glow);
}

/* Video tasks */
.video-production-bar,
.video-episode-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.video-audio-link { margin-inline-start: auto; }
.keyframe-stage-help { margin: 0; }
.keyframe-row-image { width: 100%; height: 100%; object-fit: cover; }
.keyframe-approval { padding: 12px; border: 1px solid var(--surface-outline); border-radius: var(--radius); }
.keyframe-approval p { margin-block: 4px 10px; }
.keyframe-approval div { display: flex; flex-wrap: wrap; gap: 8px; }
.video-episode-tools,
.video-disclosure {
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--surface-raised);
}
.video-episode-tools > summary,
.video-disclosure > summary {
  padding: 10px 12px;
  cursor: pointer;
  font-weight: 650;
}
.video-episode-tools-body,
.video-scene-options {
  display: grid;
  gap: 12px;
  padding: 0 12px 12px;
  min-width: 0;
}
.video-task-workbench {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius-lg);
  background: var(--surface-raised);
}
.video-task-workbench .video-task-list {
  max-height: 220px;
}
.video-task-head .input { width: auto; max-width: 100%; font-size: 12px; }
.video-empty-filter { margin: 12px; color: var(--text-2); }
.video-task-side {
  min-width: 0;
  display: grid;
  align-content: start;
  gap: 12px;
  padding: 14px;
  border-top: 1px solid var(--border);
}
.video-task-side > .video-task-error { margin: 0; font-size: 13px; }
.video-task-side .video-task-player { border-radius: var(--radius); }
.video-task-side .video-player-head { flex-wrap: wrap; }
.video-task-side .video-player-head-info { margin-inline-end: auto; }
.video-task-side .video-player-stage { max-height: min(46vh, 430px); }
.studio.is-portrait .video-task-side .video-player-stage {
  aspect-ratio: var(--drama-aspect, 9 / 16);
  width: auto;
  height: min(440px, 50vh);
  max-height: 440px;
  max-width: 100%;
  margin-inline: auto;
  border-radius: 12px;
}
.video-task-side .video-player-stage.is-empty,
.studio.is-portrait .video-task-side .video-player-stage.is-empty { width: 100%; height: auto; aspect-ratio: auto; min-height: 112px; background: var(--surface-soft); }
.video-task-side .video-player-history { padding: 0 0 10px; }
.video-disclosure .video-player-history-head { display: list-item; }
.video-disclosure .video-player-history-count { margin-inline-start: 6px; }
.video-remote-source {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 12px;
  font-size: 12px;
  color: var(--text-2);
}
.video-remote-source a { max-width: 100%; overflow-wrap: anywhere; color: var(--accent); }

.video-player-history {
  min-height: 0;
  padding: 12px 16px 14px;
  border-bottom: 1px solid var(--border);
  background: var(--surface-raised);
}
.video-player-history-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 7px;
  font-size: 11px;
  font-weight: 700;
  color: var(--text-2);
}
.video-player-history-count {
  padding: 0 6px;
  border-radius: 999px;
  background: var(--overlay-track);
  color: var(--text-3);
  font-size: 10px;
  font-weight: 750;
}
.video-player-history-list {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding-bottom: 2px;
}
.video-history-item {
  position: relative;
  flex: 0 0 auto;
  width: 96px;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border: 1.5px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--media-surface);
  cursor: pointer;
  transition: border-color 0.16s var(--ease-out), box-shadow 0.16s var(--ease-out);
}
.studio.is-portrait .video-history-item {
  width: 54px;
  aspect-ratio: var(--drama-aspect, 9 / 16);
}
.video-history-item:hover { border-color: var(--border-strong); }
.video-history-item video {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.video-history-item.current {
  border-color: var(--accent);
}
.video-history-item.viewing {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-glow);
}
.video-history-time {
  position: absolute;
  left: 4px;
  bottom: 4px;
  padding: 1px 4px;
  border-radius: 3px;
  background: rgba(0,0,0,0.6);
  color: #fff;
  font-family: var(--font-mono);
  font-size: 9px;
}
.video-history-badge {
  position: absolute;
  right: 4px;
  top: 4px;
  padding: 1px 5px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 9px;
  font-weight: 700;
}
.video-history-del {
  position: absolute;
  right: 3px;
  top: 3px;
  width: 16px;
  height: 16px;
  display: none;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 50%;
  background: rgba(0,0,0,0.62);
  color: #fff;
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
}
.video-history-item:hover .video-history-del { display: flex; }
.video-task-player {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-bottom: 1px solid var(--border);
  background: var(--surface-raised);
}
.video-player-head {
  min-height: 44px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 12px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--surface-outline);
}
.video-player-head-info {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}
.video-player-title { color: var(--text-0); font-size: 13px; font-weight: 700; white-space: nowrap; }
.video-player-stage {
  flex: none;
  aspect-ratio: 16 / 9;
  max-height: 280px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--media-surface);
}
.video-player-video {
  width: 100%;
  height: 100%;
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  display: block;
}
/* 空态：保留 16:9 播放框，内容居中（图标 + 文案 + 生成按钮） */
.video-player-empty {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 6px;
  padding: 14px 16px;
  color: var(--text-3);
}
.video-generation-progress {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 12px;
  font-size: 12px;
}
.video-generation-progress progress {
  flex: 1;
  min-width: 80px;
  accent-color: var(--accent);
}
.video-player-empty-copy { display: flex; flex-direction: column; align-items: center; }
.video-player-empty-title { color: var(--text-1); font-size: 12.5px; font-weight: 700; }
.video-player-empty-desc { margin-top: 2px; font-size: 11px; line-height: 1.5; }
.video-task-list {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  border: 0;
  border-radius: 0;
  background: var(--surface-raised);
}
.video-task-head {
  min-height: 48px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--surface-outline);
}
.video-task-title {
  font-size: 13px;
  line-height: 1.2;
  font-weight: 850;
  color: var(--text-0);
}
.video-task-meta {
  margin-top: 3px;
  font-size: 11px;
  line-height: 1.35;
  color: var(--text-3);
}
.video-task-metrics {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.video-task-metric,
.video-task-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 22px;
  padding: 0 8px;
  border: 1px solid var(--surface-outline);
  border-radius: 999px;
  background: var(--overlay-track);
  color: var(--text-2);
  font-size: 11px;
  font-weight: 750;
  white-space: nowrap;
}
.video-task-metric.is-done,
.video-task-status.is-done {
  color: var(--success);
  border-color: var(--success-bg);
  background: var(--success-bg);
}
.video-task-metric.is-pending,
.video-task-status.is-pending,
.video-task-status.is-ready {
  color: var(--accent-text);
  border-color: var(--accent-glow);
  background: var(--accent-bg);
}
.video-task-metric.is-failed,
.video-task-status.is-failed,
.video-task-status.is-blocked {
  color: var(--warning);
  border-color: var(--warning-bg);
  background: var(--warning-bg);
}
.video-task-table {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}
/* 统计徽章兼作筛选器 */
button.video-task-metric { cursor: pointer; font-family: inherit; transition: box-shadow 0.15s; }
button.video-task-metric:hover { box-shadow: 0 0 0 2px var(--sel-glow); }
button.video-task-metric.on { box-shadow: 0 0 0 2px var(--accent); }
/* 批量视频：选择模式 */
.btn.is-on { border-color: var(--accent); color: var(--accent-text); background: var(--accent-bg); }
.video-retry-failed { color: var(--warning); border-color: var(--warning-bg); }
/* 生成前生效配置小结 */
.video-inspector-effective {
  margin: 0;
  color: var(--text-1);
  font-size: 12px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.video-inspector-timing {
  margin: 0;
  color: var(--text-2);
  font-size: 12px;
  line-height: 1.4;
}
/* 审核失败引导 */
.video-task-error-hint {
  margin-top: 3px;
  color: var(--accent-text);
  font-weight: 600;
}
/* 批量生成确认弹窗 */
.batch-video-dialog { width: 420px; max-width: calc(100vw - 48px); }
.batch-video-body { display: flex; flex-direction: column; gap: 10px; }
.batch-video-shots { max-height: min(30vh, 240px); overflow-y: auto; }
.batch-video-shot { display: flex; align-items: center; gap: 8px; padding: 6px 4px; cursor: pointer; }
.batch-video-shot .dim { margin-inline-start: auto; max-width: 48%; text-align: end; }
.batch-video-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
  color: var(--text-2);
  padding: 8px 12px;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--bg-input);
}
.batch-video-row strong { color: var(--text-0); font-weight: 600; }
.batch-video-note { margin: 4px 0 0; font-size: 11px; color: var(--text-3); line-height: 1.6; }
.video-task-row {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr);
  align-items: center;
  width: 100%;
  font: inherit;
  text-align: start;
  background: transparent;
  border: 0;
  gap: 8px;
  padding: 6px 8px;
  border-top: 1px solid var(--surface-outline);
  transition: background 0.16s var(--ease-out), border-color 0.16s var(--ease-out);
  cursor: pointer;
}
.video-task-row:first-child {
  border-top: 0;
}
.video-task-row:hover,
.video-task-row.is-pending {
  background: var(--bg-hover);
}
.video-task-row.is-failed {
  background: var(--error-bg);
}
.video-task-row.active {
  background: var(--sel-bg);
  box-shadow: inset 0 0 0 1.5px var(--sel), 0 0 0 3px var(--sel-glow);
}
.video-task-row:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.video-task-preview {
  position: relative;
  width: 56px;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius-sm);
  background: var(--bg-2);
}
.studio.is-portrait .video-task-preview {
  width: 38px;
  aspect-ratio: var(--drama-aspect, 9 / 16);
}
.video-task-preview video,
.video-task-preview img {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}
.video-task-empty {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
}
.video-task-index {
  position: absolute;
  left: 3px;
  top: 3px;
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(0,0,0,0.56);
  color: #fff;
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 800;
}
.video-task-main {
  min-width: 0;
}
.video-task-line {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}
.video-task-name {
  min-width: 0;
  font-size: 12px;
  line-height: 1.35;
  color: var(--text-0);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.video-task-meta-line {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 2px;
  font-size: 10.5px;
  color: var(--text-3);
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
}
.video-task-loc {
  color: var(--text-2);
}
.video-task-sep { color: var(--text-3); opacity: 0.5; }
.video-task-error {
  margin-top: 5px;
  font-size: 11px;
  line-height: 1.45;
  color: var(--error);
}
.video-task-error-hint {
  margin-top: 3px;
  color: var(--accent-text, var(--accent));
  font-weight: 600;
}
.video-task-status {
  justify-self: end;
  align-self: center;
}
/* 行内紧凑状态（窄列表用）：小圆点 + 文字 */
.video-task-state {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-3);
  white-space: nowrap;
}
.video-task-state.is-done { color: var(--success); }
.video-task-state.is-pending { color: var(--accent-text); }
.video-task-state.is-failed { color: var(--warning); }
.video-inspector-head {
  min-height: 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--surface-outline);
}
.video-inspector-title { color: var(--text-0); font-size: 14px; font-weight: 700; }
.video-inspector-sub { margin-top: 2px; color: var(--text-3); font-size: 11px; }
.video-inspector-section { display: flex; flex-direction: column; gap: 7px; }
.video-inspector-label { color: var(--text-0); font-size: 12px; font-weight: 700; }
.video-inspector-label-hero {
  color: var(--accent);
  font-size: 13px;
  display: flex;
  align-items: center;
  gap: 6px;
}
.video-inspector-label-hero::before {
  content: '';
  width: 3px;
  height: 13px;
  border-radius: 2px;
  background: var(--accent);
}
.video-inspector-prompt-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
/* MentionTextarea 内部元素需 :deep 穿透（scoped 样式默认到不了子组件内部） */
:deep(.video-inspector-prompt) {
  min-height: 176px;
  font-size: 13px;
  line-height: 1.6;
}
.video-inspector-params { display: grid; gap: 8px; }
.video-inspector-params div { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; }
.video-inspector-params dt { color: var(--text-3); }
.video-inspector-params dd { margin: 0; color: var(--text-1); text-align: right; }
.video-inspector-action { width: 100%; min-height: 38px; padding: 0 12px; font-size: 12.5px; }
/* 绑定参考图：当前分镜已绑定素材的图片平铺（生成时作为参考图提交） */

/* Prod grid */
.prod-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 190px), 1fr)); gap: 12px; }
.studio.is-portrait .prod-grid { grid-template-columns: repeat(auto-fill, minmax(min(100%, 158px), 1fr)); }
.prod-card {
  display: flex; flex-direction: column; overflow: hidden;
  transition: transform 0.18s var(--ease-out), box-shadow 0.18s var(--ease-out), border-color 0.18s var(--ease-out);
  border-radius: 20px;
  background: var(--surface-raised);
  border: 1px solid var(--surface-outline);
}
.prod-card:hover { transform: translateY(-2px); box-shadow: var(--shadow-lift); }
.prod-cover { position: relative; aspect-ratio: var(--drama-aspect, 16/9); background: var(--bg-2); overflow: hidden; }
.prod-cover img { width: 100%; height: 100%; object-fit: cover; }
.prod-video { width: 100%; height: 100%; object-fit: cover; background: #000; display: block; }
.prod-cover-empty { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: var(--text-3); }
.prod-idx {
  position: absolute; top: 5px; left: 5px; font-size: 10px; font-weight: 700;
  font-family: var(--font-mono); background: rgba(0,0,0,0.5); color: #fff; padding: 1px 5px; border-radius: 3px;
}
.prod-overlay-badge {
  position: absolute; bottom: 5px; right: 5px; font-size: 10px; font-weight: 600;
  background: var(--success); color: var(--on-accent); padding: 1px 5px; border-radius: 3px;
}
.prod-info { padding: 10px 12px 8px; }
.prod-desc { font-size: 12px; line-height: 1.4; }
.prod-meta-line { margin-top: 5px; font-size: 10px; color: var(--text-3); }
.prod-dots { display: flex; align-items: center; gap: 4px; margin-top: 5px; color: var(--text-3); }
.prod-error {
  margin-top: 6px;
  font-size: 11px;
  line-height: 1.45;
  color: var(--error);
}
.prod-actions { display: flex; gap: 6px; padding: 8px 10px 10px; border-top: 1px solid var(--surface-outline); }
.prod-actions .btn { flex: 1; justify-content: center; }

/* Asset detail dialog */
.asset-detail-overlay {
  z-index: 118;
}
.asset-detail-dialog {
  width: 1040px;
}
.asset-detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--surface-outline);
}
.asset-detail-title-block {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.asset-detail-kicker {
  color: var(--text-3);
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.asset-detail-title {
  margin: 0;
  color: var(--text-0);
  font-size: 18px;
  line-height: 1.2;
  font-family: var(--font-display);
}
.asset-detail-head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.asset-detail-body {
  min-height: 0;
  overflow: auto;
  padding: 16px;
}
.asset-detail-shell {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  align-items: start;
}
.asset-detail-preview-panel,
.asset-detail-editor-panel {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.asset-detail-section-title {
  min-height: 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: var(--text-1);
  font-size: 12px;
  font-weight: 820;
  letter-spacing: 0.02em;
}
.asset-detail-section-title .dim {
  font-size: 11px;
  font-weight: 560;
  letter-spacing: 0;
  text-align: right;
}
.asset-detail-state {
  min-height: 20px;
  display: inline-flex;
  align-items: center;
  padding: 0 7px;
  border-radius: 999px;
  background: var(--overlay-track);
  color: var(--text-3);
  font-size: 10px;
  font-weight: 760;
  white-space: nowrap;
}
.asset-detail-state.is-ready {
  color: var(--success);
  background: var(--success-bg);
}
.asset-detail-media-frame {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  display: block;
  padding: 0;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--bg-2);
  color: var(--text-3);
  overflow: hidden;
  cursor: zoom-in;
}
.asset-detail-media-frame:disabled {
  cursor: default;
  opacity: 1;
}
.asset-detail-media-frame:focus-visible {
  outline: none;
  border-color: var(--action-primary);
  box-shadow: 0 0 0 3px var(--button-focus);
}
.asset-detail-media-frame img {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}
.asset-detail-media-empty {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
}
.asset-detail-desc {
  margin: 0;
  color: var(--text-1);
  font-size: 13px;
  line-height: 1.7;
}
.asset-detail-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}
.asset-detail-field {
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--surface-muted);
}
.asset-detail-field span,
.asset-detail-edit-field span,
.asset-detail-text-block span,
.asset-detail-shot-head {
  display: block;
  color: var(--text-3);
  font-size: 10px;
  font-weight: 780;
  letter-spacing: 0.04em;
}
.asset-detail-field strong {
  display: block;
  margin-top: 5px;
  min-width: 0;
  overflow: hidden;
  color: var(--text-0);
  font-size: 12px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.asset-detail-text-block {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}
.asset-detail-edit-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
}
.asset-detail-edit-grid--character,
.asset-detail-edit-grid--scene {
  grid-template-columns: 1fr;
}
.asset-detail-edit-field {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.asset-detail-textarea {
  min-height: 138px;
  resize: vertical;
}
.asset-detail-edit-grid--character .asset-detail-textarea,
.asset-detail-edit-grid--scene .asset-detail-textarea {
  min-height: 164px;
}
.asset-detail-meta-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.asset-detail-meta-item {
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--surface-muted);
}
.asset-detail-meta-item span {
  display: block;
  color: var(--text-3);
  font-size: 10px;
  font-weight: 780;
  letter-spacing: 0.04em;
}
.asset-detail-meta-item strong {
  display: block;
  margin-top: 4px;
  min-width: 0;
  color: var(--text-0);
  font-size: 12px;
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.asset-detail-text-block > div,
.asset-detail-shot-list {
  padding: 10px;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--surface-muted);
}
.asset-detail-text-block p {
  margin: 5px 0 0;
  color: var(--text-2);
  font-size: 12px;
  line-height: 1.55;
}
.asset-detail-shot-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.asset-detail-shot-items {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.asset-detail-shot-row {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  color: var(--text-2);
  font-size: 11px;
}
.asset-detail-shot-row strong {
  min-width: 0;
  overflow: hidden;
  color: var(--text-1);
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.asset-detail-shot-row small,
.asset-detail-empty {
  color: var(--text-3);
  font-size: 11px;
}
.asset-detail-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid var(--surface-outline);
}
.asset-detail-secondary-actions,
.asset-detail-primary-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.asset-detail-prompt-panel {
  min-width: 0;
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--surface-outline);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.asset-detail-prompt-head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.asset-detail-copy-btn {
  gap: 5px;
}
.asset-detail-prompt-textarea {
  min-height: 96px;
  max-height: 260px;
  overflow: auto;
  padding: 12px 14px;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--surface-muted);
  color: var(--text-1);
  font-size: 12px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
  resize: vertical;
  width: 100%;
}
.character-sheet-example summary { cursor: pointer; font-weight: 600; }
.character-sheet-panels {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  margin-top: 10px;
}
.character-sheet-panels span {
  display: grid;
  place-items: center;
  min-height: 44px;
  padding: 6px;
  border: 1px solid var(--border);
  border-radius: 6px;
  text-align: center;
}
.character-sheet-panels span:first-child { grid-row: span 2; }
.asset-detail-prompt-hint {
  margin: 0;
  color: var(--text-3);
  font-size: 11px;
  line-height: 1.5;
}
.asset-detail-readonly-grid {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.asset-detail-readonly {
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--surface-muted);
}
.asset-detail-readonly span {
  display: block;
  color: var(--text-3);
  font-size: 10px;
  font-weight: 780;
  letter-spacing: 0.04em;
}
.asset-detail-readonly p {
  margin: 6px 0 0;
  color: var(--text-1);
  font-size: 12px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
  user-select: text;
}
.asset-detail-readonly p.dim {
  color: var(--text-3);
}

/* Image viewer */
.image-viewer-overlay {
  z-index: 120;
}
.image-viewer-dialog {
  width: 1100px;
  background: var(--header-bg);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
}
.image-viewer-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 18px;
  border-bottom: 1px solid var(--surface-outline);
}
.image-viewer-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-1);
  font-family: var(--font-display);
}
.image-viewer-body {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  overflow: auto;
  min-height: 0;
}
.image-viewer-img {
  display: block;
  max-width: 100%;
  max-height: calc(100dvh - 140px);
  border-radius: 18px;
  box-shadow: var(--shadow-xl);
  background: var(--surface-muted);
}

/* Export */
.export-split { flex: 1; display: flex; flex-direction: column; min-height: 0; }
.export-main { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; align-items: stretch; gap: 18px; padding: 16px 20px 24px; }
.export-section { display: flex; flex-direction: column; min-height: 0; }
.export-section-grow { flex: 1; }
.export-section-head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.export-section-title { font-size: 13px; font-weight: 800; color: var(--text-0); }
.export-merge-strip { display: flex; gap: 12px; overflow-x: auto; padding-bottom: 4px; }
.merge-card {
  flex: 0 0 auto;
  width: 260px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border-radius: var(--radius);
  background: var(--surface-raised);
  border: 1px solid var(--border);
}
.studio.is-portrait .merge-card { width: 172px; }
.merge-card video {
  width: 100%;
  aspect-ratio: var(--drama-aspect, 16 / 9);
  object-fit: cover;
  border-radius: 6px;
  background: var(--media-surface);
  display: block;
}
.merge-card-pending {
  width: 100%;
  aspect-ratio: var(--drama-aspect, 16 / 9);
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: center;
  justify-content: center;
  padding: 0 12px;
  border-radius: 6px;
  background: var(--surface-muted);
  color: var(--text-3);
  font-size: 11px;
  text-align: center;
}
.merge-card-pending.is-failed { color: var(--error); background: var(--error-bg); }
.merge-progress {
  width: 65%;
  height: 4px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--overlay-track);
}
.merge-progress span {
  display: block;
  width: 40%;
  height: 100%;
  border-radius: inherit;
  background: var(--accent-gradient);
  animation: merge-progress-slide 1.5s ease-in-out infinite alternate;
}
.merge-spinner { animation: merge-spinner-rotate 0.9s linear infinite; }
@keyframes merge-progress-slide {
  to { transform: translateX(150%); }
}
@keyframes merge-spinner-rotate {
  to { transform: rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .merge-progress span, .merge-spinner { animation: none; }
  .merge-progress span { margin-inline: auto; }
}
.merge-card-meta { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--text-3); min-width: 0; }
.merge-card-meta .btn { margin-left: auto; }
.merge-card.playable { cursor: pointer; }
.merge-card.playable:hover { border-color: var(--border-strong); box-shadow: var(--shadow-card); }
.merge-card-thumb { position: relative; }
.merge-card-play {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: rgba(0,0,0,0.28);
  color: #fff;
  opacity: 0;
  transition: opacity 0.15s var(--ease-out);
  pointer-events: none;
}
.merge-card.playable:hover .merge-card-play { opacity: 1; }
.merge-viewer-dialog { width: min(1080px, calc(100vw - 56px)); }
.merge-viewer-dialog.is-portrait { width: min(430px, calc(100vw - 40px)); }
.merge-viewer-body {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  min-height: 0;
}
.merge-viewer-video {
  width: 100%;
  max-height: calc(100vh - 220px);
  border-radius: var(--radius);
  background: #000;
  display: block;
}
.merge-viewer-dialog.is-portrait .merge-viewer-video {
  aspect-ratio: 9 / 16;
  width: auto;
  max-width: 100%;
  max-height: calc(100vh - 180px);
  margin: 0 auto;
}
.export-merge-empty {
  padding: 14px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  color: var(--text-3);
  font-size: 12px;
  text-align: center;
}
.export-grid {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  align-content: start;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 12px;
}
.studio.is-portrait .export-grid {
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
}
.exp-card { display: flex; flex-direction: column; align-items: stretch; gap: 6px; padding: 8px; border-radius: var(--radius); background: var(--surface-raised); border: 1px solid var(--border); }
.exp-card:hover { border-color: var(--border-strong); box-shadow: var(--shadow-card); }
.exp-card.playable { cursor: pointer; }
.exp-card.selected { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-glow); }
.exp-check {
  position: absolute;
  right: 6px;
  top: 6px;
  width: 18px;
  height: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  border: 1.5px solid rgba(255,255,255,0.9);
  background: rgba(0,0,0,0.35);
  color: #fff;
}
.exp-check.on { background: var(--accent); border-color: var(--accent); }
.exp-thumb {
  position: relative;
  width: 100%;
  aspect-ratio: var(--drama-aspect, 16 / 9);
  overflow: hidden;
  border: 1px solid var(--surface-outline);
  border-radius: 6px;
  background: var(--media-surface);
}
.exp-thumb video { width: 100%; height: 100%; object-fit: cover; display: block; }
.exp-thumb-empty { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: var(--text-3); }
.exp-thumb-index {
  position: absolute;
  left: 5px;
  top: 5px;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(0,0,0,0.56);
  color: #fff;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 800;
}
.exp-thumb-duration {
  position: absolute;
  right: 5px;
  bottom: 5px;
  padding: 1px 4px;
  border-radius: 3px;
  background: rgba(0,0,0,0.6);
  color: #fff;
  font-family: var(--font-mono);
  font-size: 9px;
}
/* 镜头预览：悬停浮现的居中播放钮，点击打开预览弹窗（不影响卡片勾选） */
.exp-play {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%) scale(0.9);
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: rgba(0,0,0,0.62);
  color: #fff;
  opacity: 0;
  cursor: pointer;
  transition: opacity 0.15s, transform 0.15s, background 0.15s;
}
.exp-card:hover .exp-play, .exp-play:focus-visible { opacity: 1; transform: translate(-50%, -50%) scale(1); }
.exp-play:hover { background: var(--accent); }
/* 导出完成手动标记按钮 */
.export-done-btn.on {
  background: var(--success-bg, var(--accent-bg));
  color: var(--success, var(--accent-text));
  border-color: transparent;
  font-weight: 600;
}
.exp-row-line { display: flex; align-items: center; gap: 8px; min-width: 0; }

/* Shared */
.dim { color: var(--text-3); }

/* ===== 任务列表面板 ===== */
.gen-task-row {
  grid-template-columns: 56px minmax(0, 1fr);
  cursor: default;
}
.gen-task-row > .video-task-status { grid-column: 2; justify-self: start; }
.gen-task-row .video-task-preview img {
  cursor: zoom-in;
}

/* 任务触发按钮(顶栏) */
.task-drawer-trigger {
  position: relative;
}
.task-drawer-badge {
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--action-primary-text);
  font-size: 10px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}

/* 右侧抽屉 */
.task-drawer-overlay {
  position: fixed;
  inset: 0;
  z-index: 118;
  display: flex;
  justify-content: flex-end;
  background: var(--scrim);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  animation: fadeIn 0.18s var(--ease-out);
}
.task-drawer {
  width: min(560px, 100vw);
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--panel-bg);
  border-left: 1px solid var(--panel-border);
  box-shadow: var(--shadow-xl);
  animation: taskDrawerIn 0.22s var(--ease-out);
}
@keyframes taskDrawerIn {
  from { transform: translateX(24px); opacity: 0; }
  to { transform: translateX(0); opacity: 1; }
}
.task-drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--surface-outline);
}
.task-drawer-head-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.task-drawer-metrics {
  padding: 10px 16px;
  border-bottom: 1px solid var(--surface-outline);
}
.task-drawer-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
.task-drawer-empty {
  flex: 1;
  justify-content: center;
}

@media (pointer: coarse), (hover: none) {
  .exp-play { opacity: 1; transform: translate(-50%, -50%) scale(1); }
}

.mobile-topbar-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  flex-shrink: 0;
}
.mobile-topbar-actions .btn.is-active {
  background: var(--accent-bg);
  color: var(--accent-text);
}
.mobile-substep-strip {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  overflow-x: auto;
  flex-shrink: 0;
  border-bottom: 1px solid var(--border);
  background: var(--surface-soft);
  scrollbar-width: none;
}
.mobile-substep-strip::-webkit-scrollbar { display: none; }
.mobile-substep-pill {
  appearance: none;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--surface-raised);
  color: var(--text-2);
  font: 600 12px var(--font-body);
  white-space: nowrap;
  cursor: pointer;
}
.mobile-substep-pill.active {
  border-color: var(--accent);
  background: var(--accent-bg);
  color: var(--accent-text);
}
.mobile-substep-badge {
  font-size: 10px;
  opacity: 0.8;
}
.mobile-studio-nav {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 40;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  padding: 4px 8px calc(6px + env(safe-area-inset-bottom));
  background: var(--header-bg);
  border-top: 1px solid var(--border);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
}
.mobile-studio-tab {
  position: relative;
  appearance: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-height: 48px;
  padding: 4px;
  border: none;
  border-radius: var(--radius);
  background: transparent;
  color: var(--text-2);
  font: 600 10.5px var(--font-body);
  cursor: pointer;
}
.mobile-studio-tab span {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mobile-studio-tab.active {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.mobile-tab-dot {
  position: absolute;
  top: 6px;
  right: calc(50% - 16px);
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--success);
}

@media (max-width: 67.99rem) {
  .studio {
    padding: calc(6px + env(safe-area-inset-top)) 8px calc(74px + env(safe-area-inset-bottom));
  }
  .studio-topbar-side {
    display: none;
    padding: 8px 0 4px;
    border-top: 1px solid var(--border);
  }
  .studio-topbar-side.is-open {
    display: flex;
  }
  .sidebar {
    display: none;
  }
}

@media (max-width: 47.99rem) {
  .video-task-workbench .video-task-list {
    max-height: none;
  }
  .video-task-table {
    display: flex;
    flex-direction: row;
    overflow-x: auto;
    gap: 8px;
    padding: 8px;
    scrollbar-width: thin;
  }
  .video-task-row {
    flex: 0 0 auto;
    width: 138px;
    grid-template-columns: 38px minmax(0, 1fr);
    gap: 8px;
    padding: 8px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .step-toolbar,
  .export-section-head,
  .video-player-head {
    flex-wrap: wrap;
    gap: 8px;
  }
}

@media (min-width: 36rem) {
  .field-grid-2, .field-grid-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .frame-row { flex-direction: row; align-items: center; }
  .frame-thumb { width: 130px; }
  .gen-task-row { grid-template-columns: 84px minmax(0, 1fr) auto; }
  .gen-task-row > .video-task-status { grid-column: auto; }
}

@media (min-width: 48rem) {
  .detail-hero { grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.9fr); }
  .video-task-workbench { grid-template-columns: minmax(200px, 26%) minmax(0, 1fr); }
  .video-task-workbench .video-task-list { position: sticky; top: 0; max-height: min(68dvh, 640px); }
  .video-task-side { border-top: 0; border-inline-start: 1px solid var(--border); }
  .video-task-metrics { margin-left: auto; justify-content: flex-end; }
}

@media (min-width: 54rem) {
  .asset-detail-shell { grid-template-columns: minmax(260px, 380px) minmax(0, 1fr); }
  .asset-detail-preview-panel { position: sticky; top: 0; }
  .asset-detail-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .asset-detail-edit-grid--prop, .asset-detail-text-block { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .asset-detail-overlay, .image-viewer-overlay { padding: 28px; }
}

@media (min-width: 68rem) {
  .mobile-topbar-actions,
  .mobile-substep-strip,
  .mobile-studio-nav { display: none; }
  .studio { overflow: hidden; }
  .studio-topbar-main { align-items: center; }
  .studio-topbar .topbar-back { min-height: 26px; }
  .studio-topbar .btn { min-height: 30px; }
  .studio-topbar .btn-icon { min-width: var(--button-height-icon); }
  .studio-meta-pill.is-stage { display: inline-flex; }
  .studio-body { flex: 1; min-height: 0; align-content: stretch; grid-template-columns: auto minmax(0, 1fr); }
  .sidebar { width: 208px; transition: width 0.22s var(--ease-out); }
  .sidebar-bottom { display: flex; }
  .pipeline-toggle { display: none; }
  .pipeline, .pipeline-open .pipeline { display: flex; max-height: none; padding: 12px 10px 8px; }
  .pipe-item { min-height: 0; }
  .sidebar.collapsed { width: 46px; }
  .sidebar.collapsed .pipeline { padding: 12px 5px 8px; gap: 10px; }
  .sidebar.collapsed .pipe-section-label { justify-content: center; padding: 0 0 2px; }
  .sidebar.collapsed .pipe-section-label > span:not(.pipe-section-state) { display: none; }
  .sidebar.collapsed .pipe-item { grid-template-columns: auto; justify-content: center; padding: 6px 0; }
  .sidebar.collapsed .pipe-item .pipe-copy,
  .sidebar.collapsed .pipe-item-sub:not(:last-child)::after,
  .sidebar.collapsed .sidebar-progress { display: none; }
  .sidebar.collapsed .pipe-icon { width: 22px; height: 22px; }
  .sidebar.collapsed .sidebar-bottom { padding: 9px 6px 10px; align-items: center; }
  .sidebar.collapsed .refresh-btn { width: 28px; min-height: 28px; padding: 0; font-size: 0; gap: 0; }
  .main, .content-panel { overflow: hidden; }
  .step-empty { padding: 46px; }
  .fill-textarea { min-height: 0; padding: 26px 28px; font-size: 13.5px; resize: none; }
  .field-grid-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .character-asset-grid { grid-template-columns: repeat(auto-fill, minmax(230px, 260px)); }
  .export-split { flex-direction: row; }
}

@media (min-width: 80rem) {
  .studio-topbar { flex-direction: row; align-items: center; }
  .studio-topbar-side { flex-shrink: 1; justify-content: flex-end; }
  .studio-model-picks { padding-right: 12px; border-right: 1px solid var(--border); }
}
</style>
