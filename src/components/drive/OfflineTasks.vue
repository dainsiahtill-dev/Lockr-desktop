<script setup lang="ts">
import { computed, type PropType } from 'vue'

const props = defineProps({
  loading: Boolean,
  refreshing: Boolean,
  error: String,
  tasks: {
    type: Array as PropType<any[]>,
    default: () => []
  },
  actionLoading: {
    type: Object as PropType<Record<string, 'save' | 'delete'>>,
    default: () => ({})
  },
  formatSize: {
    type: Function as PropType<(v: number) => string>,
    default: (v: number) => `${v}`
  },
  nameFn: {
    type: Function as PropType<(task: any) => string>,
    default: (t: any) => t?.name || t?.url || '离线任务'
  },
  statusPill: {
    type: Function as PropType<(task: any) => { label: string, cls: string }>,
    default: () => ({ label: '', cls: '' })
  },
  progressText: {
    type: Function as PropType<(task: any) => string>,
    default: () => '-'
  },
  progressValue: {
    type: Function as PropType<(task: any) => number | null>,
    default: () => null
  },
  downloadedText: {
    type: Function as PropType<(task: any) => string>,
    default: () => ''
  },
  sizeText: {
    type: Function as PropType<(task: any) => string>,
    default: () => ''
  },
  targetText: {
    type: Function as PropType<(task: any) => string>,
    default: () => ''
  },
  placementText: {
    type: Function as PropType<(task: any) => string>,
    default: () => ''
  },
  expiresText: {
    type: Function as PropType<(task: any) => string>,
    default: () => ''
  },
  onRefresh: Function as PropType<() => void>,
  onSave: Function as PropType<(task: any) => void>,
  onDelete: Function as PropType<(task: any) => void>
})

const hasTasks = computed(() => !!props.tasks?.length)
</script>

<template>
  <div class="rounded-2xl border border-cyber-light/20 bg-cyber-black/70 p-4 shadow-aurora-card space-y-3">
    <div class="flex items-center justify-between gap-2">
      <div class="space-y-0.5">
        <div class="text-sm font-semibold text-cyber-text-bright">任务列表</div>
        <div class="text-xs text-cyber-text/60">按创建时间倒序</div>
      </div>
      <button
        @click="onRefresh && onRefresh()"
        :disabled="refreshing"
        class="px-3 py-1.5 rounded-lg border border-neon-blue/40 bg-white/5 text-xs text-neon-blue hover:bg-neon-blue/10 transition shadow-[0_0_8px_rgba(91,231,255,0.25)] disabled:opacity-60"
      >
        {{ refreshing ? '刷新中...' : '刷新任务' }}
      </button>
    </div>
    <div v-if="refreshing" class="text-sm text-cyber-text/70">任务加载中...</div>
    <div v-else-if="!hasTasks" class="text-sm text-cyber-text/70">暂无离线任务</div>
    <div v-else class="space-y-3">
      <div
        v-for="task in tasks"
        :key="task.id || task.url"
        class="p-3 rounded-xl border border-cyber-light/15 bg-white/5 flex flex-col gap-2"
      >
        <div class="flex items-start justify-between gap-3">
          <div class="flex-1 min-w-0 space-y-1">
            <div class="flex items-center gap-2">
              <div class="font-semibold text-cyber-text-bright text-sm truncate">{{ nameFn(task) }}</div>
              <span class="px-2 py-0.5 rounded-full text-[11px] border" :class="statusPill(task).cls">
                {{ statusPill(task).label }}
              </span>
            </div>
            <div class="text-xs text-cyber-text/60 flex items-center gap-2 flex-wrap">
              <span>进度 {{ progressText(task) }}</span>
              <span v-if="downloadedText(task)">已下 {{ downloadedText(task) }}</span>
              <span v-else-if="sizeText(task)">大小 {{ sizeText(task) }}</span>
              <span v-if="task.fileId">文件 ID {{ task.fileId }}</span>
            </div>
          </div>
          <div class="text-right text-[11px] text-cyber-text/50 whitespace-nowrap flex flex-col items-end gap-2">
            <div class="flex items-center gap-2 flex-wrap justify-end">
              <span v-if="placementText(task)" class="px-2 py-0.5 rounded-full border border-cyber-light/25 text-cyber-text/70">
                {{ placementText(task) }}<span v-if="expiresText(task)"> · 过期 {{ expiresText(task) }}</span>
              </span>
              <span v-if="targetText(task)" class="text-cyber-text/60">目标 {{ targetText(task) }}</span>
            </div>
            <div class="flex items-center gap-2">
              <button
                v-if="task.status === 'success' && task.stagingPath && !task.parentId"
                @click="onSave && onSave(task)"
                :disabled="actionLoading[task.id] === 'save'"
                class="px-2.5 py-1 rounded border border-emerald-400/50 bg-emerald-500/10 text-[12px] text-emerald-200 hover:bg-emerald-500/20 transition disabled:opacity-60"
              >
                {{ actionLoading[task.id] === 'save' ? '转存中...' : '转存到网盘' }}
              </button>
              <button
                @click="onDelete && onDelete(task)"
                :disabled="actionLoading[task.id] === 'delete'"
                class="px-2.5 py-1 rounded border border-neon-pink/50 bg-neon-pink/10 text-[12px] text-neon-pink hover:bg-neon-pink/20 transition disabled:opacity-60"
              >
                {{ actionLoading[task.id] === 'delete' ? '删除中...' : '删除' }}
              </button>
            </div>
            <span v-if="task.createdAt">{{ new Date(task.createdAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) }}</span>
          </div>
        </div>
        <div class="w-full h-2 rounded-full bg-cyber-black/60 border border-cyber-light/20 overflow-hidden">
          <div
            v-if="progressValue(task) !== null"
            class="h-full bg-gradient-to-r from-neon-blue to-emerald-300 shadow-[0_0_12px_rgba(91,231,255,0.5)] transition-all duration-300"
            :style="{ width: `${progressValue(task)}%` }"
          ></div>
          <div v-else class="h-full flex items-center justify-center text-[10px] text-cyber-text/60">等待中</div>
        </div>
        <div v-if="task.url" class="text-[11px] text-cyber-text/60 truncate">来源 {{ task.url }}</div>
        <div v-if="task.error" class="text-[11px] text-neon-pink">错误 {{ task.error }}</div>
      </div>
    </div>
  </div>
</template>
