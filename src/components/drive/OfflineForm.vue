<script setup lang="ts">
import type { PropType } from 'vue'

type OfflineForm = {
  url: string
  fileName?: string
  parentId?: string
}

const props = defineProps({
  modelValue: {
    type: Object as PropType<OfflineForm>,
    required: true
  },
  loading: {
    type: Boolean,
    default: false
  },
  error: {
    type: String,
    default: ''
  }
})

const emit = defineEmits<{
  (e: 'update:modelValue', val: OfflineForm): void
  (e: 'submit'): void
}>()

const updateField = (key: keyof OfflineForm, val: string) => {
  emit('update:modelValue', { ...props.modelValue, [key]: val })
}
</script>

<template>
  <div class="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
    <div class="space-y-1">
      <div class="flex items-center gap-2">
        <div class="px-3 py-1 rounded-full text-[12px] uppercase tracking-[0.25em] bg-neon-blue/15 text-neon-blue border border-neon-blue/40">Offline</div>
        <span class="text-xs text-cyber-text/60">HTTP / HTTPS / Magnet</span>
      </div>
      <div class="text-xl font-bold text-cyber-text-bright">离线下载</div>
    </div>
  </div>

  <div class="mt-4 grid grid-cols-1 lg:grid-cols-3 gap-3">
    <div class="col-span-2 space-y-2">
      <input
        :value="modelValue.url"
        @input="updateField('url', ($event.target as HTMLInputElement).value)"
        class="w-full px-4 py-3 bg-cyber-black/70 border border-neon-blue/40 rounded-xl text-sm text-cyber-text-bright focus:border-neon-blue focus:shadow-neon-blue-inset outline-none placeholder:text-cyber-text/40"
        placeholder="输入 HTTP/HTTPS 直链或 magnet:? 磁力链接"
      />
      <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
        <input
          :value="modelValue.fileName"
          @input="updateField('fileName', ($event.target as HTMLInputElement).value)"
          class="w-full px-4 py-3 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm text-cyber-text-bright focus:border-neon-blue focus:shadow-neon-blue-inset outline-none placeholder:text-cyber-text/40"
          placeholder="自定义文件名（可选）"
        />
      </div>
    </div>
  </div>

  <div class="mt-3 flex items-center gap-3">
    <button
      @click="emit('submit')"
      :disabled="loading"
      class="px-5 py-2.5 rounded-lg bg-neon-blue text-cyber-black text-sm font-semibold hover:shadow-[0_0_16px_rgba(91,231,255,0.6)] transition disabled:opacity-60 disabled:cursor-not-allowed"
    >
      {{ loading ? '创建中...' : '创建任务' }}
    </button>
    <div v-if="error" class="text-sm text-neon-pink">{{ error }}</div>
  </div>
</template>
