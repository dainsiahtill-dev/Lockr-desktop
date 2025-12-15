<script setup lang="ts">
defineProps<{
  title?: string
  description?: string
}>()
</script>

<template>
  <div
    class="rounded-xl border border-cyber-light/15 bg-cyber-black/60 py-12 px-6 flex flex-col items-center justify-center gap-3 text-cyber-text/70 shadow-aurora-card h-full"
  >
    <slot name="icon">
      <div class="text-2xl">✨</div>
    </slot>
    <div class="text-lg font-semibold text-cyber-text-bright">{{ title || '这里还空空如也' }}</div>
    <p class="text-sm text-center max-w-md">{{ description || '尝试切换视图、调整过滤条件，或者上传文件、新建文件夹，让你的云盘充满活力。' }}</p>
  </div>
</template>
