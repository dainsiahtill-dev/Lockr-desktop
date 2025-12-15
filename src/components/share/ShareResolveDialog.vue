<script setup lang="ts">
import { computed } from 'vue'

type ShareInfoDisplay = {
  id: string
  access: string
  visibility: string
  allowReshare: boolean
  expiresText?: string
  createdText?: string
  shareUrl?: string
  fileCountText?: string
}

type ShareFileDisplay = { id: string, name: string, detail: string, type?: string, mimeType?: string }

const props = defineProps<{
  open: boolean
  inputValue: string
  loading: boolean
  error: string
  info: ShareInfoDisplay | null
  files: ShareFileDisplay[]
  selectedFileId: string
  selectedType: 'file' | 'folder' | ''
  ownerName: string
  ownerAvatar: string
}>()

const emit = defineEmits<{
  (e: 'update:open', val: boolean): void
  (e: 'update:input', val: string): void
  (e: 'parse'): void
  (e: 'select-file', id: string): void
  (e: 'download'): void
  (e: 'save'): void
}>()

const close = () => emit('update:open', false)
const onInput = (val: string) => emit('update:input', val)
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4" @click.self="close">
      <div
        class="w-full max-w-2xl rounded-2xl border border-neon-blue/40 bg-gradient-to-br from-cyber-black/90 via-cyber-dark/90 to-cyber-black/90 shadow-[0_25px_80px_rgba(0,255,255,0.15)] p-5 space-y-4"
        @keydown.stop
      >
        <div class="flex items-center justify-between">
          <div class="text-lg font-bold text-cyber-text-bright">打开内部分享</div>
          <button @click="close" class="px-2 py-1 rounded-lg border border-cyber-light/25 text-cyber-text hover:text-neon-pink hover:border-neon-pink/50 transition">关闭</button>
        </div>
        <div class="space-y-2">
          <label class="text-xs text-cyber-text/60">输入 lockr://share/&lt;id&gt;、https://.../share/&lt;id&gt; 或分享ID（兼容 aurora://）</label>
          <div class="flex items-center gap-2">
            <input
              :value="inputValue"
              @input="onInput(($event.target as HTMLInputElement).value)"
              type="text"
              class="flex-1 px-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm text-cyber-text-bright focus:border-neon-blue focus:shadow-neon-blue-inset outline-none"
              placeholder="lockr://share/xxxx 或 https://host/share/xxxx 或分享ID"
              autocomplete="off"
              @keydown.stop
            />
            <span v-if="selectedType === 'folder'" class="text-[11px] text-cyber-text/60">提示：暂不支持直接下载/转存文件夹</span>
            <button
              @click="emit('parse')"
              :disabled="loading"
              class="px-4 py-2 rounded-lg bg-neon-blue text-cyber-black text-sm font-semibold hover:shadow-[0_0_12px_rgba(91,231,255,0.6)] transition disabled:opacity-60"
            >
              {{ loading ? '解析中...' : '解析' }}
            </button>
          </div>
          <div v-if="error" class="text-sm text-neon-pink">{{ error }}</div>
        </div>

        <div v-if="info" class="space-y-3 rounded-xl border border-cyber-light/20 bg-white/5 p-4">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-12 h-12 rounded-2xl border border-neon-blue/40 bg-neon-blue/10 overflow-hidden flex items-center justify-center text-neon-blue font-bold uppercase">
                <template v-if="ownerAvatar">
                  <img :src="ownerAvatar" alt="owner" class="w-full h-full object-cover" />
                </template>
                <template v-else>
                  {{ ownerName?.slice(0,1) || '分享' }}
                </template>
              </div>
                <div class="space-y-1 min-w-0">
                  <div class="text-sm font-semibold text-cyber-text-bright truncate">{{ ownerName }}</div>
                  <div class="text-xs text-cyber-text/60 flex flex-wrap items-center gap-2">
                    <span class="px-2 py-0.5 rounded-full border border-cyber-light/30 bg-cyber-black/40">分享 {{ info.id }}</span>
                    <span class="px-2 py-0.5 rounded-full border border-cyber-light/30 bg-cyber-black/40">访问 {{ info.access }}</span>
                    <span class="px-2 py-0.5 rounded-full border border-cyber-light/30 bg-cyber-black/40">可见 {{ info.visibility }}</span>
                    <span class="px-2 py-0.5 rounded-full border border-cyber-light/30 bg-cyber-black/40">{{ info.allowReshare ? '可转发' : '禁止转发' }}</span>
                    <span v-if="info.expiresText" class="px-2 py-0.5 rounded-full border border-cyber-light/30 bg-cyber-black/40">过期 {{ info.expiresText }}</span>
                  </div>
                  <div class="text-xs text-cyber-text/60 flex flex-wrap gap-2 items-center">
                    <span>{{ info.fileCountText }}</span>
                    <span v-if="info.createdText" class="opacity-60">创建 {{ info.createdText }}</span>
                    <span v-if="info.shareUrl" class="truncate max-w-[280px] text-neon-blue">链接 {{ info.shareUrl }}</span>
                  </div>
                </div>
              </div>
            <div class="flex flex-col items-end gap-2">
              <button
                @click="emit('download')"
                class="px-3 py-1.5 rounded-lg border border-neon-green/40 bg-neon-green/10 text-sm text-neon-green hover:bg-neon-green/20 transition"
                :disabled="!selectedFileId || selectedType === 'folder'"
              >
                下载{{ selectedType === 'folder' ? '（文件夹暂不支持）' : '' }}
              </button>
              <button
                @click="emit('save')"
                class="px-3 py-1.5 rounded-lg border border-neon-blue/40 bg-neon-blue/10 text-sm text-neon-blue hover:bg-neon-blue/20 transition"
                :disabled="!selectedFileId || selectedType === 'folder'"
              >
                转存到网盘{{ selectedType === 'folder' ? '（文件夹暂不支持）' : '' }}
              </button>
            </div>
          </div>

          <div class="rounded-lg border border-cyber-light/15 bg-cyber-black/50 max-h-60 overflow-auto divide-y divide-cyber-light/10">
            <div v-if="!info.files?.length" class="p-3 text-sm text-cyber-text/60">无文件信息</div>
            <div
              v-else
              v-for="file in files"
              :key="file.id"
              class="p-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/5 transition"
              :class="selectedFileId === file.id ? 'bg-neon-blue/10 border-l-2 border-neon-blue/60' : ''"
              @click="emit('select-file', file.id)"
            >
              <div class="min-w-0">
                <div class="text-sm font-semibold text-cyber-text-bright truncate">{{ file.name }}</div>
                <div class="text-xs text-cyber-text/60">{{ file.detail }}</div>
              </div>
              <div class="text-xs text-cyber-text/50">{{ file.id }}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
