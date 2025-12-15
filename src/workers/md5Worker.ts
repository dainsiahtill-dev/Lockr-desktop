// Web Worker for computing MD5 without blocking the UI thread
import SparkMD5 from 'spark-md5'

self.onmessage = async (e: MessageEvent) => {
  const payload = e.data as { file?: File, chunkSize?: number }
  const file = payload?.file
  const chunkSize = payload?.chunkSize || 4 * 1024 * 1024
  if (!file) {
    self.postMessage({ type: 'md5-error', error: 'file missing' })
    return
  }

  try {
    const spark = new SparkMD5.ArrayBuffer()
    let offset = 0
    let lastTick = Date.now()

    while (offset < file.size) {
      const slice = file.slice(offset, Math.min(offset + chunkSize, file.size))
      const buf = await slice.arrayBuffer()
      spark.append(buf)
      offset += chunkSize

      // throttle progress events for responsiveness
      const now = Date.now()
      if (now - lastTick > 120) {
        const progress = file.size > 0 ? Math.min(100, Math.round((offset / file.size) * 100)) : 100
        self.postMessage({ type: 'md5-progress', progress })
        lastTick = now
      }
    }

    const hash = spark.end()
    self.postMessage({ type: 'md5-result', hash })
  } catch (err: any) {
    self.postMessage({ type: 'md5-error', error: err?.message || 'md5 failed' })
  }
}
