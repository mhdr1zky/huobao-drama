<template>
  <Teleport to="body">
    <div v-if="open" class="overlay" @click.self="emit('close')">
      <div class="dialog lan-dialog" role="dialog" aria-modal="true" :aria-label="t('lan.title')">
        <header class="dialog-head">
          <div class="lan-head-copy">
            <h2 class="dialog-title">{{ t('lan.title') }}</h2>
            <p class="lan-sub">{{ t('lan.subtitle') }}</p>
          </div>
          <button type="button" class="btn btn-icon btn-sm" :title="t('common.refresh')" :disabled="loading" @click="loadInfo">
            <RefreshCw :size="14" :class="{ 'animate-spin': loading }" />
          </button>
          <button type="button" class="btn btn-ghost btn-icon btn-sm" :aria-label="t('common.close')" @click="emit('close')">
            <X :size="16" />
          </button>
        </header>

        <div class="dialog-body lan-body">
          <div class="lan-status-row">
            <span :class="['lan-badge', info?.lanGatewayActive ? 'is-ok' : 'is-warn']">
              <Wifi :size="13" />
              {{ info?.lanGatewayActive ? t('lan.activeBadge') : t('lan.devBadge') }}
            </span>
            <span class="lan-wifi-note">{{ t('lan.sameWifiHint') }}</span>
          </div>

          <div class="lan-qr-card">
            <div v-if="qrDataUri" class="lan-qr-frame">
              <img :src="qrDataUri" :alt="selectedUrl" class="lan-qr-img" />
            </div>
            <div v-else class="lan-qr-fallback">
              <Smartphone :size="28" />
              <span>{{ t('lan.noLanIp') }}</span>
            </div>
            <div class="lan-qr-caption">{{ t('lan.scanQr') }}</div>
          </div>

          <div v-if="urlChoices.length" class="lan-url-picks" role="group" :aria-label="t('lan.title')">
            <button
              v-for="item in urlChoices"
              :key="item.url"
              type="button"
              :class="['lan-url-pill', { active: selectedUrl === item.url }]"
              @click="selectedUrl = item.url"
            >
              <span class="lan-pill-label">{{ item.label }}</span>
              <span class="lan-pill-url mono">{{ item.url }}</span>
            </button>
          </div>

          <div class="lan-url-bar">
            <input
              :value="selectedUrl"
              readonly
              class="input mono lan-url-input"
              @focus="$event.target.select()"
            />
            <button type="button" class="btn btn-primary btn-sm" :disabled="!selectedUrl" @click="copyUrl(selectedUrl)">
              <Check v-if="copied" :size="13" />
              <Copy v-else :size="13" />
              {{ copied ? t('lan.copied') : t('lan.copyUrl') }}
            </button>
          </div>

          <ol class="lan-steps">
            <li>{{ t('lan.step1') }}</li>
            <li>{{ t('lan.step2') }}</li>
            <li>{{ t('lan.step3') }}</li>
          </ol>

          <details v-if="info?.firewallCommand" class="lan-firewall">
            <summary>{{ t('lan.firewallTitle') }}</summary>
            <p class="lan-fw-desc">{{ t('lan.firewallDesc') }}</p>
            <div class="lan-fw-cmd">
              <code class="mono">{{ info.firewallCommand }}</code>
              <button type="button" class="btn btn-sm" @click="copyFirewall(info.firewallCommand)">
                <Check v-if="copiedFw" :size="12" />
                <Copy v-else :size="12" />
                {{ copiedFw ? t('lan.copied') : t('common.copy') }}
              </button>
            </div>
          </details>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { Check, Copy, RefreshCw, Smartphone, Wifi, X } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { settingsAPI } from '~/composables/useApi'
import { writeClipboardText } from '~/utils/clipboard'
import { qrToSvgDataUri } from '~/utils/qr-svg.mjs'

const props = defineProps({
  open: { type: Boolean, default: false },
})
const emit = defineEmits(['close'])
const { t } = useI18n()

const loading = ref(false)
const info = ref(null)
const selectedUrl = ref('')
const copied = ref(false)
const copiedFw = ref(false)

const urlChoices = computed(() => {
  const list = []
  const seen = new Set()
  for (const addr of info.value?.addresses || []) {
    if (!addr?.url || seen.has(addr.url)) continue
    seen.add(addr.url)
    list.push({
      url: addr.url,
      label: addr.interfaceName + (addr.isVirtual ? ' (Virtual)' : ''),
    })
  }
  if (info.value?.mdnsUrl && !seen.has(info.value.mdnsUrl)) {
    seen.add(info.value.mdnsUrl)
    list.push({
      url: info.value.mdnsUrl,
      label: 'mDNS',
    })
  }
  if (!list.length && typeof window !== 'undefined' && window.location?.origin) {
    list.push({ url: window.location.origin, label: 'Browser' })
  }
  return list
})

const qrDataUri = computed(() => {
  if (!selectedUrl.value) return ''
  try {
    return qrToSvgDataUri(selectedUrl.value, { margin: 3 })
  } catch {
    return ''
  }
})

async function loadInfo() {
  loading.value = true
  try {
    const res = await settingsAPI.lanAccess()
    info.value = res
    if (!selectedUrl.value || !urlChoices.value.some(c => c.url === selectedUrl.value)) {
      selectedUrl.value = res?.primaryUrl || urlChoices.value[0]?.url || ''
    }
  } catch {
    if (!selectedUrl.value && typeof window !== 'undefined') {
      selectedUrl.value = window.location.origin
    }
  } finally {
    loading.value = false
  }
}

async function copyUrl(value) {
  if (!value) return
  try {
    await writeClipboardText(value)
    copied.value = true
    toast.success(t('lan.copied'))
    setTimeout(() => { copied.value = false }, 2000)
  } catch {
    toast.error(value)
  }
}

async function copyFirewall(cmd) {
  if (!cmd) return
  try {
    await writeClipboardText(cmd)
    copiedFw.value = true
    toast.success(t('lan.copied'))
    setTimeout(() => { copiedFw.value = false }, 2000)
  } catch {}
}

watch(() => props.open, (isOpen) => {
  if (isOpen) void loadInfo()
}, { immediate: true })
</script>

<style scoped>
.lan-dialog {
  width: min(460px, 100%);
}
.lan-head-copy {
  flex: 1;
  min-width: 0;
}
.lan-sub {
  margin-top: 2px;
  font-size: 12px;
  color: var(--text-3);
}
.lan-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.lan-status-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.lan-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
}
.lan-badge.is-ok {
  background: var(--success-bg);
  color: var(--success);
}
.lan-badge.is-warn {
  background: var(--warning-bg);
  color: var(--warning);
}
.lan-wifi-note {
  font-size: 11.5px;
  color: var(--text-2);
}
.lan-qr-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface-soft);
}
.lan-qr-frame {
  width: 196px;
  height: 196px;
  padding: 12px;
  border-radius: 14px;
  background: #ffffff;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.08);
  display: flex;
  align-items: center;
  justify-content: center;
}
.lan-qr-img {
  width: 100%;
  height: 100%;
  display: block;
}
.lan-qr-fallback {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 24px 12px;
  color: var(--text-3);
  font-size: 12px;
  text-align: center;
}
.lan-qr-caption {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2);
}
.lan-url-picks {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.lan-url-pill {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface-raised);
  color: var(--text-1);
  cursor: pointer;
  text-align: left;
  transition: border-color 0.15s, background 0.15s;
}
.lan-url-pill.active {
  border-color: var(--accent);
  background: var(--accent-bg);
}
.lan-pill-label {
  font-size: 10px;
  font-weight: 700;
  color: var(--text-3);
}
.lan-url-pill.active .lan-pill-label {
  color: var(--accent-text);
}
.lan-pill-url {
  font-size: 11.5px;
  font-weight: 600;
}
.lan-url-bar {
  display: flex;
  gap: 8px;
  align-items: center;
}
.lan-url-input {
  flex: 1;
  min-width: 0;
  font-size: 12.5px;
}
.lan-steps {
  margin: 0;
  padding-inline-start: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--text-2);
}
.lan-firewall {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 8px 12px;
  background: var(--surface-soft);
}
.lan-firewall summary {
  cursor: pointer;
  font-size: 12px;
  font-weight: 650;
  color: var(--text-1);
}
.lan-fw-desc {
  margin: 8px 0 6px;
  font-size: 11.5px;
  color: var(--text-2);
  line-height: 1.5;
}
.lan-fw-cmd {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-start;
}
.lan-fw-cmd code {
  width: 100%;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--bg-2);
  font-size: 11px;
  word-break: break-all;
}
</style>
