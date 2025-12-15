<script setup lang="ts">
withDefaults(defineProps<{
  uploadHistory: any[]
  downloadHistory: any[]
  formatSize: (val: number) => string
  removeHistory: (type: 'upload' | 'download', id: string) => void
  clearAllHistory?: (type?: 'upload' | 'download') => void
}>(), {
  clearAllHistory: () => {}
})
</script>

<template>
  <div class="rounded-2xl border border-cyber-light/20 bg-cyber-black/70 p-4 shadow-aurora-card space-y-4">
    <div class="flex items-center justify-between">
      <div>
        <div class="text-sm font-semibold text-cyber-text-bright">传输历史</div>
        <div class="text-xs text-cyber-text/60">最近完成的上传 / 下载，独立于进度条</div>
      </div>
      <div class="flex items-center gap-2 text-xs text-cyber-text/60">
        <span class="px-2 py-0.5 rounded-full border border-cyber-light/30 bg-white/5">最多保留 30 条</span>
        <button class="ghost-btn px-3" @click="clearAllHistory()">清空全部</button>
      </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <div class="text-xs uppercase tracking-[0.2em] text-cyber-text/50">上传历史</div>
          <div class="flex items-center gap-2 text-[11px] text-cyber-text/50">
            <span>{{ uploadHistory.length }} 条</span>
            <button class="ghost-btn px-2 py-1" @click="clearAllHistory('upload')" :disabled="!uploadHistory.length">清空</button>
          </div>
        </div>
        <div v-if="!uploadHistory.length" class="empty-state">暂无上传记录</div>
        <div v-else class="space-y-2 max-h-64 overflow-auto pr-1">
          <div
            v-for="item in uploadHistory"
            :key="item.id + item.finishedAt"
            class="history-card"
          >
            <div class="flex-1 min-w-0">
              <div class="font-semibold text-cyber-text-bright truncate" :title="item.name">{{ item.name }}</div>
              <div class="text-[12px] text-cyber-text/60 flex items-center gap-2 flex-wrap">
                <span class="chip chip-green">上传</span>
                <span class="chip chip-ghost">{{ item.status }}</span>
                <span>{{ formatSize(item.total) }}</span>
                <span class="text-cyber-text/40">·</span>
                <span>{{ new Date(item.finishedAt).toLocaleString() }}</span>
              </div>
            </div>
            <button class="ghost-btn" @click="removeHistory('upload', item.id)">删除</button>
          </div>
        </div>
      </div>

      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <div class="text-xs uppercase tracking-[0.2em] text-cyber-text/50">下载历史</div>
          <div class="flex items-center gap-2 text-[11px] text-cyber-text/50">
            <span>{{ downloadHistory.length }} 条</span>
            <button class="ghost-btn px-2 py-1" @click="clearAllHistory('download')" :disabled="!downloadHistory.length">清空</button>
          </div>
        </div>
        <div v-if="!downloadHistory.length" class="empty-state">暂无下载记录</div>
        <div v-else class="space-y-2 max-h-64 overflow-auto pr-1">
          <div
            v-for="item in downloadHistory"
            :key="item.id + item.finishedAt"
            class="history-card"
          >
            <div class="flex-1 min-w-0">
              <div class="font-semibold text-cyber-text-bright truncate" :title="item.name">{{ item.name }}</div>
              <div class="text-[12px] text-cyber-text/60 flex items-center gap-2 flex-wrap">
                <span class="chip chip-blue">下载</span>
                <span class="chip chip-ghost">{{ item.status }}</span>
                <span>{{ formatSize(item.total) }}</span>
                <span class="text-cyber-text/40">·</span>
                <span>{{ new Date(item.finishedAt).toLocaleString() }}</span>
              </div>
            </div>
            <button class="ghost-btn" @click="removeHistory('download', item.id)">删除</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.history-card {
  @apply p-3 rounded-xl border border-cyber-light/20 bg-white/5 flex items-center justify-between gap-3;
}
.ghost-btn {
  @apply px-2 py-1 rounded border border-cyber-light/25 text-xs text-cyber-text hover:border-neon-blue/50 hover:text-neon-blue transition disabled:opacity-50 disabled:cursor-not-allowed;
  background: rgba(255, 255, 255, 0.04);
}
.empty-state {
  @apply text-sm text-cyber-text/60 px-3 py-4 rounded-xl border border-cyber-light/20 bg-white/5;
}
.chip {
  @apply px-2 py-0.5 rounded-full text-[11px] border;
}
.chip-green {
  @apply border-neon-green/40 text-neon-green bg-neon-green/10;
}
.chip-blue {
  @apply border-neon-blue/40 text-neon-blue bg-neon-blue/10;
}
.chip-ghost {
  @apply border-cyber-light/25 text-cyber-text/70 bg-white/5;
}
</style>
