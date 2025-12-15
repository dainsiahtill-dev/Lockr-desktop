<script setup lang="ts">
import type { PropType } from 'vue'
import { computed } from 'vue'
import { ChevronRight, ChevronDown, Folder, FileText, Loader2 } from 'lucide-vue-next'

type BrowserNode = {
  id: string
  name: string
  type?: 'file' | 'folder'
  children?: BrowserNode[]
  loaded?: boolean
  expanded?: boolean
}

type FlatNode = {
  node: BrowserNode
  depth: number
}

type Crumb = {
  id: string
  name: string
}

const props = defineProps({
  flatNodes: {
    type: Array as PropType<FlatNode[]>,
    default: () => []
  },
  loading: {
    type: Boolean,
    default: false
  },
  rootLabel: {
    type: String,
    default: '根目录'
  },
  path: {
    type: Array as PropType<Crumb[]>,
    default: () => []
  },
  selected: {
    type: String,
    default: ''
  },
  allowFiles: {
    type: Boolean,
    default: false
  },
  pendingIds: {
    type: Array as PropType<string[]>,
    default: () => []
  }
})

const emit = defineEmits<{
  (e: 'toggle', node: BrowserNode): void
  (e: 'enter', node: BrowserNode): void
  (e: 'select', node: BrowserNode): void
  (e: 'breadcrumb', index: number): void
}>()

const emptyState = computed(() => !props.loading && props.flatNodes.length === 0)
const pendingSet = computed(() => new Set(props.pendingIds))

const isFolder = (node: BrowserNode) => (node.type ?? 'folder') !== 'file'
const canSelect = (node: BrowserNode) => props.allowFiles || isFolder(node)
const isPending = (node: BrowserNode) => pendingSet.value.has(node.id)
const indentStyle = (depth: number) => ({ paddingLeft: `${Math.max(depth, 0) * 16}px` })

const handleToggle = (node: BrowserNode) => {
  if (!isFolder(node) || isPending(node)) return
  emit('toggle', node)
}

const handleSelect = (node: BrowserNode) => {
  if (!canSelect(node)) return
  emit('select', node)
}

const handleEnter = (node: BrowserNode) => {
  if (!isFolder(node)) return
  emit('enter', node)
}

const handleBreadcrumb = (index: number) => {
  emit('breadcrumb', index)
}

const nodeSubtitle = (node: BrowserNode) => {
  if (!node.type) return '文件夹'
  return node.type === 'folder' ? '文件夹' : '文件'
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-center gap-1 text-xs text-cyber-text/60">
      <template v-for="(crumb, idx) in (path.length ? path : [{ id: 'root', name: rootLabel }])" :key="crumb.id + idx">
        <button
          class="px-2 py-1 rounded-lg border border-transparent hover:border-neon-blue/40 hover:text-neon-blue transition"
          :class="idx === path.length - 1 ? 'text-cyber-text-bright' : ''"
          @click="handleBreadcrumb(idx)"
        >
          {{ idx === 0 ? rootLabel : crumb.name || rootLabel }}
        </button>
        <span v-if="idx < (path.length ? path.length : 1) - 1" class="text-cyber-text/30">/</span>
      </template>
    </div>

    <div class="relative rounded-2xl border border-cyber-light/25 bg-cyber-black/40 backdrop-blur-sm overflow-hidden">
      <div v-if="loading" class="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-cyber-black/60">
        <Loader2 class="animate-spin text-neon-blue" :size="20" />
        <span class="text-xs text-cyber-text/60">加载目录...</span>
      </div>

      <div v-if="emptyState" class="py-6 text-center text-sm text-cyber-text/60">暂无可用目录</div>

      <div
        v-else
        class="divide-y divide-cyber-light/10 max-h-72 overflow-auto file-browser-scroll"
      >
        <div
          v-for="item in flatNodes"
          :key="item.node.id"
          class="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm transition border-l-2 border-transparent"
          :class="[
            selected === item.node.id
              ? 'bg-neon-blue/10 border-neon-blue/60 text-neon-blue'
              : 'text-cyber-text hover:bg-white/5',
            canSelect(item.node) ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'
          ]"
          @click="handleSelect(item.node)"
          @dblclick.stop="handleEnter(item.node)"
        >
          <div class="flex items-center gap-2 flex-1 min-w-0" :style="indentStyle(item.depth)">
            <button
              v-if="isFolder(item.node)"
              type="button"
              class="p-1 rounded-md text-cyber-text/60 hover:text-neon-blue hover:bg-white/5"
              :class="isPending(item.node) ? 'cursor-wait text-neon-blue' : ''"
              :disabled="isPending(item.node)"
              @click.stop="handleToggle(item.node)"
            >
              <Loader2 v-if="isPending(item.node)" class="animate-spin" :size="14" />
              <component v-else :is="item.node.expanded ? ChevronDown : ChevronRight" :size="14" />
            </button>
            <div class="flex items-center gap-2 min-w-0">
              <component :is="isFolder(item.node) ? Folder : FileText" :size="16" :class="isFolder(item.node) ? 'text-neon-blue' : 'text-cyber-text/60'" />
              <div class="min-w-0">
                <div class="font-semibold truncate">{{ item.node.name || rootLabel }}</div>
                <div class="text-[11px] text-cyber-text/50">{{ nodeSubtitle(item.node) }}</div>
              </div>
            </div>
          </div>
          <span v-if="!item.node.loaded && isFolder(item.node)" class="text-[11px] text-cyber-text/50">未展开</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.file-browser-scroll::-webkit-scrollbar {
  width: 6px;
}
.file-browser-scroll::-webkit-scrollbar-track {
  background: transparent;
}
.file-browser-scroll::-webkit-scrollbar-thumb {
  background: rgba(91, 231, 255, 0.35);
  border-radius: 999px;
}
</style>
