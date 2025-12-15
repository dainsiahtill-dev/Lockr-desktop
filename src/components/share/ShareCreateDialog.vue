<script setup lang="ts">
import { computed } from 'vue'
import { X } from 'lucide-vue-next'
import type { ShareAccess, ShareVisibility } from '../../stores/shareStore'

type ShareForm = {
  fileIds: string
  access: ShareAccess
  visibility: ShareVisibility
  allowReshare: boolean
  password: string
  expiresAt: string
}

const props = defineProps<{
  open: boolean
  form: ShareForm
  selectedPath: string
  members: { id: string, name?: string, email?: string, phone?: string, nickname?: string, username?: string }[]
  error: string
  loading: boolean
}>()

const emit = defineEmits<{
  (e: 'update:open', val: boolean): void
  (e: 'update:form', val: ShareForm): void
  (e: 'open-file-picker'): void
  (e: 'open-member-search'): void
  (e: 'remove-member', id: string): void
  (e: 'submit'): void
}>()

const close = () => emit('update:open', false)
const updateField = <K extends keyof ShareForm>(key: K, val: ShareForm[K]) => {
  emit('update:form', { ...props.form, [key]: val })
}
const displayMemberName = (m: any) => m?.name || m?.nickname || m?.username || m?.email || m?.phone || m?.id
const selectedPathText = computed(() => props.selectedPath || '')
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4" @click.self="close">
      <div class="w-full max-w-lg rounded-2xl border border-neon-blue/40 bg-gradient-to-br from-cyber-black/90 via-cyber-dark/90 to-cyber-black/90 shadow-[0_25px_80px_rgba(0,255,255,0.15)] p-5 space-y-4">
        <div class="flex items-center justify-between">
          <div class="text-lg font-bold text-cyber-text-bright">新建分享</div>
          <button @click="close" class="px-2 py-1 rounded-lg border border-cyber-light/25 text-cyber-text hover:text-neon-pink hover:border-neon-pink/50 transition">
            <X size="16" />
          </button>
        </div>
        <div class="space-y-3">
          <div>
            <label class="text-xs text-cyber-text/60">文件 ID（逗号/空格分隔）</label>
            <div class="mt-1 flex items-center gap-2">
              <input
                :value="form?.fileIds"
                @input="updateField('fileIds', ($event.target as HTMLInputElement).value)"
                class="flex-1 px-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm text-cyber-text-bright focus:border-neon-blue focus:shadow-neon-blue-inset outline-none"
                placeholder="例如：id1,id2"
              />
              <button
                @click="$emit('open-file-picker')"
                class="px-3 py-2 rounded-lg border border-neon-blue/50 bg-neon-blue/10 text-xs text-neon-blue hover:bg-neon-blue/20 transition"
              >
                浏览
              </button>
            </div>
            <div v-if="selectedPathText" class="mt-1 text-xs text-cyber-text/60 truncate">已选择：{{ selectedPathText }}</div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-cyber-text/60">访问权限</label>
              <select
                :value="form?.access"
                class="w-full mt-1 neon-select px-3 py-2 rounded-lg border border-cyber-light/25 bg-cyber-black/70 text-sm"
                @change="updateField('access', ($event.target as HTMLSelectElement).value as ShareAccess)"
              >
                <option value="view">查看</option>
                <option value="download">下载</option>
                <option value="edit">编辑</option>
              </select>
            </div>
            <div>
              <label class="text-xs text-cyber-text/60">可见性</label>
              <select
                :value="form?.visibility"
                class="w-full mt-1 neon-select px-3 py-2 rounded-lg border border-cyber-light/25 bg-cyber-black/70 text-sm"
                @change="updateField('visibility', ($event.target as HTMLSelectElement).value as ShareVisibility)"
              >
                <option value="link">链接</option>
                <option value="internal">内部</option>
              </select>
            </div>
          </div>
          <div v-if="form?.visibility === 'internal'" class="space-y-2">
            <div class="flex items-center justify-between">
              <div class="text-xs text-cyber-text/60">指定成员</div>
              <button
                @click="$emit('open-member-search')"
                class="px-3 py-1.5 rounded-lg border border-neon-blue/40 bg-neon-blue/10 text-xs text-neon-blue hover:bg-neon-blue/20 transition"
              >
                查找成员
              </button>
            </div>
            <div v-if="!members?.length" class="text-xs text-cyber-text/60">未添加成员（留空则内部登录可见）</div>
            <div v-else class="flex flex-wrap gap-2">
              <span
                v-for="m in members"
                :key="m.id"
                class="px-2 py-1 rounded-full bg-neon-blue/10 border border-neon-blue/40 text-[12px] text-neon-blue flex items-center gap-1"
              >
                {{ displayMemberName(m) }}
                <button @click="$emit('remove-member', m.id)" class="text-neon-pink hover:text-neon-pink/80 text-[12px]">×</button>
              </span>
            </div>
          </div>
          <div class="flex items-center gap-2 text-sm text-cyber-text">
            <input
              id="allow-reshare"
              type="checkbox"
              class="accent-neon-blue w-4 h-4"
              :checked="form?.allowReshare"
              @change="updateField('allowReshare', ($event.target as HTMLInputElement).checked)"
            />
            <label for="allow-reshare">允许再次转发</label>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-cyber-text/60">访问密码（可选）</label>
              <input
                :value="form?.password"
                @input="updateField('password', ($event.target as HTMLInputElement).value)"
                class="w-full mt-1 px-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm text-cyber-text-bright focus:border-neon-blue focus:shadow-neon-blue-inset outline-none"
                placeholder="留空则不设置"
              />
            </div>
            <div>
              <label class="text-xs text-cyber-text/60">过期时间（可选）</label>
              <input
                :value="form?.expiresAt"
                type="datetime-local"
                @input="updateField('expiresAt', ($event.target as HTMLInputElement).value)"
                class="w-full mt-1 px-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm text-cyber-text-bright focus:border-neon-blue focus:shadow-neon-blue-inset outline-none"
              />
            </div>
          </div>
          <div v-if="error" class="text-sm text-neon-pink">{{ error }}</div>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button @click="close" class="px-3 py-2 rounded-lg border border-cyber-light/30 text-sm text-cyber-text hover:border-neon-pink/50 hover:text-neon-pink transition">
            取消
          </button>
          <button
            @click="$emit('submit')"
            :disabled="loading"
            class="px-4 py-2 rounded-lg bg-neon-blue text-cyber-black font-semibold hover:shadow-[0_0_16px_rgba(91,231,255,0.5)] transition disabled:opacity-60"
          >
            创建
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
