<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { Minus, Square, Copy, X } from 'lucide-vue-next'
import { appWindow } from '../../platform'

const isMaximized = ref(false)

const minimize = () => appWindow.minimize()
const closeApp = () => appWindow.close()
const toggleMaximize = () => appWindow.maximize()

const updateState = (max: boolean) => { isMaximized.value = max }

onMounted(async () => {
  isMaximized.value = await appWindow.isMaximized()
  appWindow.onMaximized(() => updateState(true))
  appWindow.onRestored(() => updateState(false))
})
</script>

<template>
  <div class="flex items-center h-full no-drag z-50">
    
    <button
      @click="minimize"
      class="h-full w-12 flex items-center justify-center text-cyber-text/70 hover:bg-cyber-light/40 hover:text-neon-blue transition-colors focus:outline-none"
      title="Minimize"
    >
      <Minus size="16" />
    </button>

    <button
      @click="toggleMaximize"
      class="h-full w-12 flex items-center justify-center text-cyber-text/70 hover:bg-cyber-light/40 hover:text-neon-blue transition-colors focus:outline-none"
      :title="isMaximized ? 'Restore' : 'Maximize'"
    >
      <Copy v-if="isMaximized" size="14" />
      <Square v-else size="14" />
    </button>

    <button
      @click="closeApp"
      class="h-full w-12 flex items-center justify-center text-cyber-text/70 hover:bg-red-600/80 hover:text-white transition-colors focus:outline-none"
      title="Close"
    >
      <X size="18" />
    </button>

  </div>
</template>

<style scoped>
/* 必须加上这个，因为父级会是 drag-region */
.no-drag {
  -webkit-app-region: no-drag;
}
</style>
