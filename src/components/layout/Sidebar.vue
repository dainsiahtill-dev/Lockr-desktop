<script setup lang="ts">
import { computed } from 'vue'
import { useUiStore } from '../../stores/uiStore'
import { Cloud, Share2, Star, Trash2, UploadCloud, DownloadCloud, ChevronLeft, Hexagon } from 'lucide-vue-next'
import { useWsStore } from '../../stores/wsStore'

const uiStore = useUiStore()
const wsStore = useWsStore()
const menuItems = [
  { id: 'drive', label: '我的云盘', icon: Cloud },
  { id: 'shared', label: '共享空间', icon: Share2 },
  { id: 'favorites', label: '我的收藏', icon: Star },
  { id: 'offline', label: '离线下载', icon: DownloadCloud },
  { id: 'uploads', label: '传输历史', icon: UploadCloud },
  { id: 'trash', label: '回收站', icon: Trash2 },
]

const isCollapsed = computed(() => uiStore.sidebarCollapsed)
const selectItem = (id: any) => uiStore.setView(id)

const systemStatusLabel = computed(() => {
  if (wsStore.status === 'connected') return '系统在线'
  if (wsStore.status === 'connecting') return '系统连接中'
  return '系统离线'
})
</script>

<template>
  <div
    class="relative flex flex-col border-r border-cyber-light/20 transition-all duration-300 ease-in-out h-full z-20 shadow-aurora-card overflow-hidden glass-panel"
    :class="isCollapsed ? 'w-[76px]' : 'w-64'"
  >
    <div class="pointer-events-none absolute inset-0 bg-aurora-mesh opacity-50"></div>
    <div class="pointer-events-none absolute inset-[-30%] bg-aurora-ribbon opacity-40 blur-3xl"></div>

    <div
      class="h-16 flex items-center px-4 border-b border-cyber-light/15 shrink-0 relative backdrop-blur"
      :class="isCollapsed ? 'justify-center' : 'justify-between'"
    >
      <div v-if="!isCollapsed" class="flex items-center space-x-3 text-neon-blue font-bold tracking-[0.35em] uppercase relative">
        <span class="absolute inset-0 blur-xl bg-neon-blue/20"></span>
        <Hexagon size="20" class="relative fill-neon-blue/20 stroke-neon-blue drop-shadow-[0_0_14px_rgba(91,231,255,0.6)]" />
        <span class="relative">Lockr</span>
      </div>
      <button
        @click="uiStore.toggleSidebar"
        class="relative z-10 text-cyber-text hover:text-neon-blue transition p-1 rounded hover:bg-white/5"
      >
        <ChevronLeft size="20" class="transition-transform duration-300" :class="isCollapsed ? 'rotate-180' : ''" />
      </button>
    </div>

    <div class="flex-1 py-6 space-y-2 overflow-y-auto no-scrollbar relative z-10">
      <div
        v-for="item in menuItems"
        :key="item.id"
        @click="selectItem(item.id)"
        class="relative flex items-center px-4 py-3 cursor-pointer transition-all group"
        :class="[
          uiStore.currentView === item.id
            ? 'text-neon-blue bg-white/5 border-l-2 border-neon-blue shadow-neon-blue-inset'
            : 'text-cyber-text hover:text-cyber-text-bright hover:bg-white/5'
        ]"
      >
        <div
          class="absolute left-0 top-0 bottom-0 w-1 bg-neon-blue shadow-[0_0_10px_rgba(91,231,255,0.8)] transition-opacity duration-300"
          :class="uiStore.currentView === item.id ? 'opacity-100' : 'opacity-0'"
        ></div>

        <component :is="item.icon" size="20" class="group-hover:stroke-neon-blue transition-colors" />
        <span v-if="!isCollapsed" class="ml-4 font-medium text-sm whitespace-nowrap tracking-wide">{{ item.label }}</span>
      </div>
    </div>

    <div class="p-4 border-t border-cyber-light/15 shrink-0 relative z-10">
      <div class="flex items-center space-x-3 p-2 rounded-lg border border-neon-blue/10 bg-cyber-black/60 backdrop-blur">
        <div
          class="w-2 h-2 rounded-full shadow-[0_0_6px_rgba(106,245,194,0.8)]"
          :class="{
            'bg-neon-green animate-pulse': wsStore.status === 'connected',
            'bg-yellow-400 animate-pulse': wsStore.status === 'connecting',
            'bg-red-500': wsStore.status === 'error' || wsStore.status === 'disconnected'
          }"
        ></div>
        <span v-if="!isCollapsed" class="text-xs text-cyber-text">
          {{ systemStatusLabel }}
        </span>
      </div>
    </div>
  </div>
</template>
