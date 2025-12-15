<script setup lang="ts">
import { onMounted, watch, ref, computed } from 'vue'
import TitleBar from './components/layout/TitleBar.vue'
import Sidebar from './components/layout/Sidebar.vue'
import DriveView from './views/DriveView.vue'
import AuthPanel from './views/AuthPanel.vue'
import { useAuthStore } from './stores/authStore'
import { useWsStore } from './stores/wsStore'
import { useMetaStore } from './stores/metaStore'
import { useSettingsStore } from './stores/settingsStore'
import UserProfileDialog from './components/profile/UserProfileDialog.vue'
import { getBaseURL } from './lib/api'

const authStore = useAuthStore()
const wsStore = useWsStore()
const metaStore = useMetaStore()
const settingsStore = useSettingsStore()
const setupServer = ref('')
const requiresSetup = computed(() => !settingsStore.configured)
const applyingSetup = ref(false)
const checking = ref(false)
const checkOk = ref<boolean | null>(null)
const checkMessage = ref('')
const checkData = ref<any | null>(null)
const canProceed = computed(() => checkOk.value === true)
const emitOpenSettings = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('aurora-open-settings'))
  }
}

const applySetup = async () => {
  if (!setupServer.value.trim() || !canProceed.value) return
  applyingSetup.value = true
  try {
    settingsStore.setServerUrl(setupServer.value.trim())
    await metaStore.fetchMeta()
  } finally {
    applyingSetup.value = false
  }
}

const checkServer = async () => {
  if (!setupServer.value.trim()) return
  checking.value = true
  checkMessage.value = ''
  checkOk.value = null
  checkData.value = null
  try {
    const res = await fetch(`${setupServer.value.replace(/\/$/, '')}/meta`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    const valid = !!data && typeof data === 'object' && !Array.isArray(data)
    checkOk.value = valid
    if (valid) {
      checkData.value = data
    }
    checkMessage.value = valid ? '服务器可用，已返回 meta 信息' : 'meta 数据缺失或不正确'
  } catch (e: any) {
    checkOk.value = false
    checkMessage.value = e?.message || '无法连接服务器'
  } finally {
    checking.value = false
  }
}

onMounted(() => {
  settingsStore.load()
  setupServer.value = settingsStore.serverUrl
  if (!requiresSetup.value) {
    authStore.init()
    metaStore.fetchMeta()
  }
})

watch(() => settingsStore.configured, async (val) => {
  if (val) {
    setupServer.value = settingsStore.serverUrl
    await metaStore.fetchMeta()
    authStore.init()
  }
})

watch(
  () => authStore.accessToken,
  (token) => {
    if (token) wsStore.connect(token)
    else wsStore.disconnect()
  }
)

const showProfileDialog = ref(false)
const profileSaving = ref(false)
const profileError = ref('')
const profileToast = ref('')

const openProfile = () => {
  profileError.value = ''
  profileToast.value = ''
  showProfileDialog.value = true
}
const closeProfile = () => {
  showProfileDialog.value = false
}

const saveProfile = async (payload: { nickname?: string }) => {
  profileError.value = ''
  profileSaving.value = true
  try {
    await authStore.updateProfile({
      nickname: payload.nickname
    })
    profileToast.value = '个人资料已更新'
    setTimeout(() => { profileToast.value = '' }, 2000)
    showProfileDialog.value = false
  } catch (e: any) {
    profileError.value = e?.message || '保存失败'
  } finally {
    profileSaving.value = false
  }
}

const displayName = computed(() => authStore.user?.nickname || authStore.user?.email || '已登录')
const displayInitial = computed(() => (displayName.value || '?').slice(0, 1).toUpperCase())
const storageLabel = computed(() => {
  const mode = metaStore.meta?.storageMode
  if (mode === 'encrypted' || metaStore.meta?.encryptedModeEnabled) return '加密存储'
  return '普通存储'
})
const maxFileLabel = computed(() => metaStore.meta?.maxFileSizeHuman || (metaStore.meta?.maxFileSizeMB ? metaStore.meta.maxFileSizeMB + ' MB' : '未知'))
const resolveAvatar = (url?: string | null) => {
  if (!url) return ''
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) return url
  const base = getBaseURL().replace(/\/$/, '')
  const path = url.startsWith('/') ? url : `/${url}`
  const token = authStore.accessToken
  const full = `${base}${path}`
  return token ? `${full}${full.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}` : full
}
const avatarSrc = computed(() => resolveAvatar(authStore.user?.avatarUrl))

const uploadAvatar = async (file: File) => {
  const form = new FormData()
  form.append('avatar', file)
  profileSaving.value = true
  profileError.value = ''
  try {
    await fetch(`${getBaseURL()}/users/me/avatar`, {
      method: 'POST',
      headers: {
        Authorization: authStore.accessToken ? `Bearer ${authStore.accessToken}` : ''
      },
      body: form
    })
    await authStore.fetchMe()
    profileToast.value = '头像已更新'
    setTimeout(() => { profileToast.value = '' }, 2000)
  } catch (e: any) {
    profileError.value = e?.message || '头像上传失败'
  } finally {
    profileSaving.value = false
  }
}
</script>

<template>
  <div class="relative flex flex-col h-screen w-screen font-sans overflow-hidden text-white bg-aurora-sky">
    <div class="pointer-events-none absolute inset-0 bg-aurora-mesh opacity-70"></div>
    <div class="pointer-events-none absolute inset-[-25%] bg-aurora-ribbon blur-3xl opacity-50 animate-aurora-shift"></div>
    <div class="aurora-grid"></div>
    <div class="aurora-particles"></div>
    <div class="aurora-overlay"></div>

    <TitleBar class="shrink-0 relative z-20" />

    <div v-if="requiresSetup" class="flex-1 flex items-center justify-center relative z-10">
      <div class="w-full max-w-lg rounded-2xl border border-neon-blue/40 bg-gradient-to-br from-cyber-black/90 via-cyber-dark/90 to-cyber-black/90 shadow-[0_30px_80px_rgba(0,255,255,0.18)] p-6 space-y-4">
        <div class="flex items-center gap-3">
          <div class="p-2 rounded-full bg-neon-blue/10 border border-neon-blue/40">
            <span class="text-neon-blue font-bold text-lg">1</span>
          </div>
          <div>
            <div class="text-xl font-bold text-cyber-text-bright">设置服务器地址</div>
            <p class="text-sm text-cyber-text/60">首次使用需指定后端 API 地址，保存后进入登录。</p>
          </div>
        </div>
        <div class="space-y-2">
          <label class="text-sm text-cyber-text/70">服务器 API Base URL</label>
          <div class="relative">
            <input
              v-model="setupServer"
              :class="[
                'w-full px-3 py-2 bg-cyber-black/70 border rounded-lg text-sm text-cyber-text-bright focus:shadow-neon-blue-inset outline-none pr-28 transition',
                checkOk === true ? 'border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.5)]' :
                checkOk === false ? 'border-red-400 shadow-[0_0_12px_rgba(248,113,113,0.45)]' :
                'border-cyber-light/25 focus:border-neon-blue'
              ]"
              placeholder="如 https://api.example.com"
            />
            <button
              @click="checkServer"
              class="absolute right-2 top-1/2 -translate-y-1/2 px-3 py-1 rounded-lg text-xs font-semibold border transition"
              :class="checkOk === true
                ? 'border-emerald-400 text-emerald-200 hover:bg-emerald-500/10'
                : checkOk === false
                  ? 'border-red-400 text-red-200 hover:bg-red-500/10'
                  : 'border-neon-blue/50 text-neon-blue hover:bg-neon-blue/10'"
              :disabled="checking"
            >
              {{ checking ? '检查中...' : '检查' }}
            </button>
          </div>
          <div v-if="checkMessage" class="text-xs" :class="checkOk ? 'text-emerald-300' : 'text-red-300'">
            {{ checkMessage }}
          </div>
          <div
            v-if="checkData && checkOk"
            class="mt-2 p-4 rounded-xl border border-emerald-400/50 bg-emerald-500/5 shadow-[0_0_24px_rgba(16,185,129,0.25)] space-y-3"
          >
            <div class="text-sm font-semibold text-emerald-200">服务器基础参数</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-cyber-text-bright">
              <div class="p-2 rounded-lg bg-white/5 border border-white/10">
                <div class="text-cyber-text/60">名称 / 版本</div>
                <div class="font-semibold">{{ checkData.name }} @ {{ checkData.version }} ({{ checkData.build || 'unknown' }})</div>
              </div>
              <div class="p-2 rounded-lg bg-white/5 border border-white/10">
                <div class="text-cyber-text/60">运行时</div>
                <div class="font-semibold">{{ checkData.node }}</div>
              </div>
              <div class="p-2 rounded-lg bg-white/5 border border-white/10">
                <div class="text-cyber-text/60">存储模式</div>
                <div class="font-semibold">
                  {{ checkData.storageMode }}
                  <span v-if="checkData.encryptedModeEnabled" class="ml-2 text-[11px] text-emerald-300">加密启用</span>
                </div>
              </div>
              <div class="p-2 rounded-lg bg-white/5 border border-white/10">
                <div class="text-cyber-text/60">Tus版本</div>
                <div class="font-semibold">{{ checkData.tusVersion || '1.0.0' }}</div>
              </div>
              <div class="p-2 rounded-lg bg-white/5 border border-white/10">
                <div class="text-cyber-text/60">最大单文件</div>
                <div class="font-semibold">{{ checkData.maxFileSizeHuman || (checkData.maxFileSizeMB + ' MB') }}</div>
              </div>
              <div class="p-2 rounded-lg bg-white/5 border border-white/10">
                <div class="text-cyber-text/60">下载限速</div>
                <div class="font-semibold">{{ checkData.downloadRateLimitKbps ? checkData.downloadRateLimitKbps + ' Kbps' : '不限速' }}</div>
              </div>
              <div class="p-2 rounded-lg bg-white/5 border border-white/10">
                <div class="text-cyber-text/60">允许注册</div>
                <div class="font-semibold">{{ checkData.allowSignup ? '是' : '否' }}</div>
              </div>
              <div class="p-2 rounded-lg bg-white/5 border border-white/10">
                <div class="text-cyber-text/60">时区 / 时间</div>
                <div class="font-semibold">{{ checkData.timezone }} · {{ new Date(checkData.serverTime).toLocaleString() }}</div>
              </div>
              <div class="p-2 rounded-lg bg-white/5 border border-white/10 sm:col-span-2">
                <div class="text-cyber-text/60">MIME 允许 / 禁止</div>
                <div class="font-semibold break-all text-[11px]">
                  allow: {{ checkData.mimeWhitelist || '*/*' }} | deny: {{ checkData.mimeBlacklist || '无' }}
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="flex justify-end gap-2">
          <button @click="setupServer = settingsStore.serverUrl" class="px-3 py-2 rounded-lg border border-cyber-light/25 text-sm text-cyber-text hover:text-neon-blue hover:border-neon-blue/50 transition">恢复</button>
          <button @click="applySetup" :disabled="applyingSetup || !canProceed" class="px-4 py-2 rounded-lg bg-neon-blue text-cyber-black font-semibold hover:shadow-[0_0_16px_rgba(91,231,255,0.45)] transition disabled:opacity-60">
            {{ applyingSetup ? '应用中...' : '保存并继续' }}
          </button>
        </div>
      </div>
    </div>

    <div v-else-if="!authStore.isAuthed" class="flex-1 flex min-h-0 overflow-hidden relative z-10">
      <div class="flex-1 relative">
        <AuthPanel class="flex-1 h-full" />
        <div class="absolute bottom-4 right-4">
          <button
            @click="settingsStore.configured = false"
            class="px-3 py-1.5 rounded-lg border border-neon-blue/40 bg-neon-blue/10 text-neon-blue text-xs hover:bg-neon-blue/20 transition"
          >
            返回服务器设置
          </button>
        </div>
      </div>
    </div>

    <div v-else class="flex-1 flex min-h-0 overflow-hidden relative z-10">
      <Sidebar class="shrink-0 z-20" />

      <div class="flex-1 flex flex-col min-w-0 relative z-0 bg-cyber-dark/70 backdrop-blur-2xl border border-cyber-light/10 shadow-aurora-card p-5 overflow-y-auto">
        <div class="flex justify-end mb-3">
          <div class="px-3 py-2 rounded-lg border border-cyber-light/25 bg-white/5 flex items-center gap-3 text-sm">
            <div class="w-8 h-8 rounded-full bg-neon-blue/15 border border-neon-blue/40 flex items-center justify-center text-neon-blue font-bold uppercase overflow-hidden">
              <template v-if="avatarSrc">
                <img :src="avatarSrc" alt="avatar" class="w-full h-full rounded-full object-cover" />
              </template>
              <template v-else>
                {{ displayInitial }}
              </template>
            </div>
            <div class="flex flex-col leading-tight">
              <span class="text-cyber-text-bright font-semibold">{{ displayName }}</span>
              <span class="text-[11px] text-cyber-text/60">{{ authStore.user?.email || '' }}</span>
            </div>
            <div v-if="metaStore.meta" class="text-[11px] text-cyber-text/60 flex items-center gap-2 flex-wrap">
              <span>版本 {{ metaStore.meta.version }}</span>
              <span class="opacity-40">|</span>
              <span>存储模式：{{ storageLabel }}</span>
              <span class="opacity-40">|</span>
              <span>单文件上限：{{ maxFileLabel }}</span>
            </div>
            <button
              v-if="authStore.isAuthed"
              @click="openProfile"
              class="px-2 py-1 rounded border border-cyber-light/25 text-cyber-text text-xs hover:border-neon-blue/50 hover:text-neon-blue transition"
            >
              个人资料
            </button>
            <button
              @click="emitOpenSettings"
              class="px-2 py-1 rounded border border-neon-blue/50 text-neon-blue text-xs hover:bg-neon-blue/10 transition"
            >
              设置
            </button>
            <button @click="authStore.logout()" class="px-2 py-1 rounded border border-cyber-light/30 hover:border-neon-pink/50 text-neon-pink text-xs">
              退出
            </button>
          </div>
        </div>
        <DriveView />
      </div>
    </div>
  </div>

  <UserProfileDialog
    :open="showProfileDialog"
    :user="authStore.user"
    :saving="profileSaving"
    @close="closeProfile"
    @save="saveProfile"
    @upload-avatar="uploadAvatar"
  />
  <div v-if="profileToast" class="profile-toast">{{ profileToast }}</div>
</template>

<style scoped>
.drag-region {
  -webkit-app-region: drag;
}

.profile-toast {
  position: fixed;
  top: 14px;
  right: 16px;
  z-index: 60;
  padding: 10px 14px;
  border-radius: 12px;
  border: 1px solid rgba(91, 231, 255, 0.4);
  background: rgba(3, 7, 18, 0.9);
  color: #e8f4ff;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35), 0 0 20px rgba(91, 231, 255, 0.2);
  font-size: 13px;
}
</style>
