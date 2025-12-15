# Lockr 桌面端

基于 Vue 3 + Vite + Electron 的跨平台云盘客户端，支持秒传/断点续传、在线预览、分享链接、离线下载等能力，并内置端到端加密选项。

## 功能特性
- **登录/注册 + 服务器配置**：首次启动可设置后端 API Base URL（或恢复默认），支持邮箱/用户名登录与注册。
- **文件管理**：网盘/分享/收藏/回收站视图；新建文件夹、重命名、移动、收藏、删除/还原、彻底删除。
- **上传下载**：Tus 断点续传、暂停/恢复、上传/下载历史记录；支持秒传（MD5），下载可分片/续传。
- **预览**：图片、Docx、表格 (xlsx/csv)、文本即时预览。
- **分享**：创建/管理分享链接，设置访问/可见性/转发权限、密码、过期时间，查看访问日志；支持 lockr:// deep link（兼容 aurora://）、下载/转存。
- **离线下载**：创建离线任务并保存到指定目录。
- **WebSocket 实时同步**：配额更新、上传完成、离线任务等事件推送。
- **端到端加密开关**：在设置面板可配置加密算法/IV/KeyPackage 等标识，与后端对齐。
- **桌面增强**：自定义标题栏、窗口控制按钮状态同步、拖拽阻止默认打开文件、Electron IPC 封装的本地/SFTP 文件操作。

## 技术栈
- **前端**：Vue 3 + Vite、TypeScript、Pinia、PrimeVue、Tailwind（定制霓虹主题）、Lucide 图标。
- **桌面**：Electron (主进程/预加载)、vite-plugin-electron。
- **传输/协议**：Tus 1.0.0 断点续传、WebSocket 实时事件。

## 快速开始
1. 安装依赖（推荐 Node 18+）：  
   ```bash
   npm install
   ```
2. 开发调试（启动 Vite + Electron）：  
   ```bash
   npm run dev
   ```
3. Web 构建（仅前端）：  
   ```bash
   npm run build
   ```
4. 打包桌面应用：  
   ```bash
   npm run electron:build
   ```

> 可通过环境变量 `VITE_API_BASE` 设定默认后端地址（默认 `http://localhost:5478`）。

## 目录速览
- `src/` 前端代码
  - `main.ts` / `App.vue` 入口与布局
  - `views/DriveView.vue` 网盘主界面
  - `components/drive/*` 文件操作、分享、历史记录组件
  - `components/layout/*` 标题栏、侧边栏、窗口控制
  - `stores/*` Pinia 状态（认证、网盘、分享、设置、WebSocket、UI）
  - `lib/api.ts` / `lib/endpoints.ts` API 封装与基地址管理
  - `styles/*` Tailwind 主题与全局样式
- `electron/` 主进程与预加载
  - `main.ts` 窗口创建、协议注册、IPC 路由、深链处理
  - `preload.ts` 暴露安全 API（窗口控制、本地/SFTP 文件操作、传输进度）
  - `core/*` 会话管理、SFTP/SSH 适配
- `docs/API.md` 后端接口说明（当前骨架）

## 典型流程
- **首次运行**：设置服务器 Base URL → 检测 meta → 进入登录/注册 → 连接 WebSocket。
- **上传**：选择文件 → 秒传尝试 (MD5) → Tus 续传；支持暂停/恢复、冲突覆盖确认。
- **分享**：选中文件/文件夹 → 创建分享（访问/可见性/过期/密码/成员）→ 复制链接或 deep link。
- **预览/下载/转存**：在列表或上下文菜单发起预览/下载；对分享 deep link 可直接下载或转存到指定网盘目录。

## 注意事项
- Electron 预加载已封装文件/删除/重命名等 IPC，请在渲染层避免直接拼接不可信路径。
- Tailwind 版本：当前依赖同时包含 3.x/4.x，请在升级时保持配置一致性。
- 断点续传依赖本地存储的 Tus session，清理缓存可能导致需重新选择文件才能续传。

## 常用脚本
- `npm run dev`：Vite + Electron 调试
- `npm run build`：前端打包
- `npm run preview`：本地预览静态构建
- `npm run electron:build`：Electron 应用打包

如需补充更多使用说明或对齐后端接口，请参考 `docs/API.md` 并更新相关配置。***
