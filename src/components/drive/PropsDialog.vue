<script setup lang="ts">
import type { DriveItem } from '../../stores/driveStore'

const props = defineProps<{
  show: boolean
  item: DriveItem | null
  parentName: (id?: string | null) => string
  formatSize: (val: number) => string
  formatDate: (val: string) => string
  iconFor: (item: DriveItem) => { icon: any, color: string }
}>()

const emit = defineEmits<{ (e: 'close'): void }>()
</script>

<template>
  <Teleport to="body">
    <div v-if="show && item" class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4" @click.self="emit('close')">
      <div class="w-full max-w-lg rounded-2xl border border-neon-blue/40 bg-gradient-to-br from-cyber-black/90 via-cyber-dark/90 to-cyber-black/90 shadow-[0_25px_80px_rgba(0,255,255,0.15)] p-6 space-y-4">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3">
            <component :is="iconFor(item).icon" :class="iconFor(item).color" :size="24" />
            <div>
              <div class="text-lg font-bold text-cyber-text-bright">{{ item.name }}</div>
              <div class="text-xs text-cyber-text/60">{{ item.id }}</div>
            </div>
          </div>
          <button @click="emit('close')" class="px-3 py-1.5 rounded-lg border border-cyber-light/25 text-cyber-text hover:text-neon-pink hover:border-neon-pink/50 transition">
            关闭
          </button>
        </div>
        <ul class="space-y-2 text-sm text-cyber-text">
          <li class="flex justify-between items-center px-3 py-2 rounded-lg border border-cyber-light/15 bg-white/5">
            <span class="text-cyber-text/60 text-xs">类型</span>
            <span class="font-semibold">{{ item.type === 'folder' ? '文件夹' : (item.mimeType || '文件') }}</span>
          </li>
          <li class="flex justify-between items-center px-3 py-2 rounded-lg border border-cyber-light/15 bg-white/5">
            <span class="text-cyber-text/60 text-xs">大小</span>
            <span class="font-semibold">{{ item.type === 'folder' ? '-' : formatSize(item.size) }}</span>
          </li>
          <li class="flex justify-between items-center px-3 py-2 rounded-lg border border-cyber-light/15 bg-white/5">
            <span class="text-cyber-text/60 text-xs">修改时间</span>
            <span class="font-semibold">{{ formatDate(item.modified) }}</span>
          </li>
          <li class="flex justify-between items-center px-3 py-2 rounded-lg border border-cyber-light/15 bg-white/5">
            <span class="text-cyber-text/60 text-xs">所在目录</span>
            <span class="font-semibold truncate max-w-[240px] text-right">{{ parentName(item.parent) }}</span>
          </li>
          <li v-if="item.mimeType" class="flex justify-between items-center px-3 py-2 rounded-lg border border-cyber-light/15 bg-white/5">
            <span class="text-cyber-text/60 text-xs">MIME</span>
            <span class="font-semibold truncate max-w-[240px] text-right">{{ item.mimeType }}</span>
          </li>
          <li class="flex justify-between items-center px-3 py-2 rounded-lg border border-cyber-light/15 bg-white/5">
            <span class="text-cyber-text/60 text-xs">ID</span>
            <span class="font-mono text-[12px] text-cyber-text-bright truncate max-w-[240px] text-right">{{ item.id }}</span>
          </li>
        </ul>
      </div>
    </div>
  </Teleport>
</template>
