<script setup lang="ts">
import { computed, type PropType } from 'vue'
import { Star, Download, Trash2, Undo2 } from 'lucide-vue-next'
import type { DriveItem } from '../../stores/driveStore'

const props = defineProps({
  items: {
    type: Array as PropType<DriveItem[]>,
    default: () => []
  },
  viewMode: {
    type: String as PropType<'grid' | 'list'>,
    default: 'grid'
  },
  selectedId: {
    type: String as PropType<string | null>,
    default: null
  },
  isTrash: {
    type: Boolean,
    default: false
  },
  favorites: {
    type: Object as PropType<Set<string>>,
    default: () => new Set<string>()
  },
  iconFor: {
    type: Function as PropType<(item: DriveItem) => { icon: any, color?: string }>,
    required: true
  },
  formatSize: {
    type: Function as PropType<(size: number) => string>,
    required: true
  },
  formatDate: {
    type: Function as PropType<(date: string | number | Date) => string>,
    required: true
  }
})

const emit = defineEmits<{
  (e: 'open', item: DriveItem): void
  (e: 'context', payload: { event: MouseEvent, item: DriveItem }): void
  (e: 'download', item: DriveItem): void
  (e: 'delete', item: DriveItem): void
  (e: 'restore', item: DriveItem): void
  (e: 'purge', item: DriveItem): void
  (e: 'toggle-favorite', item: DriveItem): void
  (e: 'dragstart', event: DragEvent, item: DriveItem): void
}>()

const hasItems = computed(() => props.items.length > 0)
const isFavorited = (id: string) => props.favorites?.has(id)
</script>

<template>
  <template v-if="hasItems">
    <div
      v-if="viewMode === 'grid'"
      class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3"
    >
      <div
        v-for="item in items"
        :key="item.id"
        :data-drive-item="item.id"
        class="group relative p-4 rounded-xl border border-cyber-light/20 bg-white/5 hover:border-neon-blue/50 hover:shadow-aurora-card transition cursor-pointer overflow-hidden"
        :class="selectedId === item.id ? 'border-neon-blue/60 ring-2 ring-neon-blue/60 bg-neon-blue/10 shadow-[0_0_16px_rgba(91,231,255,0.2)]' : ''"
        @click="emit('open', item)"
        @contextmenu.stop="emit('context', { event: $event, item })"
        :draggable="item.type === 'file'"
        @dragstart.stop="emit('dragstart', $event, item)"
      >
        <div class="pointer-events-none absolute inset-0 bg-aurora-ribbon opacity-10 group-hover:opacity-25 transition"></div>
        <div class="flex items-start justify-between">
          <component :is="iconFor(item).icon" :class="iconFor(item).color" :size="24" />
          <div class="flex items-center gap-2">
            <button
              v-if="!isTrash"
              @click.stop="emit('toggle-favorite', item)"
              :class="['text-cyber-text/50 hover:text-neon-blue transition', isFavorited(item.id) ? 'text-neon-blue' : '']"
            >
              <Star :size="16" :fill="isFavorited(item.id) ? 'currentColor' : 'none'" />
            </button>
            <button v-if="!isTrash" @click.stop="emit('download', item)" class="text-cyber-text/50 hover:text-neon-green transition" title="下载">
              <Download :size="16" />
            </button>
            <button v-if="!isTrash" @click.stop="emit('delete', item)" class="text-cyber-text/50 hover:text-neon-pink transition">
              <Trash2 :size="16" />
            </button>
            <template v-else>
              <button @click.stop="emit('restore', item)" class="text-neon-green hover:text-neon-blue transition">
                <Undo2 :size="16" />
              </button>
              <button @click.stop="emit('purge', item)" class="text-neon-pink hover:text-red-400 transition" title="彻底删除">
                <Trash2 :size="16" />
              </button>
            </template>
          </div>
        </div>
        <div class="mt-3 space-y-1">
          <div class="font-semibold text-cyber-text-bright truncate">{{ item.name }}</div>
          <div class="text-xs text-cyber-text/60">{{ item.type === 'folder' ? '文件夹' : formatSize(item.size) }}</div>
          <div class="text-[11px] text-cyber-text/50">更新于 {{ formatDate(item.modified) }}</div>
        </div>
      </div>
    </div>

    <div
      v-else
      class="rounded-xl border border-cyber-light/20 bg-white/5 divide-y divide-cyber-light/15 overflow-hidden"
    >
      <div
        v-for="item in items"
        :key="item.id"
        :data-drive-item="item.id"
        class="flex items-center justify-between px-4 py-3 hover:bg-white/5 transition cursor-pointer"
        :class="selectedId === item.id ? 'bg-neon-blue/10 border-l-2 border-neon-blue/60' : ''"
        @click="emit('open', item)"
        @contextmenu.stop="emit('context', { event: $event, item })"
        :draggable="item.type === 'file'"
        @dragstart.stop="emit('dragstart', $event, item)"
      >
        <div class="flex items-center gap-3">
          <component :is="iconFor(item).icon" :class="iconFor(item).color" :size="18" />
          <div>
            <div class="font-semibold text-cyber-text-bright">{{ item.name }}</div>
            <div class="text-[11px] text-cyber-text/60">{{ item.type === 'folder' ? '文件夹' : formatSize(item.size) }}</div>
          </div>
        </div>
        <div class="flex items-center gap-3 text-[11px] text-cyber-text/60">
          <span>更新 {{ formatDate(item.modified) }}</span>
          <template v-if="!isTrash">
            <button @click.stop="emit('download', item)" class="text-cyber-text/50 hover:text-neon-green transition" title="下载">
              <Download :size="14" />
            </button>
            <button @click.stop="emit('delete', item)" class="text-cyber-text/50 hover:text-neon-pink transition">
              <Trash2 :size="14" />
            </button>
          </template>
          <template v-else>
            <button @click.stop="emit('restore', item)" class="text-neon-green hover:text-neon-blue transition">
              <Undo2 :size="14" />
            </button>
            <button @click.stop="emit('purge', item)" class="text-neon-pink hover:text-red-400 transition" title="彻底删除">
              <Trash2 :size="14" />
            </button>
          </template>
        </div>
      </div>
    </div>
  </template>
</template>
