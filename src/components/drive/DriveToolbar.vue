<script setup lang="ts">
import { ArrowUp, Check, X, Cloud, ChevronRight, Grid, List, Search, SlidersHorizontal, ChevronDown } from 'lucide-vue-next'
import { ref, type PropType } from 'vue'

type Breadcrumb = { id: string, name: string }

const props = defineProps({
  breadcrumbs: {
    type: Array as PropType<Breadcrumb[]>,
    default: () => []
  },
  formatSize: {
    type: Function as PropType<(v: number) => string>,
    default: (v: number) => `${v || 0}`
  },
  rootLabel: {
    type: String,
    default: '根目录'
  },
  editingPath: {
    type: Boolean,
    default: false
  },
  pathInput: {
    type: String,
    default: ''
  },
  viewMode: {
    type: String as PropType<'grid' | 'list'>,
    default: 'grid'
  },
  showFilters: {
    type: Boolean,
    default: false
  },
  typeFilter: {
    type: String as PropType<'all' | 'folder' | 'file'>,
    default: 'all'
  },
  sortMode: {
    type: String as PropType<'recent' | 'name' | 'size' | 'type'>,
    default: 'recent'
  },
  stats: {
    type: Object as PropType<{ used: number, capacity: number, percent?: number }>,
    default: () => ({ used: 0, capacity: 0, percent: 0 })
  },
  search: {
    type: String,
    default: ''
  },
  currentView: {
    type: String,
    default: 'drive'
  }
})

const emit = defineEmits<{
  (e: 'go-up'): void
  (e: 'breadcrumb', id: string): void
  (e: 'start-edit-path'): void
  (e: 'update:path-input', val: string): void
  (e: 'apply-path'): void
  (e: 'cancel-edit-path'): void
  (e: 'set-view-mode', val: 'grid' | 'list'): void
  (e: 'toggle-filters'): void
  (e: 'update:search', val: string): void
  (e: 'set-type-filter', val: 'all' | 'folder' | 'file'): void
  (e: 'set-sort-mode', val: 'recent' | 'name' | 'size' | 'type'): void
  (e: 'empty-trash'): void
}>()

const crumbs = () => (props.breadcrumbs?.length ? props.breadcrumbs : [{ id: 'root', name: props.rootLabel }])
const rootEl = ref<HTMLElement | null>(null)
defineExpose({ rootEl })
</script>

<template>
  <div ref="rootEl" class="rounded-2xl border border-cyber-light/20 bg-cyber-black/70 p-4 shadow-aurora-card space-y-3">
    <div class="flex flex-wrap items-center gap-3">
      <button
        @click="emit('go-up')"
        class="p-2 rounded-lg text-cyber-text hover:bg-white/5 hover:text-neon-blue disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-cyber-text transition"
        title="返回上一层"
        :disabled="crumbs().length <= 1"
      >
        <ArrowUp :size="18" />
      </button>

      <div class="flex-1 flex items-center bg-cyber-black/30 rounded-lg border border-cyber-light/10 px-3 h-11 relative overflow-hidden group">
        <div v-if="editingPath" class="flex-1 flex items-center gap-2 w-full">
          <input
            id="path-edit-input"
            :value="pathInput"
            @input="emit('update:path-input', ($event.target as HTMLInputElement).value)"
            @keydown.enter="emit('apply-path')"
            @keydown.esc="emit('cancel-edit-path')"
            class="flex-1 bg-transparent border-none outline-none text-sm text-cyber-text-bright font-mono placeholder-cyber-text/30"
            placeholder="输入文件夹 ID，root 表示根目录"
          />
          <button @click="emit('apply-path')" class="text-neon-blue hover:text-neon-blue/80 transition">
            <Check :size="16" />
          </button>
          <button @click="emit('cancel-edit-path')" class="text-neon-pink hover:text-neon-pink/80 transition">
            <X :size="16" />
          </button>
        </div>

        <div v-else class="flex-1 flex items-center overflow-x-auto no-scrollbar h-full w-full" @click="emit('start-edit-path')">
          <div class="flex items-center h-full">
            <template v-for="(crumb, idx) in crumbs()" :key="crumb.id">
              <button
                class="px-2 py-1 rounded hover:bg-white/5 text-sm text-cyber-text-bright transition whitespace-nowrap flex items-center"
                @click.stop="emit('breadcrumb', crumb.id)"
              >
                <Cloud v-if="idx === 0" :size="14" class="mr-1.5 text-neon-blue" />
                {{ idx === 0 ? rootLabel : crumb.name }}
              </button>
              <span v-if="idx < crumbs().length - 1" class="text-cyber-text/40 mx-0.5">
                <ChevronRight :size="14" />
              </span>
            </template>
          </div>
          <div class="flex-1 h-full cursor-text min-w-[20px]" @click="emit('start-edit-path')"></div>
        </div>
      </div>

      <div class="flex items-center gap-2">
        <button @click="emit('set-view-mode', 'grid')" :class="['p-2 rounded-lg border transition', viewMode === 'grid' ? 'border-neon-blue bg-neon-blue/10 text-neon-blue shadow-[0_0_8px_rgba(91,231,255,0.3)]' : 'border-cyber-light/25 text-cyber-text hover:text-cyber-text-bright']">
          <Grid :size="16" />
        </button>
        <button @click="emit('set-view-mode', 'list')" :class="['p-2 rounded-lg border transition', viewMode === 'list' ? 'border-neon-blue bg-neon-blue/10 text-neon-blue shadow-[0_0_8px_rgba(91,231,255,0.3)]' : 'border-cyber-light/25 text-cyber-text hover:text-cyber-text-bright']">
          <List :size="16" />
        </button>
        <button
          v-if="currentView === 'trash'"
          @click="emit('empty-trash')"
          class="px-3 py-2 text-sm font-bold rounded-lg border border-neon-pink/50 bg-neon-pink/10 hover:bg-neon-pink/30 text-neon-pink transition"
        >
          清空回收站
        </button>
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <div class="relative flex-1 min-w-[220px]">
        <Search :size="14" class="absolute left-3 top-3 text-cyber-text/40" />
        <input
          :value="search"
          @input="emit('update:search', ($event.target as HTMLInputElement).value)"
          class="pl-9 pr-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm text-cyber-text-bright focus:border-neon-blue focus:shadow-neon-blue-inset outline-none w-full"
          placeholder="搜索文件或文件夹..."
        />
      </div>
      <button
        @click="emit('toggle-filters')"
        class="flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg border border-cyber-light/25 bg-white/5 hover:bg-white/10 text-cyber-text transition"
      >
        <SlidersHorizontal :size="14" />
        {{ showFilters ? '收起筛选' : '展开筛选' }}
      </button>
      <div class="text-xs text-cyber-text/60 flex items-center gap-1 px-2 py-1 rounded-lg border border-cyber-light/20 bg-white/5">
        <span>{{ formatSize(stats.used) }}</span>
        <span class="text-cyber-text/40">/</span>
        <span>{{ formatSize(stats.capacity) }}</span>
      </div>
    </div>

    <div v-if="showFilters" class="flex flex-wrap items-center gap-2">
      <div class="flex flex-wrap items-center gap-1 px-2 py-1 rounded-lg border border-cyber-light/20 bg-white/5">
        <button
          v-for="option in ['all', 'folder', 'file']"
          :key="option"
          @click="emit('set-type-filter', option as any)"
          :class="[
            'px-3 py-1 text-xs rounded-md transition',
            typeFilter === option ? 'bg-neon-blue/20 text-neon-blue border border-neon-blue/40' : 'text-cyber-text hover:text-cyber-text-bright'
          ]"
        >
          {{ option === 'all' ? '全部' : option === 'folder' ? '文件夹' : '文件' }}
        </button>
      </div>

      <div class="relative flex items-center gap-3 px-4 py-2 rounded-xl border border-neon-blue/30 bg-gradient-to-r from-cyber-black/70 via-cyber-dark/70 to-cyber-black/70 text-sm text-cyber-text-bright shadow-[0_0_18px_rgba(91,231,255,0.15)]">
        <div class="absolute inset-0 rounded-xl border border-white/5 opacity-30 pointer-events-none"></div>
        <span class="text-[11px] uppercase text-neon-blue tracking-[0.35em]">排序</span>
        <div class="relative flex-1 flex items-center">
          <select
            :value="sortMode"
            class="neon-select w-full appearance-none bg-transparent pr-7 text-sm text-cyber-text-bright outline-none focus:text-neon-blue"
            @change="emit('set-sort-mode', ($event.target as HTMLSelectElement).value as any)"
          >
            <option value="recent">按时间 · 最近优先</option>
            <option value="name">按名称 · A-Z</option>
            <option value="size">按大小 · 大到小</option>
            <option value="type">按类型 · 文件夹在前</option>
          </select>
          <ChevronDown class="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 text-neon-blue/70 drop-shadow-[0_0_6px_rgba(91,231,255,0.7)]" :size="16" />
        </div>
      </div>
    </div>
  </div>
</template>
