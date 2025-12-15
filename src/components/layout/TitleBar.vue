<script setup lang="ts">
import WindowControls from './WindowControls.vue'
</script>

<template>
  <div
    class="h-8 w-full bg-gradient-to-r from-cyber-black/90 via-cyber-dark/80 to-cyber-black/90 border-b border-neon-blue/20 flex items-center justify-between select-none drag-region z-50 relative overflow-hidden px-4 shadow-[0_8px_30px_rgba(0,0,0,0.45)]"
  >
    <div class="pointer-events-none absolute inset-0 bg-aurora-ribbon opacity-30 mix-blend-screen"></div>
    <div class="pointer-events-none absolute inset-0 bg-aurora-mesh opacity-25"></div>
    <div class="pointer-events-none absolute inset-x-4 bottom-0 h-[2px] bg-gradient-to-r from-neon-blue/30 via-neon-pink/30 to-neon-green/30 blur-sm"></div>
    <div class="flex items-center space-x-2 uppercase tracking-[0.25em] text-[11px] text-cyber-text/70">
      <span class="w-1.5 h-1.5 rounded-full bg-neon-blue shadow-[0_0_8px_rgba(91,231,255,0.8)]"></span>
      <div class="flex items-center gap-3">
        <span class="font-bold text-cyber-text-bright">Lockr</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] tracking-[0.18em] border border-cyber-light/30 text-cyber-text/70 bg-white/5">云端·安全</span>
      </div>
    </div>
    <WindowControls class="relative z-10" />
  </div>
</template>

<style scoped>
.drag-region {
  -webkit-app-region: drag;
}
</style>
