<script setup lang="ts">
import { computed } from 'vue'
import { X, Search } from 'lucide-vue-next'

const props = defineProps<{
  open: boolean
  query: string
  loading: boolean
  error: string
  result: { id?: string, email?: string, phone?: string, name?: string, nickname?: string, username?: string } | null
}>()

const emit = defineEmits<{
  (e: 'update:open', val: boolean): void
  (e: 'update:query', val: string): void
  (e: 'search'): void
  (e: 'confirm'): void
}>()

const displayName = computed(() => {
  const r = props.result
  if (!r) return ''
  return r.name || r.nickname || r.username || r.email || r.phone || r.id || ''
})

const close = () => emit('update:open', false)
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4" @click.self="close">
      <div class="w-full max-w-lg rounded-2xl border border-neon-blue/40 bg-gradient-to-br from-cyber-black/90 via-cyber-dark/90 to-cyber-black/90 shadow-[0_25px_80px_rgba(0,255,255,0.15)] p-5 space-y-4">
        <div class="flex items-center justify-between">
          <div class="text-lg font-bold text-cyber-text-bright">查找成员</div>
          <button @click="close" class="px-2 py-1 rounded-lg border border-cyber-light/25 text-cyber-text hover:text-neon-pink hover:border-neon-pink/50 transition">
            <X size="16" />
          </button>
        </div>
        <div class="space-y-2">
          <label class="text-xs text-cyber-text/60">输入账号/邮箱/手机号</label>
          <div class="flex items-center gap-2">
            <input
              :value="query"
              @input="emit('update:query', ($event.target as HTMLInputElement).value)"
              class="flex-1 px-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm text-cyber-text-bright focus:border-neon-blue focus:shadow-neon-blue-inset outline-none"
              placeholder="user@example.com 或手机号"
              autocomplete="off"
            />
            <button
              @click="emit('search')"
              :disabled="loading"
              class="px-4 py-2 rounded-lg bg-neon-blue text-cyber-black text-sm font-semibold hover:shadow-[0_0_12px_rgba(91,231,255,0.6)] transition disabled:opacity-60 flex items-center gap-1"
            >
              <Search size="14" /> <span>{{ loading ? '查询中...' : '查询' }}</span>
            </button>
          </div>
          <div v-if="error" class="text-sm text-neon-pink">{{ error }}</div>
        </div>

        <div class="rounded-xl border border-cyber-light/15 bg-white/5 p-3 space-y-2 min-h-[90px]">
          <div class="text-xs text-cyber-text/60">查询结果</div>
          <div v-if="!result" class="text-sm text-cyber-text/60">暂无结果</div>
          <div v-else class="flex items-center justify-between">
            <div class="min-w-0">
              <div class="text-sm font-semibold text-cyber-text-bright truncate">{{ displayName }}</div>
              <div class="text-xs text-cyber-text/60 truncate">
                {{ result.email || result.phone || result.username || result.id }}
              </div>
            </div>
            <button
              class="px-3 py-1.5 rounded-lg border border-neon-blue/40 bg-neon-blue/10 text-sm text-neon-blue hover:bg-neon-blue/20 transition"
              @click="emit('confirm')"
            >
              添加
            </button>
          </div>
        </div>

        <div class="flex justify-end">
          <button @click="close" class="px-3 py-2 rounded-lg border border-cyber-light/30 text-sm text-cyber-text hover:border-neon-pink/50 hover:text-neon-pink transition">
            关闭
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
