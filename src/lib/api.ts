const defaultBase = import.meta.env.VITE_API_BASE || 'http://localhost:5478'
let currentBaseURL = (() => {
  try {
    return localStorage.getItem('aurora_base_url') || defaultBase
  } catch (_) {
    return defaultBase
  }
})()

export const getBaseURL = () => currentBaseURL
export const setBaseURL = (url: string) => {
  currentBaseURL = (url || defaultBase).replace(/\/$/, '')
  try {
    localStorage.setItem('aurora_base_url', currentBaseURL)
  } catch (_) {}
}
export const resetBaseURL = () => setBaseURL(defaultBase)

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS'

export interface ApiError extends Error {
  status?: number
  code?: string
  requestId?: string
}

let handlingUnauthorized = false
const triggerUnauthorizedLogout = async () => {
  if (handlingUnauthorized) return
  handlingUnauthorized = true
  try {
    const module = await import('../stores/authStore')
    const auth = module.useAuthStore()
    auth.forceLogout()
  } catch (_) {
    // ignore — store might not be initialized yet
  } finally {
    setTimeout(() => { handlingUnauthorized = false }, 0)
  }
}

export async function api<T = any>(path: string, options: { method?: HttpMethod, body?: any, token?: string, headers?: Record<string, string> } = {}): Promise<T> {
  const { method = 'GET', body, token, headers = {} } = options
  const finalHeaders: Record<string, string> = { ...headers }

  let payload: BodyInit | undefined
  if (body && !(body instanceof FormData)) {
    payload = JSON.stringify(body)
    finalHeaders['Content-Type'] = 'application/json'
  } else if (body) {
    payload = body
  }

  if (token) {
    finalHeaders['Authorization'] = `Bearer ${token}`
  }

  let res: Response
  try {
    res = await fetch(`${getBaseURL()}${path}`, {
      method,
      headers: finalHeaders,
      body: payload
    })
  } catch (e) {
    const error: ApiError = new Error('无法连接服务器，请检查网络或服务器地址')
    error.status = 0
    throw error
  }

  if (!res.ok) {
    let message = res.statusText || '请求失败'
    let errObj: any = null
    try {
      errObj = await res.json()
      message = errObj?.message || message
    } catch (_) {
      try {
        const txt = await res.text()
        if (txt) message = txt
      } catch (_) {}
    }
    if (res.status === 401) {
      await triggerUnauthorizedLogout()
      message = '登录状态已失效，请重新登录'
    }
    const error: ApiError = new Error(message || '请求失败')
    error.status = res.status
    if (errObj && typeof errObj === 'object') {
      if (typeof errObj.code === 'string') error.code = errObj.code
      if (typeof errObj.requestId === 'string') error.requestId = errObj.requestId
    }
    throw error
  }

  const contentType = res.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    return res.json() as Promise<T>
  }
  return res.text() as T
}
