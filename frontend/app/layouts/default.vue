<template>
  <div class="shell">
    <!-- Header -->
    <header class="header">
      <div class="header-left">
        <button class="brand" @click="navigateTo('/')">
          <div class="brand-mark">
            <img v-if="showBrandImage" :src="brandLogo" :alt="t('app.title')" class="brand-logo" @error="showBrandImage = false" />
            <span v-else class="brand-fallback">火</span>
          </div>
          <div class="brand-text">
            <span class="brand-name">{{ t('app.title') }}</span>
            <span class="brand-sub">Huobao Shorts</span>
          </div>
        </button>
      </div>

      <nav class="header-nav">
        <NuxtLink to="/" class="nav-link" :class="{ active: route.path === '/' || route.path.startsWith('/drama/') }">
          <LayoutGrid :size="15" :stroke-width="1.8" />
          <span>{{ t('layout.nav.projects') }}</span>
        </NuxtLink>
        <NuxtLink to="/settings" class="nav-link" :class="{ active: route.path === '/settings' }">
          <Settings :size="15" :stroke-width="1.8" />
          <span>{{ t('layout.nav.settings') }}</span>
        </NuxtLink>
        <AppRestartButton class="nav-link" />
      </nav>

      <ModelSelect class="header-workflow" v-model="h3Workflow"
        :label="t('episode.topbar.renderWorkflow') + ' H3'"
        :options="h3WorkflowOptions" hide-default />
      <div class="header-right">
        <button
          type="button"
          class="lan-trigger"
          :title="t('lan.title')"
          @click="showLanModal = true"
        >
          <Smartphone :size="15" :stroke-width="1.8" />
          <span class="lan-trigger-label">{{ t('lan.button') }}</span>
        </button>
        <a
          class="github-link"
          href="https://github.com/mhdr1zky/huobao-drama"
          target="_blank"
          rel="noopener"
          aria-label="GitHub"
          title="GitHub"
        >
          <Github :size="15" :stroke-width="1.8" />
        </a>
        <ThemeToggle />
        <LocaleSwitcher />
      </div>
    </header>

    <!-- AI 服务未配置引导横幅(缺任一类型即提示) -->
    <div v-if="missingConfigLabels.length" class="config-banner">
      <TriangleAlert :size="14" :stroke-width="1.8" />
      <span>{{ t('layout.banner.missing', { types: missingConfigLabels.join(t('common.listJoin')) }) }}</span>
      <NuxtLink to="/settings" class="config-banner-link">{{ t('layout.banner.goSettings') }}</NuxtLink>
    </div>

    <main class="content" :class="{ 'has-mobile-nav': !isEpisodeStudio }">
      <slot />
    </main>

    <!-- Dedicated mobile bottom navigation bar -->
    <nav v-if="!isEpisodeStudio" class="mobile-bottom-nav" :aria-label="t('layout.nav.projects')">
      <NuxtLink to="/" class="mobile-nav-tab" :class="{ active: route.path === '/' || route.path.startsWith('/drama/') }">
        <LayoutGrid :size="19" :stroke-width="1.9" />
        <span>{{ t('layout.nav.projects') }}</span>
      </NuxtLink>
      <button type="button" class="mobile-nav-tab" @click="showLanModal = true">
        <Smartphone :size="19" :stroke-width="1.9" />
        <span>{{ t('lan.button') }}</span>
      </button>
      <NuxtLink to="/settings" class="mobile-nav-tab" :class="{ active: route.path === '/settings' }">
        <Settings :size="19" :stroke-width="1.9" />
        <span>{{ t('layout.nav.settings') }}</span>
      </NuxtLink>
      <AppRestartButton class="mobile-nav-tab mobile-nav-restart" />
    </nav>

    <LanAccessModal :open="showLanModal" @close="showLanModal = false" />
  </div>
</template>

<script setup>
import { LayoutGrid, Settings, TriangleAlert, Github, Smartphone } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { aiConfigAPI, agentModeAPI } from '~/composables/useApi'
import brandLogo from '~/assets/brand-logo.png'

const { t } = useI18n()
const route = useRoute()
const { h3Workflow, h3WorkflowOptions } = useH3Workflow()
const showBrandImage = ref(true)
const showLanModal = ref(false)
const isEpisodeStudio = computed(() => /^\/drama\/[^/]+\/episode\/[^/]+/.test(route.path))

// 渲染时求值，语言切换即时生效（不能模块级常量固化）
const SERVICE_TYPE_LABELS = computed(() => ({
  text: t('common.serviceType.text'),
  image: t('common.serviceType.image'),
  video: t('common.serviceType.video'),
}))
const agentModeEnabled = useState('agent-mode-enabled', () => false)
const missingConfigTypes = ref([])
const missingConfigLabels = computed(() => agentModeEnabled.value ? [] : missingConfigTypes.value
  .map(type => SERVICE_TYPE_LABELS.value[type]))

async function checkAiConfigs() {
  try {
    const [configs, agentMode] = await Promise.all([aiConfigAPI.list(), agentModeAPI.status()])
    agentModeEnabled.value = agentMode.enabled
    missingConfigTypes.value = Object.keys(SERVICE_TYPE_LABELS.value)
      .filter(type => !configs.some(c => c.service_type === type && c.is_active))
  } catch { /* 配置检查失败不阻塞页面 */ }
}

onMounted(checkAiConfigs)
// 设置页保存配置后返回时重新检查(布局跨页面复用,onMounted 只触发一次)
watch(() => route.path, checkAiConfigs)
</script>

<style scoped>
.shell {
  display: flex; flex-direction: column;
  height: 100vh; height: 100dvh; overflow: hidden;
  background: var(--bg-base);
}

/* === Header === */
.header {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center;
  flex-shrink: 0;
  padding: 4px 12px 6px;
  gap: 4px 8px;
  background: var(--header-bg);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  border-bottom: 1px solid var(--border);
  position: relative; z-index: 10;
}

.header-left { display: flex; align-items: center; min-width: 0; }
.header-workflow { grid-column: 1 / -1; justify-content: center; }

.brand {
  display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 44px;
  background: transparent; border: none; cursor: pointer; padding: 4px 8px 4px 4px;
  text-decoration: none; border-radius: var(--radius);
  transition: background 0.18s var(--ease-out);
}
.brand:hover { background: var(--bg-hover); }
.brand:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3.5px var(--button-focus);
}
.brand-mark {
  width: 32px; height: 32px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  border-radius: 9px;
  overflow: hidden;
}
.brand-logo {
  width: 28px;
  height: 28px;
  object-fit: contain;
  display: block;
}
.brand-fallback {
  font-size: 15px;
  font-weight: 700;
  color: var(--text-0);
  line-height: 1;
}
.brand-text { display: flex; flex-direction: column; align-items: flex-start; min-width: 0; line-height: 1.15; }
.brand-name {
  font-size: 15px; font-weight: 700;
  /* ChatFire 签名：品牌字标火焰橙渐变 */
  background: var(--accent-gradient);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  letter-spacing: -0.01em;
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.brand-sub {
  display: none; font-size: 10px; font-weight: 400;
  color: var(--text-3); margin-top: 1px;
  letter-spacing: 0.04em;
}

/* Nav — pill segmented group */
.header-nav {
  grid-column: 1 / -1; grid-row: 2;
  display: flex; gap: 2px;
  padding: 3px;
  border-radius: var(--radius-pill);
  background: var(--overlay-track);
}

/* Header 右侧 — 语言切换器 */
.header-right {
  grid-column: 2; grid-row: 1;
  margin-left: auto;
  display: flex; align-items: center;
}
/* GitHub 入口 — 与 ThemeToggle 同款圆形图标按钮 */
.github-link {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: var(--radius-pill);
  color: var(--text-2);
  transition: all 0.18s var(--ease-out);
  line-height: 1;
}
.github-link:hover { color: var(--text-0); background: var(--bg-hover); }
.github-link:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3.5px var(--button-focus);
}
.nav-link {
  display: flex; align-items: center; gap: 6px;
  flex: 1; justify-content: center; min-height: 44px;
  padding: 4px 8px; border-radius: var(--radius-pill);
  font-size: 13px; font-weight: 600;
  color: var(--text-2); text-decoration: none;
  transition: all 0.18s var(--ease-out);
  border: none;
  line-height: 1;
}
.nav-link svg { flex-shrink: 0; }
.nav-link:hover { color: var(--text-0); }
.nav-link:disabled { color: var(--text-3); cursor: not-allowed; }
.nav-link.active {
  background: var(--seg-active-bg);
  color: var(--text-0);
  box-shadow: 0 1px 4px rgba(0,0,0,0.1);
}
.nav-link:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3.5px var(--button-focus);
}

/* Config banner — AI 服务未配置引导 */
.config-banner {
  display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px;
  padding: 6px 12px; flex-shrink: 0;
  font-size: 12.5px; color: var(--warn-text);
  background: var(--warn-bg);
  border-bottom: 1px solid var(--warn-border);
  position: relative; z-index: 9;
}
.config-banner > span { flex: 1 1 12rem; min-width: 0; }
.config-banner > svg { flex-shrink: 0; }
.config-banner-link {
  margin-left: auto;
  font-size: 12.5px; font-weight: 600;
  color: var(--warn-link); text-decoration: none;
  padding: 5px 10px; border-radius: var(--radius-pill);
  border: 1px solid var(--warn-border);
  transition: all 0.18s var(--ease-out);
  line-height: 1.6;
}
.config-banner-link:hover { background: var(--warn-link-hover-bg); color: var(--warn-text); }

/* Content */
.content { flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; }

.lan-trigger {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: 40px;
  height: 38px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--surface-raised);
  color: var(--text-1);
  font: 600 12px var(--font-body);
  cursor: pointer;
  transition: all 0.18s var(--ease-out);
}
.lan-trigger:hover { background: var(--bg-hover); border-color: var(--border-strong); color: var(--text-0); }
.lan-trigger-label { display: none; }

.mobile-bottom-nav {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 40;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  align-items: stretch;
  padding: 4px 8px calc(6px + env(safe-area-inset-bottom));
  background: var(--header-bg);
  border-top: 1px solid var(--border);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
}
.mobile-nav-tab {
  appearance: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-height: 48px;
  padding: 4px 4px;
  border: none;
  border-radius: var(--radius);
  background: transparent;
  color: var(--text-2);
  text-decoration: none;
  font: 600 10.5px var(--font-body);
  cursor: pointer;
  transition: color 0.16s var(--ease-out), background 0.16s var(--ease-out);
}
.mobile-nav-tab.active {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.mobile-nav-tab:disabled {
  opacity: 0.42;
}

@media (max-width: 63.99rem) {
  .header {
    padding: calc(4px + env(safe-area-inset-top)) 10px 4px;
  }
  .header-nav,
  .header-workflow,
  .github-link {
    display: none;
  }
  .header-right {
    gap: 4px;
  }
  .content.has-mobile-nav {
    padding-bottom: calc(60px + env(safe-area-inset-bottom));
  }
}

@media (min-width: 64rem) {
  .header { display: flex; height: 60px; padding: 0 24px; gap: 24px; }
  .brand { gap: 11px; }
  .brand-sub { display: block; }
  .github-link { width: 32px; height: 32px; }
  .lan-trigger { height: 32px; }
  .lan-trigger-label { display: inline; }
  .mobile-bottom-nav { display: none; }
  .nav-link { min-height: 32px; padding: 0 16px; white-space: nowrap; }
  .config-banner { padding: 8px 24px; }
  .config-banner-link { padding: 2px 10px; }
}
</style>
