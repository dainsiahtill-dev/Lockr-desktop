<script setup lang="ts">
import FileBrowser from '../common/FileBrowser.vue'

type PickerMode = 'move' | 'share' | 'save' | null
type PathItem = { id: string, name: string }

type PickerState = {
  flatNodes: any[]
  loading: boolean
  path: PathItem[]
  selected: string
  pendingIds: string[]
  allowFiles?: boolean
}

const props = defineProps<{
  open: boolean
  mode: PickerMode
  title: string
  confirmText: string
  rootLabel: string
  move: PickerState
  share: PickerState
  save: PickerState
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'confirm'): void
  (e: 'move-toggle', node: any): void
  (e: 'move-enter', node: any): void
  (e: 'move-select', node: any): void
  (e: 'move-breadcrumb', index: number): void
  (e: 'share-toggle', node: any): void
  (e: 'share-enter', node: any): void
  (e: 'share-select', node: any): void
  (e: 'share-breadcrumb', index: number): void
  (e: 'save-toggle', node: any): void
  (e: 'save-enter', node: any): void
  (e: 'save-select', node: any): void
  (e: 'save-breadcrumb', index: number): void
}>()
</script>

<template>
  <Teleport to="body">
    <transition name="picker-fade">
      <div v-if="open" class="fixed inset-0 z-[90] flex items-center justify-center">
        <div class="absolute inset-0 bg-black/30 backdrop-blur-[1px]" @click="emit('close')"></div>
        <div class="relative z-10 w-[360px] max-w-[92vw] pointer-events-auto">
          <div class="rounded-2xl border border-neon-blue/40 bg-gradient-to-br from-cyber-black/95 via-cyber-dark/90 to-cyber-black/90 shadow-[0_15px_45px_rgba(0,255,255,0.18)] overflow-hidden">
            <div class="flex items-center justify-between px-4 py-3 border-b border-white/5">
              <div class="text-sm font-semibold text-cyber-text-bright">{{ title }}</div>
              <button class="text-cyber-text/70 hover:text-neon-pink transition" @click="emit('close')">
                <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M6 18 18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div class="p-4 space-y-3 bg-cyber-black/60">
              <template v-if="mode === 'move'">
                <FileBrowser
                  :flat-nodes="move.flatNodes"
                  :loading="move.loading"
                  :root-label="rootLabel"
                  :path="move.path"
                  :selected="move.selected"
                  :pending-ids="move.pendingIds"
                  @toggle="emit('move-toggle', $event)"
                  @enter="emit('move-enter', $event)"
                  @select="emit('move-select', $event)"
                  @breadcrumb="emit('move-breadcrumb', $event)"
                />
              </template>
              <template v-else-if="mode === 'share'">
                <FileBrowser
                  :flat-nodes="share.flatNodes"
                  :loading="share.loading"
                  :root-label="rootLabel"
                  :path="share.path"
                  :selected="share.selected"
                  :pending-ids="share.pendingIds"
                  :allow-files="share.allowFiles !== false"
                  @toggle="emit('share-toggle', $event)"
                  @enter="emit('share-enter', $event)"
                  @select="emit('share-select', $event)"
                  @breadcrumb="emit('share-breadcrumb', $event)"
                />
                <div class="text-[11px] text-cyber-text/60 truncate" v-if="share.path?.length">
                  已选路径：{{ share.path.map(p => p.name).filter(Boolean).join('/') || rootLabel }}
                </div>
              </template>
              <template v-else-if="mode === 'save'">
                <FileBrowser
                  :flat-nodes="save.flatNodes"
                  :loading="save.loading"
                  :root-label="rootLabel"
                  :path="save.path"
                  :selected="save.selected"
                  :pending-ids="save.pendingIds"
                  @toggle="emit('save-toggle', $event)"
                  @enter="emit('save-enter', $event)"
                  @select="emit('save-select', $event)"
                  @breadcrumb="emit('save-breadcrumb', $event)"
                />
              </template>
              <div v-else class="text-xs text-cyber-text/60">请选择操作后再打开选择器</div>
            </div>
            <div class="px-4 py-3 border-t border-white/5 bg-cyber-black/80 flex items-center justify-end gap-2">
              <button @click="emit('close')" class="px-3 py-2 rounded-lg border border-cyber-light/25 text-sm text-cyber-text hover:border-neon-pink/50 hover:text-neon-pink transition">
                取消
              </button>
              <button
                @click="emit('confirm')"
                class="px-4 py-2 rounded-lg bg-neon-blue text-cyber-black font-semibold hover:shadow-[0_0_16px_rgba(91,231,255,0.5)] transition"
              >
                {{ confirmText }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </transition>
  </Teleport>
</template>
