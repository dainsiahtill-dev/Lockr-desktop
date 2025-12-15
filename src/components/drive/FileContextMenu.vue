<script setup lang="ts">
import { Info, Pencil, FolderUp, Star, Download, Trash2, CornerUpLeft, Eye } from 'lucide-vue-next'
import type { DriveItem } from '../../stores/driveStore'

const props = defineProps<{
  show: boolean
  x: number
  y: number
  item: DriveItem | null
  isFavorited: boolean
  isTrashView: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'rename', item: DriveItem): void
  (e: 'props', item: DriveItem): void
  (e: 'move', item: DriveItem): void
  (e: 'preview', item: DriveItem): void
  (e: 'toggleFavorite', item: DriveItem): void
  (e: 'download', item: DriveItem): void
  (e: 'delete', item: DriveItem): void
  (e: 'restore', item: DriveItem): void
  (e: 'purge', item: DriveItem): void
  (e: 'upload'): void
  (e: 'createFolder'): void
  (e: 'refresh'): void
}>()

const isPreviewable = (item: DriveItem | null) => {
  if (!item || item.type !== 'file') return false
  const mime = (item.mimeType || '').toLowerCase()
  const name = item.name.toLowerCase()
  const isImage = mime.startsWith('image/') || /\.(png|jpe?g|gif|bmp|webp|svg)$/i.test(name)
  const isDoc = mime.includes('word') || /\.(docx?|doc)$/i.test(name)
  const isSheet = mime.includes('spreadsheet') || mime.includes('excel') || mime.includes('csv') || /\.(xlsx?|xls|csv)$/i.test(name)
  const isText = mime.startsWith('text/') || /\.(txt|log|md|mdx|json|csv|yml|yaml|ini|conf)$/i.test(name)
  return isImage || isDoc || isSheet || isText
}

const handle = (action: string) => {
  if (!props.item) return
  switch (action) {
    case 'rename': emit('rename', props.item); break
    case 'props': emit('props', props.item); break
    case 'move': emit('move', props.item); break
    case 'preview': emit('preview', props.item); break
    case 'favorite': emit('toggleFavorite', props.item); break
    case 'download': emit('download', props.item); break
    case 'delete': emit('delete', props.item); break
    case 'restore': emit('restore', props.item); break
    case 'purge': emit('purge', props.item); break
  }
}

const handleBlank = (action: 'upload' | 'create' | 'refresh') => {
  if (action === 'upload') emit('upload')
  else if (action === 'create') emit('createFolder')
  else emit('refresh')
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="show"
      class="fixed z-50 min-w-[220px] py-2 rounded-xl border border-neon-blue/30 bg-gradient-to-br from-cyber-black/95 via-cyber-dark/90 to-cyber-black/90 shadow-[0_20px_60px_rgba(0,255,255,0.12)] backdrop-blur-xl overflow-hidden"
      :style="{ top: y + 'px', left: x + 'px', transform: 'translate3d(0,0,0)' }"
      @click.stop
      >
        <div class="px-3 py-1 text-[11px] uppercase tracking-[0.2em] text-cyber-text/50 border-b border-cyber-light/10">
        快捷操作
      </div>

      <template v-if="item">
        <button class="w-full px-3 py-2 text-left text-sm hover:bg-white/5 hover:text-neon-blue flex items-center gap-2 transition" @click="handle('rename')">
          <Pencil :size="14" /> ???
        </button>
        <button class="w-full px-3 py-2 text-left text-sm hover:bg-white/5 hover:text-neon-blue flex items-center gap-2 transition" @click="handle('props')">
          <Info :size="14" /> ??
        </button>
        <button class="w-full px-3 py-2 text-left text-sm hover:bg-white/5 hover:text-neon-blue flex items-center gap-2 transition" @click="handle('move')">
          <FolderUp :size="14" /> ???...
        </button>
        <button
          v-if="isPreviewable(item) && !isTrashView"
          class="w-full px-3 py-2 text-left text-sm hover:bg-white/5 hover:text-neon-blue flex items-center gap-2 transition"
          @click="handle('preview')"
        >
          <Eye :size="14" /> ??
        </button>
        <button class="w-full px-3 py-2 text-left text-sm hover:bg-white/5 hover:text-neon-blue flex items-center gap-2 transition" @click="handle('favorite')">
          <Star :size="14" :fill="isFavorited ? 'currentColor' : 'none'" /> {{ isFavorited ? '????' : '??' }}
        </button>
        <button
          v-if="!isTrashView"
          class="w-full px-3 py-2 text-left text-sm hover:bg-white/5 hover:text-neon-green flex items-center gap-2 transition"
          @click="handle('download')"
        >
          <Download :size="14" /> ??
        </button>
        <button
          v-if="!isTrashView"
          class="w-full px-3 py-2 text-left text-sm hover:bg-neon-pink/10 text-neon-pink flex items-center gap-2 transition"
          @click="handle('delete')"
        >
          <Trash2 :size="14" /> ?????????
        </button>
        <button
          v-else
          class="w-full px-3 py-2 text-left text-sm hover:bg-neon-blue/10 text-neon-green flex items-center gap-2 transition"
          @click="handle('restore')"
        >
          <CornerUpLeft :size="14" /> ??
        </button>
        <button
          v-if="isTrashView"
          class="w-full px-3 py-2 text-left text-sm hover:bg-neon-pink/20 text-neon-pink"
          @click="handle('purge')"
        >
          <Trash2 :size="14" /> ????
        </button>
      </template>

      <template v-else>
        <button class="w-full px-3 py-2 text-left text-sm hover:bg-white/5 hover:text-neon-blue flex items-center gap-2 transition" @click="handleBlank('upload')">
          <Download :size="14" /> 上传文件
        </button>
        <button class="w-full px-3 py-2 text-left text-sm hover:bg-white/5 hover:text-neon-green flex items-center gap-2 transition" @click="handleBlank('create')">
          <FolderUp :size="14" /> 新建文件夹
        </button>
        <button class="w-full px-3 py-2 text-left text-sm hover:bg-white/5 hover:text-neon-blue flex items-center gap-2 transition" @click="handleBlank('refresh')">
          <CornerUpLeft :size="14" /> 刷新
        </button>
      </template>
    </div>
  </Teleport>
</template>
