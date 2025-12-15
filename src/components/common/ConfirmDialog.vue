<script setup lang="ts">
defineProps<{
  show: boolean
  title: string
  message: string
  confirmText?: string
  cancelText?: string
  confirmStyle?: string
  cancelStyle?: string
}>()

const emit = defineEmits<{
  (e: 'confirm'): void
  (e: 'cancel'): void
}>()
</script>

<template>
  <Teleport to="body">
    <div v-if="show" class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4" @click.self="emit('cancel')">
      <div class="w-[360px] rounded-xl border border-neon-blue/40 bg-cyber-dark/90 p-5 shadow-aurora-card space-y-3">
        <div class="text-lg font-bold text-cyber-text-bright">{{ title }}</div>
        <div class="text-sm text-cyber-text">{{ message }}</div>
        <div class="flex justify-end gap-2">
          <button
            @click="emit('cancel')"
            class="px-3 py-2 rounded-lg border border-cyber-light/30 text-sm text-cyber-text hover:border-neon-pink/50 hover:text-neon-pink transition"
            :class="cancelStyle"
          >
            {{ cancelText || '取消' }}
          </button>
          <button
            @click="emit('confirm')"
            class="px-3 py-2 rounded-lg bg-neon-blue text-cyber-black text-sm font-bold hover:shadow-[0_0_12px_rgba(91,231,255,0.6)] transition"
            :class="confirmStyle"
          >
            {{ confirmText || '确认' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
