declare module 'docx-preview' {
  export function renderAsync(
    file: Blob | ArrayBuffer,
    container: HTMLElement,
    options?: Record<string, any>
  ): Promise<void>
}
