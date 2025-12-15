<script setup lang="ts">
import { computed, ref } from 'vue'
import { Upload, Download, Pause, Play, X, AlertTriangle, Eye, EyeOff } from 'lucide-vue-next'
import type { UploadTask, DownloadTask } from '../../stores/driveStore'

const props = defineProps<{
  uploads: UploadTask[]
  downloads: DownloadTask[]
}>()

const emit = defineEmits<{
  (e: 'pause-upload', id: string): void
  (e: 'resume-upload', id: string): void
  (e: 'cancel-upload', id: string): void
  (e: 'pause-download', id: string): void
  (e: 'resume-download', id: string): void
  (e: 'cancel-download', id: string): void
  (e: 'pause-all'): void
  (e: 'resume-all'): void
  (e: 'cancel-all'): void
  (e: 'clear-finished'): void
  (e: 'dismiss-entry', payload: { id: string, type: 'upload' | 'download' }): void
}>()

const formatSize = (val: number) => {
  if (!val && val !== 0) return '-'
  if (val < 1024) return `${val} B`
  if (val < 1024 * 1024) return `${(val / 1024).toFixed(1)} KB`
  if (val < 1024 * 1024 * 1024) return `${(val / (1024 * 1024)).toFixed(1)} MB`
  return `${(val / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

const formatSpeed = (bps?: number) => {
  if (!bps || bps <= 0) return ''
  if (bps < 1024) return `${bps.toFixed(0)} B/s`
  if (bps < 1024 * 1024) return `${(bps / 1024).toFixed(1)} KB/s`
  return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`
}

type Entry = {
  id: string
  name: string
  type: 'upload' | 'download'
  status: string
  percent: number
  speed: string
  size: string
  transferred: string
  rawStatus: string
  key: string
  justFinished?: boolean
  indeterminate?: boolean
  barState: 'active' | 'paused' | 'done' | 'error' | 'canceled'
}

const statusText = (status: string, type: 'upload' | 'download') => {
  if (status === 'uploading' || status === 'downloading') return type === 'upload' ? '上传中' : '下载中'
  if (status === 'paused') return '已暂停'
  if (status === 'error') return '失败'
  if (status === 'done') return '已完成'
  if (status === 'canceled') return '已取消'
  return status
}

const entryKey = (type: 'upload' | 'download', id: string) => `${type}:${id}`
const isActive = (status: string) => ['uploading', 'downloading', 'paused'].includes(status)
const barState = (status: string): Entry['barState'] => {
  if (status === 'done') return 'done'
  if (status === 'error') return 'error'
  if (status === 'canceled') return 'canceled'
  if (status === 'paused') return 'paused'
  return 'active'
}

const entries = computed<Entry[]>(() => {
  const up = (props.uploads || []).map<Entry>(u => {
    const total = u.total || 0
    const done = u.uploaded || 0
    const percent = total > 0 ? Math.round((done / total) * 100) : 0
    return {
      id: u.id,
      name: u.name,
      type: 'upload',
      status: statusText(u.status, 'upload'),
      percent,
      speed: formatSpeed(u.speedBps),
      size: total ? formatSize(total) : '-',
      transferred: total ? `${formatSize(done)} / ${formatSize(total)}` : formatSize(done),
      rawStatus: u.status,
      key: entryKey('upload', u.id),
      justFinished: u.status === 'done' && typeof (u as any).finishedAt === 'number' && (Date.now() - (u as any).finishedAt) < 1500,
      indeterminate: total <= 0 && isActive(u.status),
      barState: barState(u.status)
    }
  })
  const down = (props.downloads || []).map<Entry>(d => {
    const total = d.total || 0
    const done = d.downloaded || 0
    const percent = total > 0 ? Math.round((done / total) * 100) : 0
    // @ts-ignore speedBps on download task
    const speedVal = (d as any).speedBps as number | undefined
    return {
      id: d.id,
      name: d.name,
      type: 'download',
      status: statusText(d.status, 'download'),
      percent,
      speed: formatSpeed(speedVal),
      size: total ? formatSize(total) : '-',
      transferred: total ? `${formatSize(done)} / ${formatSize(total)}` : formatSize(done),
      rawStatus: d.status,
      key: entryKey('download', d.id),
      justFinished: d.status === 'done' && typeof (d as any).finishedAt === 'number' && (Date.now() - (d as any).finishedAt) < 1500,
      indeterminate: total <= 0 && isActive(d.status),
      barState: barState(d.status)
    }
  })

  return [...up, ...down]
})

const headerTitle = computed(() => '传输队列')

const statusSummary = computed(() => {
  const summary = { running: 0, paused: 0, done: 0, error: 0, canceled: 0 }
  entries.value.forEach(e => {
    if (e.rawStatus === 'error') summary.error += 1
    else if (isActive(e.rawStatus) && e.rawStatus !== 'paused') summary.running += 1
    else if (e.rawStatus === 'paused') summary.paused += 1
    else if (e.rawStatus === 'done') summary.done += 1
    else if (e.rawStatus === 'canceled') summary.canceled += 1
  })
  const parts = []
  if (summary.running) parts.push(`进行中 ${summary.running}`)
  if (summary.paused) parts.push(`已暂停 ${summary.paused}`)
  if (summary.error) parts.push(`失败 ${summary.error}`)
  if (summary.canceled) parts.push(`已取消 ${summary.canceled}`)
  if (summary.done) parts.push(`完成 ${summary.done}`)
  return parts.join(' · ')
})

const hasRunning = computed(() => entries.value.some(e => isActive(e.rawStatus) && e.rawStatus !== 'paused'))
const hasPaused = computed(() => entries.value.some(e => e.rawStatus === 'paused'))
const hasInProgress = computed(() => entries.value.some(e => isActive(e.rawStatus)))
const hasFinished = computed(() => entries.value.some(e => ['done', 'canceled', 'error'].includes(e.rawStatus)))

const iconFor = (type: 'upload' | 'download') => (type === 'upload' ? Upload : Download)

const pauseAll = () => emit('pause-all')
const resumeAll = () => emit('resume-all')
const cancelAll = () => emit('cancel-all')

const collapsed = ref(false)
const hasEntries = computed(() => entries.value.length > 0)
const toggleCollapse = () => {
  collapsed.value = !collapsed.value
}

const progressClass = (item: Entry) => {
  if (item.indeterminate) return 'progress-indeterminate'
  if (item.barState === 'paused') return 'progress-paused'
  if (item.barState === 'error') return 'progress-error'
  if (item.barState === 'canceled') return 'progress-canceled'
  if (item.barState === 'done') return 'progress-done'
  return 'progress-active'
}

const progressWidth = (item: Entry) => {
  if (item.indeterminate) return '100%'
  const base = Math.min(100, Math.max(item.percent, item.barState === 'active' ? 4 : 0))
  return `${base}%`
}
</script>

<template>
  <Teleport to="body">
    <Transition name="transfer-list-fade">
      <div v-if="hasEntries" class="fixed inset-x-0 bottom-3 flex justify-center pointer-events-none z-50 px-3">
        <div
          v-if="!collapsed"
          class="pointer-events-auto w-full max-w-5xl rounded-2xl border border-neon-blue/25 bg-cyber-dark/90 backdrop-blur-xl shadow-[0_20px_60px_rgba(0,0,0,0.55),0_0_40px_rgba(91,231,255,0.18)] p-4 space-y-3"
        >
          <div class="flex items-center justify-between text-sm text-cyber-text-bright">
            <div class="flex items-center gap-2">
              <span class="px-2 py-0.5 rounded-full text-[11px] uppercase tracking-[0.2em] border border-neon-blue/30 text-neon-blue bg-neon-blue/10">
                {{ headerTitle }}
              </span>
              <div class="text-cyber-text/60 text-xs flex items-center gap-2 flex-wrap">
                <span>{{ entries.length }} 项</span>
                <span v-if="statusSummary" class="text-cyber-text/50">·</span>
                <span v-if="statusSummary">{{ statusSummary }}</span>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <button
                @click="toggleCollapse"
                class="px-2.5 py-1 rounded border border-cyber-light/25 text-[12px] text-cyber-text hover:text-neon-blue hover:border-neon-blue/50 transition"
                title="隐藏列表"
              >
                <EyeOff size="14" />
              </button>
              <button
                v-if="hasRunning"
                @click="pauseAll"
                class="px-2.5 py-1 rounded border border-cyber-light/25 text-[12px] text-cyber-text hover:text-neon-blue hover:border-neon-blue/50 transition"
              >
                暂停全部
              </button>
              <button
                v-else-if="hasPaused"
                @click="resumeAll"
                class="px-2.5 py-1 rounded border border-cyber-light/25 text-[12px] text-cyber-text hover:text-neon-blue hover:border-neon-blue/50 transition"
              >
                恢复全部
              </button>
              <button
                v-if="hasInProgress"
                @click="cancelAll"
                class="px-2.5 py-1 rounded border border-neon-pink/40 text-[12px] text-neon-pink hover:bg-neon-pink/10 transition"
              >
                取消全部
              </button>
              <button
                v-if="hasFinished"
                @click="emit('clear-finished')"
                class="px-2.5 py-1 rounded border border-cyber-light/25 text-[12px] text-cyber-text hover:text-neon-pink hover:border-neon-pink/50 transition"
              >
                清除记录
              </button>
            </div>
          </div>

          <div class="max-h-80 overflow-auto divide-y divide-cyber-light/15 pr-1">
            <div
              v-for="item in entries"
              :key="item.key"
              class="py-3 flex items-center gap-3"
              :class="item.justFinished ? 'glow-finish' : ''"
            >
              <div class="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                <component :is="iconFor(item.type)" :size="18" :class="item.type === 'upload' ? 'text-neon-blue' : 'text-neon-green'" />
              </div>
              <div class="flex-1 min-w-0">
                <div class="flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="font-semibold text-cyber-text-bright truncate">{{ item.name }}</div>
                    <div class="text-[12px] text-cyber-text/60 flex items-center gap-2">
                      <span>{{ item.status }}</span>
                      <span class="text-cyber-text/30">·</span>
                      <span>{{ item.transferred }}</span>
                      <span v-if="item.speed" class="text-neon-blue">{{ item.speed }}</span>
                    </div>
                  </div>
                  <div class="flex items-center gap-1 shrink-0">
                    <button
                      v-if="item.rawStatus === 'uploading'"
                      @click="$emit('pause-upload', item.id)"
                      class="icon-btn"
                      title="暂停上传"
                    >
                      <Pause size="14" />
                    </button>
                    <button
                      v-else-if="item.rawStatus === 'paused' && item.type === 'upload'"
                      @click="$emit('resume-upload', item.id)"
                      class="icon-btn"
                      title="恢复上传"
                    >
                      <Play size="14" />
                    </button>
                    <button
                      v-if="item.rawStatus === 'downloading'"
                      @click="$emit('pause-download', item.id)"
                      class="icon-btn"
                      title="暂停下载"
                    >
                      <Pause size="14" />
                    </button>
                    <button
                      v-else-if="item.rawStatus === 'paused' && item.type === 'download'"
                      @click="$emit('resume-download', item.id)"
                      class="icon-btn"
                      title="恢复下载"
                    >
                      <Play size="14" />
                    </button>
                    <button
                      @click="item.type === 'upload' ? $emit('cancel-upload', item.id) : $emit('cancel-download', item.id)"
                      v-if="isActive(item.rawStatus)"
                      class="icon-btn text-neon-pink hover:bg-neon-pink/10"
                      title="取消"
                    >
                      <X size="14" />
                    </button>
                  <button
                    v-else
                    @click="$emit('dismiss-entry', { id: item.id, type: item.type })"
                    class="icon-btn text-cyber-text hover:text-neon-blue hover:border-neon-blue/50"
                    title="关闭此项"
                  >
                    <X size="14" />
                  </button>
                  </div>
                </div>
                <div class="mt-2 h-2 w-full rounded-full bg-cyber-light/20 overflow-hidden">
                  <div
                    class="h-full transition-[width] duration-250 progress-bar"
                    :class="progressClass(item)"
                    :style="{ width: progressWidth(item) }"
                  ></div>
                </div>
                <div v-if="item.rawStatus === 'error'" class="mt-1 text-[12px] text-neon-pink flex items-center gap-1">
                  <AlertTriangle size="12" /> 传输出错，请重试
                </div>
              </div>
            </div>
          </div>
        </div>

        <div v-else class="pointer-events-auto">
          <button
            class="flex items-center gap-2 px-3 py-2 rounded-full bg-cyber-dark/85 border border-cyber-light/20 text-sm text-cyber-text hover:text-neon-blue hover:border-neon-blue/50 shadow-[0_10px_30px_rgba(0,0,0,0.45)]"
            @click="toggleCollapse"
            title="展开传输队列"
          >
            <Eye size="16" class="text-neon-blue" />
            <span>传输队列</span>
            <span class="text-cyber-text/60 text-xs">{{ entries.length }} 项</span>
          </button>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.icon-btn {
  @apply w-7 h-7 inline-flex items-center justify-center rounded-md border border-cyber-light/25 text-cyber-text hover:border-neon-blue/50 hover:text-neon-blue transition;
  background: rgba(255, 255, 255, 0.03);
}

.progress-bar {
  box-shadow: 0 0 12px rgba(91, 231, 255, 0.35);
}
.progress-active {
  background: linear-gradient(90deg, #5be7ff, #b388ff, #6af5c2);
}
.progress-indeterminate {
  background: repeating-linear-gradient(
    90deg,
    rgba(91, 231, 255, 0.7) 0%,
    rgba(91, 231, 255, 0.7) 20%,
    rgba(179, 136, 255, 0.6) 40%,
    rgba(106, 245, 194, 0.7) 60%,
    rgba(91, 231, 255, 0.7) 80%
  );
  background-size: 200% 100%;
  animation: progressStripe 1s linear infinite;
}
.progress-paused {
  background: linear-gradient(90deg, rgba(255, 255, 255, 0.12), rgba(255, 255, 255, 0.1));
  box-shadow: none;
}
.progress-error {
  background: linear-gradient(90deg, #f87171, #f43f5e);
  box-shadow: 0 0 12px rgba(244, 63, 94, 0.4);
}
.progress-canceled {
  background: linear-gradient(90deg, rgba(148, 163, 184, 0.6), rgba(148, 163, 184, 0.4));
  box-shadow: none;
}
.progress-done {
  background: linear-gradient(90deg, #34d399, #6af5c2);
  box-shadow: 0 0 12px rgba(52, 211, 153, 0.4);
}

:global(.transfer-list-fade-enter-active),
:global(.transfer-list-fade-leave-active) {
  transition: opacity 0.25s ease, transform 0.25s ease;
}
:global(.transfer-list-fade-enter-from),
:global(.transfer-list-fade-leave-to) {
  opacity: 0;
  transform: translateY(10px);
}

.glow-finish {
  position: relative;
}
.glow-finish::after {
  content: '';
  position: absolute;
  inset: -4px;
  border-radius: 16px;
  background: radial-gradient(circle at 30% 30%, rgba(74, 222, 128, 0.35), transparent 45%),
              radial-gradient(circle at 70% 70%, rgba(91, 231, 255, 0.35), transparent 45%);
  filter: blur(14px);
  opacity: 0.9;
  pointer-events: none;
  animation: glowPulse 1.2s ease-out forwards;
}

@keyframes glowPulse {
  0% { opacity: 0; transform: scale(0.96); }
  50% { opacity: 0.9; transform: scale(1.02); }
  100% { opacity: 0; transform: scale(1.06); }
}

@keyframes progressStripe {
  0% { background-position: 0% 50%; }
  100% { background-position: -200% 50%; }
}
</style>
