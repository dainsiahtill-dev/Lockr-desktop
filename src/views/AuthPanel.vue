<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useAuthStore } from '../stores/authStore'
import { Loader2, ShieldCheck, Sparkles } from 'lucide-vue-next'

const auth = useAuthStore()
const mode = ref<'login' | 'register'>('login')
const email = ref('')
const username = ref('')
const password = ref('')
const error = ref('')
const remember = ref(false)

const title = computed(() => mode.value === 'login' ? '欢迎回来' : '注册新账号')
const subtitle = computed(() => mode.value === 'login'
  ? '输入凭证登录，恢复上次的工作现场。'
  : '创建云端身份，立即拥有极速上传体验。')
const switchLabel = computed(() => mode.value === 'login' ? '还没有账号？前往注册' : '已有账号？返回登录')
const submitLabel = computed(() => mode.value === 'login' ? '立即登录' : '注册并登录')

const features = [
  { title: '极速上传', desc: '分片与断点续传，掉线自动恢复。' },
  { title: '加密传输', desc: '全程加密链路，令牌隔离更安心。' },
  { title: '智能同步', desc: '多端实时推送，文件变化即时可见。' },
]

onMounted(() => {
  try {
    const saved = localStorage.getItem('aurora_saved_login')
    if (saved) {
      const parsed = JSON.parse(saved)
      email.value = parsed.email || ''
      remember.value = !!parsed.email
    }
  } catch (_) {}
})

const switchMode = () => {
  mode.value = mode.value === 'login' ? 'register' : 'login'
  error.value = ''
}

const submit = async () => {
  error.value = ''
  try {
    if (mode.value === 'login') {
      await auth.login(email.value, password.value)
      if (remember.value) {
        localStorage.setItem('aurora_saved_login', JSON.stringify({ email: email.value }))
      } else {
        localStorage.removeItem('aurora_saved_login')
      }
    } else {
      await auth.register(email.value, password.value, username.value || undefined)
      if (remember.value) {
        localStorage.setItem('aurora_saved_login', JSON.stringify({ email: email.value }))
      } else {
        localStorage.removeItem('aurora_saved_login')
      }
    }
  } catch (e: any) {
    error.value = e?.message || '请求失败，请稍后重试'
  }
}
</script>

<template>
  <div class="relative w-full h-full flex items-center justify-center px-6 py-10">
    <div class="pointer-events-none absolute inset-[-20%] bg-aurora-ribbon blur-3xl opacity-50"></div>
    <div class="pointer-events-none absolute inset-0 bg-aurora-mesh opacity-40"></div>
    <div class="pointer-events-none absolute inset-0 aurora-particles"></div>

    <div class="relative w-full max-w-5xl grid md:grid-cols-5 gap-6">
      <div class="md:col-span-2 p-6 rounded-2xl border border-neon-blue/25 bg-cyber-dark/70 shadow-aurora-card backdrop-blur-xl space-y-4">
        <div class="flex items-center gap-3">
          <div class="w-11 h-11 rounded-2xl bg-neon-blue/15 border border-neon-blue/40 flex items-center justify-center shadow-[0_0_22px_rgba(91,231,255,0.4)]">
            <Sparkles class="text-neon-blue" size="22" />
          </div>
          <div>
            <div class="text-xs uppercase tracking-[0.28em] text-cyber-text/60">Lockr</div>
            <div class="text-xl font-bold text-cyber-text-bright">全息云端 · 极速同步</div>
          </div>
        </div>
        <p class="text-sm text-cyber-text/70 leading-relaxed">
          使用 JetBrains Mono 的赛博界面，专为大文件传输设计。保持登录以自动续传未完成的任务。
        </p>
        <div class="space-y-3">
          <div v-for="feature in features" :key="feature.title" class="flex items-start gap-3 p-3 rounded-xl border border-cyber-light/20 bg-white/5">
            <ShieldCheck class="text-neon-blue mt-0.5" size="18" />
            <div>
              <div class="text-sm font-semibold text-cyber-text-bright">{{ feature.title }}</div>
              <div class="text-xs text-cyber-text/60">{{ feature.desc }}</div>
            </div>
          </div>
        </div>
      </div>

      <div class="md:col-span-3 p-8 rounded-2xl border border-cyber-light/20 bg-cyber-dark/80 backdrop-blur-xl shadow-aurora-card">
        <div class="flex items-center justify-between mb-6">
          <div>
            <div class="text-xs uppercase tracking-[0.3em] text-cyber-text/60">Access Portal</div>
            <div class="text-2xl font-bold text-cyber-text-bright mt-1">{{ title }}</div>
            <div class="text-sm text-cyber-text/60 mt-1">{{ subtitle }}</div>
          </div>
          <button
            class="text-xs px-3 py-1 rounded-full border border-cyber-light/30 bg-white/5 hover:bg-white/10 transition"
            @click="switchMode"
          >
            {{ switchLabel }}
          </button>
        </div>

        <div class="space-y-4">
          <div>
            <label class="text-[11px] text-cyber-text/60 uppercase">Email / 用户名</label>
            <input v-model="email" type="email" class="w-full mt-1 px-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm focus:border-neon-blue focus:shadow-neon-blue-inset outline-none" placeholder="you@example.com" />
          </div>

          <div v-if="mode === 'register'">
            <label class="text-[11px] text-cyber-text/60 uppercase">昵称（可选）</label>
            <input v-model="username" type="text" class="w-full mt-1 px-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm focus:border-neon-blue focus:shadow-neon-blue-inset outline-none" placeholder="保持唯一或留空" />
          </div>

          <div>
            <label class="text-[11px] text-cyber-text/60 uppercase">Password</label>
            <input v-model="password" type="password" class="w-full mt-1 px-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm focus:border-neon-blue focus:shadow-neon-blue-inset outline-none" placeholder="******" />
          </div>

          <label class="flex items-center gap-2 text-xs text-cyber-text/70 select-none cursor-pointer">
            <input type="checkbox" v-model="remember" class="accent-neon-blue w-4 h-4 rounded border-cyber-light/40 bg-cyber-black/70" />
            记住邮箱（不保存密码）
          </label>

          <div v-if="error" class="text-xs text-neon-pink">{{ error }}</div>

          <button
            @click="submit"
            class="w-full mt-2 py-3 rounded-lg bg-neon-blue text-cyber-black font-bold flex items-center justify-center gap-2 hover:shadow-[0_0_14px_rgba(91,231,255,0.6)] transition disabled:opacity-70"
            :disabled="auth.loading"
          >
            <Loader2 v-if="auth.loading" class="animate-spin" size="16" />
            <span>{{ submitLabel }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
