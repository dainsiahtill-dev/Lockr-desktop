<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { getBaseURL } from '../../lib/api'
import { X, Upload as UploadIcon } from 'lucide-vue-next'

const props = defineProps<{
  open: boolean
  user: { email?: string, nickname?: string, avatarUrl?: string } | null
  saving?: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'save', payload: { nickname?: string }): void
  (e: 'upload-avatar', file: File): void
}>()

const name = ref('')
const avatarUrl = ref<string | null>(null)
const avatarFile = ref<File | null>(null)
const avatarError = ref('')
const resolveAvatar = (url?: string | null) => {
  if (!url) return ''
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) return url
  const base = getBaseURL().replace(/\/$/, '')
  const path = url.startsWith('/') ? url : `/${url}`
  return `${base}${path}`
}
const avatarPreview = computed(() => resolveAvatar(avatarUrl.value || props.user?.avatarUrl || ''))

watch(() => props.open, (val) => {
  if (val) {
    name.value = props.user?.nickname || ''
    avatarUrl.value = props.user?.avatarUrl || null
    avatarFile.value = null
    avatarError.value = ''
  }
})

const handleFile = (e: Event) => {
  avatarError.value = ''
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (file.size > 2 * 1024 * 1024) {
    avatarError.value = '头像文件需小于 2MB'
    input.value = ''
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    avatarUrl.value = typeof reader.result === 'string' ? reader.result : null
  }
  reader.readAsDataURL(file)
  avatarFile.value = file
  input.value = ''
}

const submit = () => {
  emit('save', {
    nickname: name.value || undefined
  })
  if (avatarFile.value) {
    emit('upload-avatar', avatarFile.value)
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4" @click.self="emit('close')">
      <div class="w-full max-w-lg rounded-2xl border border-neon-blue/30 bg-gradient-to-br from-cyber-black/90 via-cyber-dark/90 to-cyber-black/90 shadow-[0_25px_80px_rgba(0,255,255,0.15)] p-6 space-y-4">
        <div class="flex items-center justify-between">
          <div>
            <div class="text-xs uppercase tracking-[0.26em] text-cyber-text/60">Profile</div>
            <div class="text-xl font-bold text-cyber-text-bright">个人资料</div>
          </div>
          <button @click="emit('close')" class="px-2 py-1 rounded-lg border border-cyber-light/25 text-cyber-text hover:text-neon-pink hover:border-neon-pink/50 transition">
            <X size="16" />
          </button>
        </div>

        <div class="flex items-center gap-4">
          <div class="relative w-20 h-20 rounded-full overflow-hidden border border-neon-blue/40 bg-cyber-black/60 flex items-center justify-center">
            <img v-if="avatarPreview" :src="avatarPreview" alt="avatar" class="w-full h-full object-cover" />
            <div v-else class="text-cyber-text/50 text-sm">无头像</div>
          </div>
            <div class="space-y-2 flex-1">
              <div class="text-sm text-cyber-text-bright">上传头像</div>
              <div class="flex items-center gap-2 flex-wrap">
                <label class="px-3 py-2 rounded-lg border border-neon-blue/40 bg-neon-blue/10 text-sm text-neon-blue hover:bg-neon-blue/20 cursor-pointer transition">
                  <input type="file" accept="image/*" class="hidden" @change="handleFile" />
                  <div class="flex items-center gap-1"><UploadIcon size="14" /> 选择文件</div>
                </label>
                <span class="text-[12px] text-cyber-text/60">仅支持本地图片上传（≤2MB）</span>
              </div>
              <div v-if="avatarError" class="text-[12px] text-neon-pink">{{ avatarError }}</div>
            </div>
          </div>

        <div class="space-y-3">
          <div>
            <div class="text-[11px] uppercase tracking-[0.2em] text-cyber-text/60">昵称</div>
            <input
              v-model="name"
              class="mt-1 w-full px-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm text-cyber-text-bright focus:border-neon-blue focus:shadow-neon-blue-inset outline-none"
              placeholder="填写展示名称"
            />
          </div>
          <div>
            <div class="text-[11px] uppercase tracking-[0.2em] text-cyber-text/60">邮箱</div>
            <div class="mt-1 px-3 py-2 rounded-lg border border-cyber-light/20 bg-white/5 text-sm text-cyber-text/70">{{ user?.email || '-' }}</div>
          </div>
        </div>

        <div class="flex justify-end gap-2">
          <button @click="emit('close')" class="px-4 py-2 rounded-lg border border-cyber-light/25 text-cyber-text hover:text-neon-pink hover:border-neon-pink/50 transition">取消</button>
          <button
            @click="submit"
            :disabled="saving"
            class="px-4 py-2 rounded-lg bg-neon-blue text-cyber-black font-semibold hover:shadow-[0_0_16px_rgba(91,231,255,0.5)] transition disabled:opacity-60"
          >
            {{ saving ? '保存中...' : '保存' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
