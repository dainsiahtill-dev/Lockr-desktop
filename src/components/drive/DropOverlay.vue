<script setup lang="ts">
import { Upload } from 'lucide-vue-next'

defineProps<{
  show: boolean
}>()
</script>

<template>
  <transition name="drop-fade">
    <div
      v-if="show"
      class="pointer-events-none absolute inset-0 z-50 flex items-center justify-center"
    >
      <div class="relative w-[420px] h-[260px] rounded-3xl border border-neon-blue/60 bg-cyber-black/70 backdrop-blur-xl shadow-[0_0_50px_rgba(91,231,255,0.35)] overflow-hidden drop-overlay">
        <div class="absolute inset-0 bg-gradient-to-br from-neon-blue/20 via-neon-pink/15 to-neon-green/20 animate-ribbon opacity-80"></div>
        <div class="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(91,231,255,0.25),transparent_40%),radial-gradient(circle_at_80%_30%,rgba(255,0,153,0.2),transparent_35%),radial-gradient(circle_at_50%_80%,rgba(106,245,194,0.2),transparent_40%)]"></div>
        <div class="absolute inset-0 border border-white/10 rounded-3xl animate-pulse-slow"></div>
        <div class="relative z-10 flex flex-col items-center justify-center h-full gap-4 text-center px-6">
          <div class="p-4 rounded-full bg-white/10 border border-neon-blue/50 shadow-[0_0_30px_rgba(91,231,255,0.5)]">
            <Upload :size="40" class="text-neon-blue drop-shadow-[0_0_10px_rgba(91,231,255,0.8)]" />
          </div>
          <div class="text-xl font-bold text-cyber-text-bright tracking-wide">释放即可上传</div>
          <div class="text-sm text-cyber-text/70">支持拖拽多个文件，自动秒传/续传</div>
        </div>
      </div>
    </div>
  </transition>
</template>
