<script setup lang="ts">
import type { ShareLog } from '../../stores/shareStore'

defineProps<{
  shareList: any[]
  loading: boolean
  shareLogsState: Record<string, { loading: boolean, logs: ShareLog[] | null, open: boolean }>
  formatDate: (val: string) => string
  shareFileNames: (share: any) => string
  copyShareLink: (share: any) => void | Promise<void>
  refreshShares: () => void | Promise<void>
  openShareDialog: (ids?: string[]) => void
  toggleShareLogs: (id: string) => void | Promise<void>
  revokeShare: (id: string) => void | Promise<void>
  openDeepLinkDialog: () => void
}>()
</script>

<template>
  <section class="rounded-2xl border border-cyber-light/20 bg-cyber-black/70 p-4 shadow-aurora-card space-y-3">
    <div class="flex items-center justify-between">
      <div>
        <div class="text-sm font-semibold text-cyber-text-bright">我的分享</div>
        <div class="text-xs text-cyber-text/60">创建/管理分享链接</div>
      </div>
      <div class="flex items-center gap-2">
        <button
          @click="refreshShares"
          :disabled="loading"
          class="px-3 py-1.5 rounded-lg border border-cyber-light/25 text-sm text-cyber-text hover:text-neon-blue hover:border-neon-blue/50 transition disabled:opacity-50"
        >
          刷新
        </button>
        <button
          @click="openShareDialog()"
          class="px-3 py-1.5 rounded-lg bg-neon-blue text-cyber-black text-sm font-semibold hover:shadow-[0_0_12px_rgba(91,231,255,0.6)] transition"
        >
          新建分享
        </button>
      </div>
    </div>

    <div v-if="loading" class="text-sm text-cyber-text/70">加载中...</div>
    <div v-else-if="!shareList.length" class="text-sm text-cyber-text/70">暂无分享</div>
    <div v-else class="space-y-3">
      <div
        v-for="share in shareList"
        :key="share.id"
        class="p-4 rounded-xl border border-cyber-light/15 bg-white/5 space-y-2"
      >
        <div class="flex items-start justify-between gap-3">
          <div class="space-y-1 min-w-0">
            <div class="text-sm font-semibold text-cyber-text-bright truncate">分享 {{ share.id }}</div>
            <div class="flex flex-wrap items-center gap-2 text-[11px] text-cyber-text/70">
              <span class="px-2 py-0.5 rounded-full border border-cyber-light/30 bg-cyber-black/40">访问 {{ share.access }}</span>
              <span class="px-2 py-0.5 rounded-full border border-cyber-light/30 bg-cyber-black/40">可见 {{ share.visibility }}</span>
              <span class="px-2 py-0.5 rounded-full border border-cyber-light/30 bg-cyber-black/40">{{ share.allowReshare ? '可转发' : '禁止转发' }}</span>
              <span v-if="share.expiresAt" class="px-2 py-0.5 rounded-full border border-cyber-light/30 bg-cyber-black/40">过期 {{ formatDate(share.expiresAt) }}</span>
            </div>
            <div class="text-xs text-cyber-text/60 truncate">
              文件数 {{ share.fileCount || share.fileIds.length }}<span v-if="share.hasMoreFiles"> · 显示前 {{ share.files?.length || 0 }} 个</span>
            </div>
            <div v-if="shareFileNames(share)" class="text-xs text-cyber-text/70 truncate">
              文件：{{ shareFileNames(share) }}
            </div>
            <div v-if="share.shareUrl" class="text-[11px] text-neon-blue flex items-center gap-2">
              <span class="truncate">{{ share.shareUrl }}</span>
              <button
                @click="copyShareLink(share)"
                class="px-2 py-0.5 rounded border border-neon-blue/50 bg-neon-blue/10 text-[11px] text-neon-blue hover:bg-neon-blue/20 transition"
              >
                复制
              </button>
            </div>
          </div>
          <div class="flex items-start gap-2 shrink-0">
            <button
              @click="toggleShareLogs(share.id)"
              class="px-2.5 py-1 rounded border border-cyber-light/25 text-xs text-cyber-text hover:border-neon-blue/50 hover:text-neon-blue transition"
            >
              日志
            </button>
            <button
              @click="revokeShare(share.id)"
              class="px-2.5 py-1 rounded border border-neon-pink/40 text-xs text-neon-pink hover:bg-neon-pink/10 transition"
            >
              撤销
            </button>
          </div>
        </div>
        <div v-if="shareLogsState[share.id]?.open" class="text-xs text-cyber-text space-y-1 border-t border-cyber-light/10 pt-2">
          <div v-if="shareLogsState[share.id]?.loading" class="text-cyber-text/60">日志加载中...</div>
          <div v-else-if="!shareLogsState[share.id]?.logs?.length" class="text-cyber-text/60">暂无日志</div>
          <ul v-else class="space-y-1 max-h-40 overflow-auto pr-1">
            <li
              v-for="log in shareLogsState[share.id]?.logs"
              :key="log.createdAt + log.fileId + (log.userId || '')"
              class="flex items-center justify-between border-b border-cyber-light/10 pb-1 last:border-b-0 last:pb-0"
            >
              <span class="truncate max-w-[60%]">{{ log.event }} · {{ log.fileId }}</span>
              <span class="text-cyber-text/60">{{ log.createdAt ? formatDate(log.createdAt) : '' }}</span>
            </li>
          </ul>
        </div>
      </div>
    </div>

    <div class="rounded-2xl border border-cyber-light/20 bg-cyber-black/70 p-4 shadow-aurora-card space-y-2">
      <div class="flex items-center justify-between">
        <div>
          <div class="text-sm font-semibold text-cyber-text-bright">打开分享链接</div>
          <div class="text-xs text-cyber-text/60">支持 lockr:// / https:// 分享链接（兼容 aurora://），查看或下载转存</div>
        </div>
        <button
          @click="openDeepLinkDialog"
          class="px-3 py-1.5 rounded-lg border border-neon-blue/40 bg-neon-blue/10 text-sm text-neon-blue hover:bg-neon-blue/20 transition"
        >
          打开分享
        </button>
      </div>
    </div>
  </section>
</template>
