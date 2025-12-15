## Lockr REST API (当前实现骨架)

Base URL: `http://localhost:5478`（可通过 `VITE_API_BASE` 覆盖）

### 根/健康
- `GET /` 主页说明
- `GET /health` 健康检查

### 认证 `/auth`
- `POST /auth/register` body `{ email, username?, password }`
- `POST /auth/login` body `{ emailOrUsername, password }`
- `POST /auth/refresh` body `{ refreshToken }`
- `POST /auth/logout` body `{ refreshToken }`
- `POST /auth/revoke-other-sessions` (Bearer)

### 用户 `/users` (Bearer)
- `GET /users/me`
- `PATCH /users/me` body `{ nickname?, avatarUrl?, phone? }`

#### `/users/me` 对接说明
- **URL / Method**: `GET /users/me`
- **Auth**: 需携带 `Authorization: Bearer <accessToken>`
- **请求体/查询参数**: 无
- **成功响应 (200)**:
  ```json
  {
    "id": "user-uuid",
    "email": "user@example.com",
    "username": "alice",
    "roles": ["user"],
    "quota": { "total": 10737418240, "used": 123456 },
    "nickname": "Alice",
    "avatarUrl": "/avatars/user-uuid.png",
    "phone": null
  }
  ```
  - `avatarUrl` 恒为 128x128 的缩略图路径，文件存放在服务器 `data/avatars/<userId>.png`，客户端可按需补全主机前缀（如 `https://host`）。
- **错误响应**:
  - `401 Unauthorized`：未登录或 token 失效
  - `404 Not found`：用户不存在（通常账户被删除）

#### `/users/me/avatar` 上传头像
- **URL / Method**: `POST /users/me/avatar`
- **Auth**: 需携带 `Authorization: Bearer <accessToken>`
- **请求格式**: `multipart/form-data`
  - 字段：`avatar`（必填，文件）
  - 文件要求：`image/*`，大小 ≤ 2MB；服务端会压缩/裁剪为 128x128 PNG，存储在 `data/avatars/<userId>.png`，对外路径 `/avatars/<userId>.png`
- **示例 (curl)**:
  ```bash
  curl -X POST https://<host>/users/me/avatar \
    -H "Authorization: Bearer <token>" \
    -F "avatar=@/path/to/photo.jpg"
  ```
- **成功响应 (200)**:
  ```json
  {
    "avatarUrl": "/avatars/<userId>.png",
    "user": {
      "id": "...",
      "email": "...",
      "username": "...",
      "roles": ["user"],
      "quota": { "total": 10737418240, "used": 1234 },
      "nickname": "...",
      "avatarUrl": "/avatars/<userId>.png",
      "phone": null
    }
  }
  ```
  - `avatarUrl` 为缩略图相对路径，客户端可补全 `https://<host>`.
- **错误码**:
  - `400`：未提供文件/字段名错误
  - `401`：未认证或 token 失效
  - `415`：文件类型非图片
- **使用建议**:
  - 提交前验证文件大小和类型。
  - 上传成功后可调用 `GET /users/me` 获取最新头像地址。

> 说明：文件上传请使用 `POST /users/me/avatar`，`PATCH /users/me` 仅更新资料字段（如昵称、电话，或直接填写已有头像 URL），不会接收文件流。上传完成后 `/users/me` 会返回缩略头像路径 `/avatars/<userId>.png`。

## 文件 API 对接（明文 / 加密模式通用，当前为明文模式）

### 认证
- 所有文件接口均需 `Authorization: Bearer <token>`。

### 目录 / 列表
- `GET /files?parentId=<id|null>`：列出文件/文件夹；根目录 `parentId` 省略或 `null`。
- `GET /files/folders?parentId=<id|null>`：仅文件夹摘要。
- `POST /files/folders/batch { ids: [] }`：批量查询子文件夹摘要。
- `GET /files/resolve-folder?path=/foo/bar`：路径解析，返回 `folderId`、`segments`。
- `GET /files/root`：根目录摘要。

### 创建 / 改名 / 移动
- `POST /files/folder { name, parentId? }` → 201。
- `PATCH /files/rename { fileId, newName, overwrite? }`。
- `PATCH /files/move { fileId, newParentId? }`。
- 冲突：未设置 `overwrite` 遇同名返回 409。

### 删除 / 回收站
- `DELETE /files/:id` → 软删。
- `GET /files/trash` → 回收站。
- `POST /files/trash/empty` → 清空。
- `POST /files/restore/:id` → 还原。
- `DELETE /files/purge/:id` → 彻删。
- 删除任务：`GET /files/delete-tasks`，重试：`POST /files/delete-tasks/:id/retry`。

### 上传（tus 断点续传，推荐）
- 入口：`/files/tus`，遵循 tus 1.0。
- `POST` 头：
  - `Tus-Resumable: 1.0.0`
  - `Upload-Length: <bytes>`
  - `Upload-Metadata`: `filename <b64>`, `parentId <b64|null>`, `mimeType <b64>`, `hash <b64>`, `overwrite <b64:true|false>`
- 加密模式：仅当 `STORAGE_MODE=encrypted` 时必须带 `encrypted true`（以及客户端自带的加密元数据）；明文模式请勿带 `encrypted=true`。
- 校验：配额、文件名、同名冲突（`overwrite=true` 则覆盖）。
- 完成：204。Hash 校验失败会在 `data/storage/tus-temp/<id>.error` 写入 “Hash mismatch”。

### 秒传 / 哈希复用
- `POST /files/instant`
  ```json
  { "name": "...", "parentId": null, "hash": "<sha256>", "size": 1234, "mimeType": "image/png", "encryption": { ... } }
  ```
- 成功 201 `{ file, quota, reused: true }`；未命中 404 需正常上传。
- 在加密模式下为保证“一文件一密钥”，服务器不允许复用，直接返回 404。

### 下载 / 预览
- `GET /files/:id/download`（支持 Range；加密文件不支持 Range，整流输出）；`HEAD` 获取元信息。
- `GET /files/:id/preview`（仅图片，inline）。
- `POST /files/download-zip { ids: [] }` → 打包下载。

### 收藏
- `POST /files/favorite { fileId }` → 201；
- `DELETE /files/favorite/:id` → 204；
- `GET /files/favorites`、`GET /files/favorite-folders`。

### 对象字段
- File: `{ id, userId, name, kind: "file"|"folder", mimeType?, size, parentId, path, storagePath?, hash?, encrypted, encKeyPackages?, status, createdAt, updatedAt, favorite? }`
- 根目录 `parentId=null`，路径形如 `/userId/...`。
- 加密模式：上传必须 `encrypted=true`，服务器为每文件生成独立数据密钥并封装在 `encKeyPackages.server`；下载/预览自动解密。明文模式下不要带加密标记。

### 常见错误
- `400` 参数/名称非法、Hash mismatch、加密模式下缺少 `encrypted`。
- `401` 未认证。
- `403` 配额不足/无权限。
- `404` 文件不存在或秒传无匹配。
- `409` 同名冲突（未设 `overwrite`）。
- `413` 上传过大。

### 分享 `/shares`（简表）
- `POST /shares` body `{ fileIds[], access, visibility?, allowReshare?, password?, expiresAt?, members? }` (Bearer)
- `GET /shares` (Bearer)
- `DELETE /shares/:id` (Bearer)
- `POST /shares/:id/resolve` body `{ password? }`（可匿名）

### Shared API 详细对接
**权限模型**
- 除 `/share/:id/resolve` 公共解析外，其余需 `Authorization: Bearer <token>`
- 口令传递：JSON 体 `password`，或查询 `?password=...`，或头 `x-share-password: ...`（下载/保存均支持）

**创建分享 `POST /share`**
- 认证：必需
- Body:
  ```json
  {
    "fileIds": ["string"],
    "access": "view" | "download" | "edit",
    "visibility": "link" | "internal",
    "allowReshare": true,
    "password": "optional",
    "expiresAt": "2024-12-31T00:00:00Z",
    "members": [
      { "userId": "u1", "role": "member", "permission": "view" }
    ]
  }
  ```
- 响应 `201`：`id, shareUrl, fileCount, files[]`（最多 5 条摘要）等

**列出分享 `GET /share`**
- 认证：必需
- 响应 `200`：数组，含 `id, access, visibility, allowReshare, passwordProtected, expiresAt, createdAt, fileIds, fileCount, hasMoreFiles, files[], shareUrl, ownerAvatarUrl(绝对路径)`

**分享详情 `GET /share/:id`**
- 认证：必需
- 响应 `200`：同上，`files` 为完整列表，含 `ownerAvatarUrl`、`shareUrl`

**撤销分享 `DELETE /share/:id`**
- 认证：必需
- 响应 `204`

**解析分享 `POST /share/:id/resolve`**
- 认证：可选（internal 需登录且成员/角色匹配）
- Body/Query：`{ password?: string }`
- 行为：返回分享元信息与文件列表；如仅有 1 个可下载文件且可用，可能 `302` 重定向到下载链接（http/https）
- 响应 `200` 示例：
  ```json
  {
    "id": "share-id",
    "ownerId": "owner-uuid",
    "ownerNickname": "Alice",
    "ownerAvatarUrl": "http(s)://<host>/avatars/<ownerId>.png",
    "shareUrl": "http(s)://<host>/share/<id>",
    "access": "view|download|edit",
    "visibility": "link|internal",
    "allowReshare": true,
    "passwordProtected": true,
    "expiresAt": "2025-12-31T12:00:00.000Z",
    "createdAt": "...",
    "fileCount": 2,
    "hasMoreFiles": false,
    "files": [
      { "id": "file-1", "name": "doc.pdf", "size": 1234, "parentId": null, "mimeType": "application/pdf" }
    ]
  }
  ```
- 错误：`403`（口令缺失/错误、内部分享未授权）、`404`（不存在）、`410`（过期）
- 示例：
  ```bash
  curl -X POST https://<host>/share/<id>/resolve \
    -H "Content-Type: application/json" \
    -d '{"password":"1234"}'
  ```
- 单文件分享时可能直接 302 到下载；若需 JSON，请避免单文件下载场景或拦截 302

**下载 `GET /share/:id/download/:fileId`**（别名 `/share/:id/files/:fileId/download`）
- 认证：必需
- 密码：头 `x-share-password` 或 query `password`
- 响应：文件流，非加密文件支持 Range

**保存到网盘 `POST /share/:id/save`**
- 认证：必需
- Body：`{ parentId?: string | null, password?: string }`（或头/查询传 password）
- 响应 `201`：复制结果，含 `fileCount`

**下载/访问日志 `GET /share/:id/logs`**
- 认证：必需
- 响应 `200`：日志数组（事件、IP、时间等）

**字段说明**
- `shareUrl`: `lockr://share/<id>`（internal，兼容 `aurora://share/<id>`）或 `http(s)://<host>/share/<id>`（link）
- `files[]`: `{ id, name, size, parentId, mimeType }`
- `ownerAvatarUrl`: 绝对 URL，缩略图 `/avatars/<ownerId>.png`
- `passwordProtected`: boolean（不回传口令）

**错误码**
- `400` 参数校验失败
- `401` 未认证
- `403` 权限/密码不通过
- `404` 未找到
- `410` 分享已过期

### 管理 `/admin` (Bearer + admin 角色)
- `GET /admin/users`
- `POST /admin/users/quota` body `{ userId, totalBytes }`

### WebSocket
- `WS /ws?token=<accessToken>`（或 `Authorization: Bearer <token>`）事件推送（如 quotaUpdated），含心跳。
