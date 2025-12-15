<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch, nextTick, type Ref } from 'vue'
import {
  Folder,
  File,
  Upload,
  Trash2,
  ArrowUp,
  Grid,
  List,
  Search,
  Plus,
  Star,
  Cloud,
  RefreshCcw,
  Undo2,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  X,
  Pause,
  Play,
  Pencil,
  FolderUp,
  CornerUpLeft,
  Info,
  Eye,
  Download,
  Image as ImageIcon,
  FileText,
  Video,
  Music,
  FileArchive,
  FileCode,
  FileSpreadsheet,
  FileType,
  Check,
  Sparkles,
  SlidersHorizontal,
  Settings
} from 'lucide-vue-next'
import { useDriveStore, type DriveItem } from '../stores/driveStore'
import { useUiStore } from '../stores/uiStore'
import { useAuthStore } from '../stores/authStore'
import { useSettingsStore } from '../stores/settingsStore'
import { useMetaStore } from '../stores/metaStore'
import { useWsStore } from '../stores/wsStore'
import { useShareStore, type ShareAccess, type ShareVisibility, type ShareLog } from '../stores/shareStore'
import { offlineApi } from '../lib/endpoints'
import { shareApi, userApi } from '../lib/endpoints'
import FileContextMenu from '../components/drive/FileContextMenu.vue'
import PropsDialog from '../components/drive/PropsDialog.vue'
import FileBrowser from '../components/common/FileBrowser.vue'
import SharedView from '../components/drive/SharedView.vue'
import UploadHistory from '../components/drive/UploadHistory.vue'
import TransferOverlay from '../components/drive/TransferOverlay.vue'
import ShareResolveDialog from '../components/share/ShareResolveDialog.vue'
import ShareCreateDialog from '../components/share/ShareCreateDialog.vue'
import MemberSearchDialog from '../components/share/MemberSearchDialog.vue'
import FloatingPicker from '../components/drive/FloatingPicker.vue'
import DropOverlay from '../components/drive/DropOverlay.vue'
import EmptyState from '../components/drive/EmptyState.vue'
import ConfirmDialog from '../components/common/ConfirmDialog.vue'
import DriveToolbar from '../components/drive/DriveToolbar.vue'
import OfflineTasks from '../components/drive/OfflineTasks.vue'
import OfflineForm from '../components/drive/OfflineForm.vue'
import DriveFileList from '../components/drive/DriveFileList.vue'
import { getBaseURL } from '../lib/api'
import { platform } from '../platform'

const driveStore = useDriveStore()
const uiStore = useUiStore()
const authStore = useAuthStore()
const settingsStore = useSettingsStore()
const metaStore = useMetaStore()
const wsStore = useWsStore()
const shareStore = useShareStore()
const rootLabel = '我的云盘'
const folderIndex = ref(new Map<string, { id: string, name: string, parent?: string }>())
folderIndex.value.set('root', { id: 'root', name: rootLabel, parent: '' })
const folderCache = ref(new Map<string, { id: string, name: string, type: string }[]>())

const addPendingId = (store: Ref<string[]>, id: string) => {
  if (!id) return
  if (store.value.includes(id)) return
  store.value = [...store.value, id]
}
const removePendingId = (store: Ref<string[]>, id: string) => {
  if (!id) return
  if (!store.value.includes(id)) return
  store.value = store.value.filter(item => item !== id)
}

const compact = (val: string) => val.toLowerCase().replace(/\s+/g, '')
const isRootAlias = (val: string) => {
  const key = compact(val || '')
  return ['root', 'mydrive', 'my drive', '我的云盘', '我的網盘', '我的网盘'].some(alias => compact(alias) === key)
}

const search = ref('')
const viewMode = ref<'grid' | 'list'>('grid')
const sortMode = ref<'recent' | 'name' | 'size' | 'type'>('recent')
const typeFilter = ref<'all' | 'folder' | 'file'>('all')
const fileInput = ref<HTMLInputElement | null>(null)
const showCreateDialog = ref(false)
const newFolderName = ref('新建文件夹')
const createFolderError = ref('')
const showUploads = ref(true)
const editingPath = ref(false)
const skipNextPathBlur = ref(false)
const pathInput = ref('')
const showFilters = ref(false)
const pathContainer = ref<any>(null)
const createInputRef = ref<HTMLInputElement | null>(null)
const selectedId = ref<string | null>(null)
type MoveNode = { id: string, name: string, type?: 'file' | 'folder', children?: MoveNode[], loaded?: boolean, expanded?: boolean }
const moveTree = ref<MoveNode[]>([])
const movePath = ref<{ id: string, name: string }[]>([{ id: 'root', name: rootLabel }])
const moveLoading = ref(false)
const moveSelected = ref<string>('root')
const moveTargetItem = ref<DriveItem | null>(null)
const movePendingIds = ref<string[]>([])
const moveFlatNodes = computed(() => {
  const res: { node: MoveNode, depth: number }[] = []
  const rootNode: MoveNode = { id: 'root', name: rootLabel, children: moveTree.value, loaded: true, expanded: true }
  res.push({ node: rootNode, depth: 0 })
  const walk = (list: MoveNode[] | undefined, depth: number) => {
    list?.forEach(n => {
      res.push({ node: n, depth })
      if (n.expanded && n.children?.length) walk(n.children, depth + 1)
    })
  }
  walk(moveTree.value, 1)
  return res
})
const isDropping = ref(false)
const dragCounter = ref(0)
const showSettings = ref(false)
const settingsServer = ref(settingsStore.serverUrl)
const settingsEncEnabled = ref(settingsStore.encryption.enabled)
const settingsEncAlgo = ref(settingsStore.encryption.algo || '')
const settingsEncIv = ref(settingsStore.encryption.iv || '')
const settingsEncKP = ref(settingsStore.encryption.keyPackages || '')
const settingsEncFilename = ref(settingsStore.encryption.filenameEnc || '')
const settingsEncHash = ref(settingsStore.encryption.contentHashEnc || '')
const metaLoading = ref(false)
const metaChecking = ref(false)
const metaCheckOk = ref<boolean | null>(null)
const metaCheckMessage = ref('')
const encryptionAllowed = computed(() => {
  if (metaCheckOk.value === false) return false
  const meta = metaStore.meta
  if (!meta) return true
  return meta.storageMode === 'encrypted' || meta.encryptedModeEnabled
})
const showPropsDialog = ref(false)
const propsItem = ref<DriveItem | null>(null)
const previewItem = ref<DriveItem | null>(null)
const previewUrl = ref('')
const previewLoading = ref(false)
const previewError = ref('')
const previewController = ref<AbortController | null>(null)
const previewKind = ref<'image' | 'docx' | 'sheet' | 'text' | 'pdf' | null>(null)
const docxContainer = ref<HTMLDivElement | null>(null)
const docxScrollArea = ref<HTMLDivElement | null>(null)
const docxDragging = ref(false)
const docxDragState = ref({ startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0 })
let docxDragMoveListener: ((e: MouseEvent) => void) | null = null
let docxDragUpListener: ((e: MouseEvent) => void) | null = null
const sheetRows = ref<any[][]>([])
const sheetTruncated = ref(false)
const textPreview = ref('')
const textTruncated = ref(false)
const shareLogsState = ref<Record<string, { loading: boolean, logs: ShareLog[] | null, open: boolean }>>({})
const showShareDialog = ref(false)
const shareForm = ref({
  fileIds: '',
  access: 'view' as ShareAccess,
  visibility: 'link' as ShareVisibility,
  allowReshare: false,
  password: '',
  expiresAt: ''
})
const shareError = ref('')
const shareTree = ref<MoveNode[]>([])
const shareLoading = ref(false)
const sharePendingIds = ref<string[]>([])
const sharePickerFlat = computed(() => {
  const res: { node: MoveNode, depth: number }[] = []
  const rootNode: MoveNode = { id: 'root', name: rootLabel, type: 'folder', children: shareTree.value, loaded: true, expanded: true }
  res.push({ node: rootNode, depth: 0 })
  const walk = (list: MoveNode[] | undefined, depth: number) => {
    list?.forEach(n => {
      res.push({ node: n, depth })
      if (n.expanded && n.children?.length) walk(n.children, depth + 1)
    })
  }
  walk(shareTree.value, 1)
  return res
})
const sharePickerPath = ref<{ id: string, name: string }[]>([{ id: 'root', name: rootLabel }])
const sharePickerSelected = ref<string>('root')
const shareSelectedPath = ref('')
const shareMembers = ref<{ id: string, name?: string, email?: string, phone?: string }[]>([])
const shareFileNames = (share: any) => {
  if (Array.isArray(share?.files) && share.files.length) {
    return share.files.map((f: any) => f?.name || f?.id || '').filter(Boolean).join('、')
  }
  return ''
}
const copyShareLink = async (share: any) => {
  const link = share?.shareUrl
  if (!link) {
    alert('分享链接未返回，请稍后再试')
    return
  }
  try {
    await platform.clipboard.writeText(link)
    alert('已复制分享链接')
  } catch (_) {
    alert(link)
  }
}
const deepLinkDialog = ref(false)
const deepLinkInput = ref('')
const deepLinkLoading = ref(false)
const deepLinkError = ref('')
const deepLinkInfo = ref<any>(null)
const deepLinkSelectedFileId = ref<string>('')
const deepLinkSelectedType = ref<'file' | 'folder' | ''>('')
const memberSearchDialog = ref(false)
const memberSearchQuery = ref('')
const memberSearchError = ref('')
const memberSearchLoading = ref(false)
const memberSearchResult = ref<any>(null)
const displayMemberName = (m: any) => m?.name || m?.nickname || m?.username || m?.email || m?.phone || m?.id
const saveTree = ref<MoveNode[]>([])
const savePath = ref<{ id: string, name: string }[]>([{ id: 'root', name: rootLabel }])
const saveSelected = ref<string>('root')
const saveLoading = ref(false)
const savePendingIds = ref<string[]>([])
const saveFlatNodes = computed(() => {
  const res: { node: MoveNode, depth: number }[] = []
  const rootNode: MoveNode = { id: 'root', name: rootLabel, children: saveTree.value, loaded: true, expanded: true }
  res.push({ node: rootNode, depth: 0 })
  const walk = (list: MoveNode[] | undefined, depth: number) => {
    list?.forEach(n => {
      res.push({ node: n, depth })
      if (n.expanded && n.children?.length) walk(n.children, depth + 1)
    })
  }
  walk(saveTree.value, 1)
  return res
})

type PickerMode = 'move' | 'share' | 'save'
const floatingPickerMode = ref<PickerMode | null>(null)
const floatingPickerVisible = ref(false)
const floatingPickerTitle = computed(() => {
  if (floatingPickerMode.value === 'move') return '移动到...'
  if (floatingPickerMode.value === 'share') return '选择要分享的文件'
  if (floatingPickerMode.value === 'save') return '选择保存位置'
  return ''
})
const floatingPickerConfirmText = computed(() => {
  if (floatingPickerMode.value === 'move') return '移动到这里'
  if (floatingPickerMode.value === 'share') return '确认'
  if (floatingPickerMode.value === 'save') return '保存到这里'
  return '确认'
})
const parseShareIdFromLink = (raw: string) => {
  if (!raw) return ''
  const trimmed = raw.trim()
  const deepLinkMatch = trimmed.match(/(?:lockr|aurora):\/\/share\/([^/?#]+)/i)
  if (deepLinkMatch) return deepLinkMatch[1]
  const httpMatch = trimmed.match(/https?:\/\/[^/]+\/share\/([^/?#]+)/i)
  if (httpMatch) return httpMatch[1]
  if (/^[a-zA-Z0-9_-]{6,}$/.test(trimmed)) return trimmed
  return ''
}
const openDeepLinkDialog = () => {
  deepLinkDialog.value = true
  deepLinkInput.value = ''
  deepLinkInfo.value = null
  deepLinkError.value = ''
  deepLinkSelectedFileId.value = ''
  deepLinkSelectedType.value = ''
  nextTick(() => {})
}
const closeDeepLinkDialog = () => {
  deepLinkDialog.value = false
  deepLinkInfo.value = null
  deepLinkError.value = ''
  deepLinkInput.value = ''
  deepLinkSelectedFileId.value = ''
  deepLinkSelectedType.value = ''
}
const openMemberSearch = () => {
  memberSearchDialog.value = true
  memberSearchQuery.value = ''
  memberSearchError.value = ''
  memberSearchResult.value = null
}
const closeMemberSearch = () => {
  memberSearchDialog.value = false
  memberSearchQuery.value = ''
  memberSearchError.value = ''
  memberSearchResult.value = null
}
const searchMember = async () => {
  memberSearchError.value = ''
  memberSearchResult.value = null
  const q = memberSearchQuery.value.trim()
  if (!q) {
    memberSearchError.value = '请输入账号/邮箱/手机号'
    return
  }
  if (!authStore.isAuthed) {
    memberSearchError.value = '请先登录'
    return
  }
  memberSearchLoading.value = true
  try {
    const payload: { email?: string, phone?: string, username?: string } = {}
    if (q.includes('@')) {
      payload.email = q
    } else if (/^[+]?[\d-]{5,}$/.test(q)) {
      payload.phone = q.replace(/-/g, '')
    } else {
      payload.username = q
    }
    const res = await userApi.lookup(authStore.accessToken, payload)
    memberSearchResult.value = res
  } catch (e: any) {
    memberSearchError.value = e?.message || ''
  } finally {
    memberSearchLoading.value = false
  }
}
const confirmAddMember = () => {
  if (!memberSearchResult.value) return
  const id = memberSearchResult.value.id
  if (!id) {
    memberSearchError.value = '成员信息缺少 ID'
    return
  }
  const exists = shareMembers.value.some(m => m.id === id)
  if (!exists) {
    shareMembers.value.push({
      id,
      name: displayMemberName(memberSearchResult.value),
      email: memberSearchResult.value.email,
      phone: memberSearchResult.value.phone
    })
  }
  closeMemberSearch()
}
const removeMember = (id: string) => {
  shareMembers.value = shareMembers.value.filter(m => m.id !== id)
}
const loadSaveChildren = async (folderId: string, targetNode?: MoveNode | null, force = false) => {
  const setGlobalLoading = !targetNode
  if (setGlobalLoading) saveLoading.value = true
  addPendingId(savePendingIds, folderId)
  try {
    const entries = await getFolderEntries(folderId, force)
    const children: MoveNode[] = entries.map(mapEntryToNode)
    if (targetNode) {
      targetNode.children = children
      targetNode.loaded = true
    } else {
      saveTree.value = children
    }
  } catch (e) {
    console.error('load save folder failed', e)
  } finally {
    removePendingId(savePendingIds, folderId)
    if (setGlobalLoading) saveLoading.value = false
  }
}
const resetSavePicker = () => {
  savePath.value = [{ id: 'root', name: rootLabel }]
  saveSelected.value = 'root'
  saveTree.value = []
}
const openSavePicker = async () => {
  if (!deepLinkInfo.value || !deepLinkSelectedFileId.value) {
    deepLinkError.value = ''
    return
  }
  resetSavePicker()
  showFloatingPicker('save')
  await loadSaveChildren('root', null)
}
const toggleSaveNode = async (node: MoveNode, expanded?: boolean) => {
  if (expanded !== false && (!node.loaded || !node.children?.length)) {
    await loadSaveChildren(node.id, node, true)
  }
  const next = expanded === undefined ? !node.expanded : expanded
  node.expanded = next
}
const enterSaveFolder = async (folder: MoveNode) => {
  const node = findMoveNode(folder.id, saveTree.value as any)
  if (!node) return
  await toggleSaveNode(node)
  saveSelected.value = node.id
  savePath.value = buildPath(node.id, saveTree.value, rootLabel)
}
const selectSaveFolder = (folder: MoveNode) => {
  saveSelected.value = folder.id
  savePath.value = buildPath(folder.id, saveTree.value, rootLabel)
}
const jumpSaveBreadcrumb = async (idx: number) => {
  const target = savePath.value[idx]
  if (!target) return
  savePath.value = savePath.value.slice(0, idx + 1)
  const node = target.id === 'root' ? null : findMoveNode(target.id, saveTree.value as any)
  if (node && !node.loaded) {
    await loadSaveChildren(node.id, node, true)
    node.expanded = true
  }
  saveSelected.value = target.id
}
const confirmSavePicker = async () => {
  hideFloatingPicker()
  await saveDeepLinkFile(saveSelected.value === 'root' ? 'root' : saveSelected.value)
}
const fetchDeepLinkInfo = async () => {
  deepLinkError.value = ''
  deepLinkInfo.value = null
  const id = parseShareIdFromLink(deepLinkInput.value)
  if (!id) {
    deepLinkError.value = '请输入有效的分享链接或 ID'
    return
  }
  if (!authStore.isAuthed) {
    deepLinkError.value = '请先登录后再解析内部分享'
    return
  }
  deepLinkLoading.value = true
  try {
    const info = await shareApi.detail(authStore.accessToken, id)
    deepLinkInfo.value = info
    const firstFile = info?.files?.[0]
    deepLinkSelectedFileId.value = firstFile?.id || ''
    deepLinkSelectedType.value = (firstFile?.type || firstFile?.mimeType === 'inode/directory') ? 'folder' : 'file'
  } catch (e: any) {
    deepLinkError.value = e?.message || ''
  } finally {
    deepLinkLoading.value = false
  }
}
const selectDeepLinkFile = (fileId: string) => {
  deepLinkSelectedFileId.value = fileId
  const file = deepLinkInfo.value?.files?.find((f: any) => f.id === fileId)
  deepLinkSelectedType.value = (file?.type || file?.mimeType === 'inode/directory') ? 'folder' : 'file'
}
const downloadDeepLinkFile = async () => {
  if (!deepLinkInfo.value || !deepLinkSelectedFileId.value) {
    deepLinkError.value = '请选择要下载的文件'
    return
  }
  if (deepLinkSelectedType.value === 'folder') {
    deepLinkError.value = '暂不支持直接下载文件夹'
    return
  }
  deepLinkError.value = ''
  try {
    const blob = await shareStore.downloadSharedFile(deepLinkInfo.value.id, deepLinkSelectedFileId.value)
    const fileName = deepLinkInfo.value.files?.find((f: any) => f.id === deepLinkSelectedFileId.value)?.name || 'share-file'
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    a.click()
    URL.revokeObjectURL(url)
  } catch (e: any) {
    deepLinkError.value = e?.message || ''
  }
}
const saveDeepLinkFile = async (targetFolder?: string) => {
  if (!deepLinkInfo.value || !deepLinkSelectedFileId.value) {
    deepLinkError.value = '请选择要转存的文件'
    return
  }
  if (deepLinkSelectedType.value === 'folder') {
    deepLinkError.value = '暂不支持直接转存文件夹'
    return
  }
  deepLinkError.value = ''
  try {
    const blob = await shareStore.downloadSharedFile(deepLinkInfo.value.id, deepLinkSelectedFileId.value)
    const fileName = deepLinkInfo.value.files?.find((f: any) => f.id === deepLinkSelectedFileId.value)?.name || 'share-file'
    const fileType = (blob as any)?.type || 'application/octet-stream'
    const fileObj: any = blob instanceof Blob ? blob : new Blob([blob], { type: fileType })
    if (!('name' in fileObj)) Object.defineProperty(fileObj, 'name', { value: fileName })
    if (!('lastModified' in fileObj)) Object.defineProperty(fileObj, 'lastModified', { value: Date.now() })
    const prevFolder = driveStore.currentFolder
    if (targetFolder && targetFolder !== prevFolder) {
      driveStore.setFolder(targetFolder)
    }
    await driveStore.uploadFiles([fileObj as any])
    if (targetFolder && targetFolder !== prevFolder) {
      driveStore.setFolder(prevFolder)
    }
    alert('已开始转存到当前目录')
  } catch (e: any) {
    deepLinkError.value = e?.message || ''
  }
}

const refreshMeta = async () => {
  metaLoading.value = true
  try {
    await metaStore.fetchMeta()
  } catch (e) {
    console.error('meta fetch failed', e)
  } finally {
    metaLoading.value = false
  }
}

const rememberFolders = (list: DriveItem[]) => {
  list.filter(i => i.type === 'folder').forEach(i => {
    folderIndex.value.set(i.id, { id: i.id, name: i.name, parent: i.parent || 'root' })
  })
}
const mapEntryToNode = (entry: { id: string, name: string, type: string, hasChildren?: boolean }): MoveNode => ({
  id: entry.id,
  name: entry.name,
  type: entry.type as any,
  children: [],
  //  hasChildren 
  loaded: entry.type !== 'folder',
  expanded: false
})
const buildPath = (targetId: string, tree: MoveNode[], rootName: string) => {
  if (targetId === 'root') return [{ id: 'root', name: rootName }]
  const trail: { id: string, name: string }[] = []
  const dfs = (list: MoveNode[], path: { id: string, name: string }[]): boolean => {
    for (const n of list) {
      const next = [...path, { id: n.id, name: n.name }]
      if (n.id === targetId) {
        trail.push(...next)
        return true
      }
      if (n.children?.length && dfs(n.children, next)) return true
    }
    return false
  }
  dfs(tree, [{ id: 'root', name: rootName }])
  return trail.length ? trail : [{ id: 'root', name: rootName }]
}
const getFolderEntries = async (folderId: string, force = false) => {
  const cached = folderCache.value.get(folderId)
  if (cached && !force) return cached
  const list = await driveStore.listFolders(folderId === 'root' ? undefined : folderId)
  const entries = list.map(i => ({
    id: i.id,
    name: i.name,
    type: i.type,
    hasChildren: (i as any).hasChildren
  }))
  folderCache.value.set(folderId, entries)
  return entries
}

const showFloatingPicker = (mode: PickerMode) => {
  floatingPickerMode.value = mode
  floatingPickerVisible.value = true
}

const hideFloatingPicker = () => {
  const prevMode = floatingPickerMode.value
  floatingPickerVisible.value = false
  floatingPickerMode.value = null
  if (prevMode === 'move') {
    moveTargetItem.value = null
    resetMoveDialog()
  }
}

const handleFloatingKeydown = (evt: KeyboardEvent) => {
  if (evt.key === 'Escape' && floatingPickerVisible.value) {
    hideFloatingPicker()
  }
}

watch(() => driveStore.items, (list) => rememberFolders(list), { deep: true, immediate: true })
watch(() => driveStore.trashItems, (list) => rememberFolders(list), { deep: true, immediate: true })
watch(() => driveStore.favoriteItems, (list) => rememberFolders(list), { deep: true, immediate: true })
watch(() => driveStore.lastCreatedItem, async (info) => {
  if (!info) return
  // 
  if (uiStore.currentView !== 'drive') uiStore.setView('drive')
  if (driveStore.currentFolder !== info.parent) {
    driveStore.setFolder(info.parent || 'root')
    await driveStore.fetchFolder(info.parent === 'root' ? undefined : info.parent)
  }
  selectedId.value = info.id
  await nextTick()
  const el = document.querySelector(`[data-drive-item="${info.id}"]`) as HTMLElement | null
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  driveStore.lastCreatedItem = null
}, { flush: 'post' })

const breadcrumbs = computed(() => {
  const trail: { id: string, name: string }[] = []
  let cursor = driveStore.currentFolder || 'root'

  while (cursor && cursor !== 'root') {
    const node = folderIndex.value.get(cursor)
    if (!node) {
      trail.unshift({ id: cursor, name: cursor })
      break
    }
    trail.unshift({ id: node.id, name: node.name })
    cursor = node.parent || 'root'
  }

  trail.unshift({ id: 'root', name: rootLabel })
  return trail
})

const normalizePathInput = (raw: string) => {
  const trimmed = (raw || '').trim()
  if (!trimmed) return 'root'

  const segments = trimmed.split('/').map(s => s.trim()).filter(Boolean)
  if (segments.length) {
    if (isRootAlias(segments[0])) {
      return segments.length === 1 ? 'root' : segments[segments.length - 1]
    }
    return segments[segments.length - 1]
  }

  return isRootAlias(trimmed) ? 'root' : trimmed
}

const resolveAndNavigatePath = async (raw: string) => {
  const trimmed = (raw || '').trim()
  const prevFolder = driveStore.currentFolder
  const restore = async () => {
    driveStore.setFolder(prevFolder)
    await driveStore.fetchFolder(prevFolder === 'root' ? undefined : prevFolder)
  }

  if (!trimmed || isRootAlias(trimmed)) {
    driveStore.setFolder('root')
    await driveStore.fetchFolder()
    return
  }

  const rawSegments = trimmed.split(/[\\/]/).map(s => s.trim()).filter(Boolean)
  const parts = rawSegments.length && isRootAlias(rawSegments[0]) ? rawSegments.slice(1) : rawSegments
  if (!parts.length) {
    driveStore.setFolder('root')
    await driveStore.fetchFolder()
    return
  }

  try {
    const normalized = `/${parts.join('/')}`
    const result = await driveStore.resolvePath(normalized)
    const target = result.folderId || 'root'
    // 同步路径到索引，保证面包屑完整
    if (Array.isArray(result.segments) && result.segments.length) {
      let parent = 'root'
      result.segments.forEach(seg => {
        folderIndex.value.set(seg.id, { id: seg.id, name: seg.name, parent })
        parent = seg.id
      })
    }
    driveStore.setFolder(target)
    await driveStore.fetchFolder(target === 'root' ? undefined : target)
  } catch (err) {
    console.error('path resolve failed', err)
    await restore()
    alert('无法进入该路径，请检查目录名称或 ID')
  }
}

const filteredItems = computed(() => {
  const term = search.value.toLowerCase()
  const asTime = (val: string) => {
    const ts = Date.parse(val)
    return Number.isNaN(ts) ? 0 : ts
  }
  const sorter: Record<typeof sortMode.value, (a: DriveItem, b: DriveItem) => number> = {
    recent: (a, b) => asTime(b.modified) - asTime(a.modified),
    name: (a, b) => a.name.localeCompare(b.name),
    size: (a, b) => (b.size || 0) - (a.size || 0),
    type: (a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name)
  }

  let list: DriveItem[] = []
  if (uiStore.currentView === 'trash') {
    list = driveStore.trashItems
  } else if (uiStore.currentView === 'favorites') {
    list = driveStore.favoritesList
  } else if (uiStore.currentView === 'shared') {
    list = driveStore.itemsInCurrent.filter(i => i.space === 'shared')
  } else {
    list = driveStore.itemsInCurrent
  }

  if (term) list = list.filter(i => i.name.toLowerCase().includes(term))
  if (typeFilter.value === 'folder') list = list.filter(i => i.type === 'folder')
  if (typeFilter.value === 'file') list = list.filter(i => i.type === 'file')

  const fn = sorter[sortMode.value] ?? sorter.recent
  return [...list].sort(fn)
})

const stats = computed(() => {
  const used = driveStore.remoteUsed ?? driveStore.usedBytes
  const capacity = driveStore.capacityBytes
  const percent = Math.min(100, Math.round((used / capacity) * 100))
  return { used, capacity, percent }
})

const itemCounts = computed(() => {
  const list = filteredItems.value
  const folders = list.filter(i => i.type === 'folder').length
  const files = list.length - folders
  return { total: list.length, folders, files }
})

const isFileBrowserView = computed(() => uiStore.currentView === 'drive')

const currentViewMeta = computed(() => {
  switch (uiStore.currentView) {
    case 'trash':
      return { label: '回收站', tip: '在删除前最后确认文件去留' }
    case 'favorites':
      return { label: '收藏夹', tip: '快速访问你标记的重点文件' }
    case 'shared':
      return { label: '共享空间', tip: '与团队成员保持同步' }
    case 'offline':
      return { label: '离线下载', tip: '提交链接由服务器后台拉取' }
    default:
      return { label: '全部文件', tip: '浏览和管理云盘中的所有内容' }
  }
})

const uploadHistory = computed(() => driveStore.transferHistory.uploads)
const downloadHistory = computed(() => driveStore.transferHistory.downloads)
const clearHistory = (type?: 'upload' | 'download') => {
  if (typeof (driveStore as any).clearTransferHistory === 'function') {
    (driveStore as any).clearTransferHistory(type)
  } else {
    if (!type || type === 'upload') driveStore.transferHistory.uploads = []
    if (!type || type === 'download') driveStore.transferHistory.downloads = []
    if (typeof (driveStore as any).saveTransferHistory === 'function') {
      (driveStore as any).saveTransferHistory()
    }
  }
}

const pauseAllTransfers = () => {
  driveStore.uploads.filter(t => t.status === 'uploading').forEach(t => driveStore.pauseUpload(t.id))
  driveStore.downloads.filter(t => t.status === 'downloading').forEach(t => driveStore.pauseDownload(t.id))
}
const dismissTransferEntry = (payload: { id: string, type: 'upload' | 'download' }) => {
  driveStore.dismissTransfer(payload.type, payload.id)
}
const resolveShareAvatar = (url?: string | null) => {
  if (!url) return ''
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) return url
  const base = getBaseURL().replace(/\/$/, '')
  const path = url.startsWith('/') ? url : `/${url}`
  return `${base}${path}`
}
const deepLinkOwnerName = computed(() => deepLinkInfo.value?.ownerNickname || deepLinkInfo.value?.ownerId || '分享人')
const deepLinkOwnerAvatar = computed(() => resolveShareAvatar(deepLinkInfo.value?.ownerAvatarUrl))
const deepLinkDisplay = computed(() => {
  if (!deepLinkInfo.value) return null
  return {
    id: deepLinkInfo.value.id,
    access: deepLinkInfo.value.access,
    visibility: deepLinkInfo.value.visibility,
    allowReshare: deepLinkInfo.value.allowReshare,
    expiresText: deepLinkInfo.value.expiresAt ? formatDate(deepLinkInfo.value.expiresAt) : '',
    createdText: deepLinkInfo.value.createdAt ? formatDate(deepLinkInfo.value.createdAt) : '',
    shareUrl: deepLinkInfo.value.shareUrl,
    fileCountText: `文件数：${deepLinkInfo.value.fileCount || deepLinkInfo.value.fileIds?.length || 0}`
  }
})
const deepLinkFilesDisplay = computed(() =>
  (deepLinkInfo.value?.files || []).map((file: any) => ({
    id: file.id,
    name: file.name,
    detail: `${formatSize(file.size || 0)}  ${(file.type === 'folder' || file.mimeType === 'inode/directory') ? '文件夹' : (file.mimeType || '')}`
  }))
)
const resumeAllTransfers = () => {
  driveStore.uploads.filter(t => t.status === 'paused').forEach(t => driveStore.resumeUpload(t.id))
  driveStore.downloads.filter(t => t.status === 'paused').forEach(t => driveStore.resumeDownload(t.id))
}
const cancelAllTransfers = () => {
  driveStore.uploads.filter(t => ['uploading', 'paused', 'error'].includes(t.status)).forEach(t => driveStore.cancelUpload(t.id))
  driveStore.downloads.filter(t => ['downloading', 'paused', 'error'].includes(t.status)).forEach(t => driveStore.cancelDownload(t.id))
}

const formatSize = (val: number) => {
  if (val < 1024) return `${val} B`
  if (val < 1024 * 1024) return `${(val / 1024).toFixed(1)} KB`
  if (val < 1024 * 1024 * 1024) return `${(val / (1024 * 1024)).toFixed(1)} MB`
  return `${(val / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

const formatDate = (val: string) => {
  const d = new Date(val)
  if (Number.isNaN(d.getTime())) return val
  return d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

const formatSpeed = (bps: number) => {
  if (!bps || bps <= 0) return '-'
  if (bps < 1024) return `${bps.toFixed(0)} B/s`
  if (bps < 1024 * 1024) return `${(bps / 1024).toFixed(1)} KB/s`
  return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`
}
const shareList = computed(() => shareStore.shares)
const sharesLoading = computed(() => shareStore.loading || shareStore.creating)

const refreshShares = async () => {
  if (!authStore.isAuthed) return
  try {
    await shareStore.listShares()
  } catch (e) {
    console.error('share list failed', e)
  }
}

const openShareDialog = (presetIds?: string[]) => {
  shareForm.value = {
    fileIds: presetIds?.join(',') || '',
    access: 'view',
    visibility: 'link',
    allowReshare: false,
    password: '',
    expiresAt: ''
  }
  shareError.value = ''
  shareSelectedPath.value = ''
  shareMembers.value = []
  showShareDialog.value = true
}

const submitShare = async () => {
  shareError.value = ''
  const ids = shareForm.value.fileIds.split(/[,\s]+/).map(s => s.trim()).filter(Boolean)
  if (!ids.length) {
    shareError.value = '请填写至少一个文件 ID'
    return
  }
  const members = shareForm.value.visibility === 'internal'
    ? shareMembers.value.map(m => ({ userId: m.id, permission: 'view' }))
    : []
  try {
    await shareStore.createShare({
      fileIds: ids,
      access: shareForm.value.access,
      visibility: shareForm.value.visibility,
      allowReshare: shareForm.value.allowReshare,
      password: shareForm.value.password || undefined,
      expiresAt: shareForm.value.expiresAt || undefined,
      members: members.length ? members : undefined
    })
    showShareDialog.value = false
  } catch (e: any) {
    shareError.value = e?.message || ''
  }
}

const revokeShare = async (id: string) => {
  try {
    await shareStore.revokeShare(id)
  } catch (e) {
    console.error('revoke share failed', e)
  }
}

const closeShareDialog = () => {
  showShareDialog.value = false
  shareError.value = ''
  shareSelectedPath.value = ''
}

const loadShareChildren = async (folderId: string, targetNode?: MoveNode | null, force = false) => {
  const setGlobalLoading = !targetNode
  if (setGlobalLoading) shareLoading.value = true
  addPendingId(sharePendingIds, folderId)
  try {
    const entries = await getFolderEntries(folderId, force)
    const children: MoveNode[] = entries.map(mapEntryToNode)
    if (targetNode) {
      targetNode.children = children
      targetNode.loaded = true
    } else {
      shareTree.value = children
    }
  } catch (e) {
    console.error('load share nodes failed', e)
  } finally {
    removePendingId(sharePendingIds, folderId)
    if (setGlobalLoading) shareLoading.value = false
  }
}
const openShareFilePicker = async () => {
  sharePickerPath.value = [{ id: 'root', name: rootLabel }]
  sharePickerSelected.value = 'root'
  shareTree.value = []
  showFloatingPicker('share')
  await loadShareChildren('root', null)
}
const toggleShareNode = async (node: MoveNode, expanded?: boolean) => {
  if (node.type === 'file') return
  if (expanded !== false && (!node.loaded || !node.children?.length)) {
    await loadShareChildren(node.id, node, true)
  }
  node.expanded = expanded === undefined ? !node.expanded : expanded
}
const enterShareFolder = async (folder: MoveNode) => {
  const node = findMoveNode(folder.id, shareTree.value as any)
  if (!node || node.type === 'file') return
  await toggleShareNode(node, true)
  sharePickerSelected.value = node.id
  sharePickerPath.value = buildPath(node.id, shareTree.value, rootLabel)
}
const selectShareNode = (node: any) => {
  if (!node) return
  sharePickerSelected.value = node.id
  sharePickerPath.value = buildPath(node.id, shareTree.value, rootLabel)
}
const shareBreadcrumb = async (idx: number) => {
  const target = sharePickerPath.value[idx]
  if (!target) return
  sharePickerPath.value = sharePickerPath.value.slice(0, idx + 1)
  const node = target.id === 'root' ? null : findMoveNode(target.id, shareTree.value as any)
  if (node && !node.loaded && node.type !== 'file') {
    await loadShareChildren(node.id, node, true)
    node.expanded = true
  }
  sharePickerSelected.value = target.id
}
const confirmShareFilePicker = () => {
  const node = sharePickerSelected.value === 'root' ? null : findMoveNode(sharePickerSelected.value, shareTree.value as any)
  if (!node || node.type === 'folder') {
    alert('请选择文件')
    return
  }
  shareForm.value.fileIds = node.id
  shareSelectedPath.value = sharePickerPath.value.map(p => p.name).filter(Boolean).join('/')
  hideFloatingPicker()
}
const confirmFloatingPicker = async () => {
  if (floatingPickerMode.value === 'move') {
    await confirmMove()
  } else if (floatingPickerMode.value === 'share') {
    confirmShareFilePicker()
  } else if (floatingPickerMode.value === 'save') {
    await confirmSavePicker()
  }
}

const toggleShareLogs = async (id: string) => {
  const state = shareLogsState.value[id] || { loading: false, logs: null, open: false }
  if (state.open) {
    state.open = false
    shareLogsState.value = { ...shareLogsState.value, [id]: state }
    return
  }
  state.open = true
  state.loading = true
  shareLogsState.value = { ...shareLogsState.value, [id]: state }
  try {
    const logs = await shareStore.fetchShareLogs(id)
    state.logs = logs as ShareLog[]
  } catch (e) {
    console.error('fetch logs failed', e)
    state.logs = []
  } finally {
    state.loading = false
    shareLogsState.value = { ...shareLogsState.value, [id]: state }
  }
}

const offlineTasks = ref<any[]>([])
const offlineForm = ref({ url: '', parentId: '', fileName: '' })
const offlineError = ref('')
const offlineLoading = ref(false)
const offlineRefreshing = ref(false)

const normalizeOfflineTasks = (raw: any) => {
  if (Array.isArray(raw)) return raw
  if (Array.isArray(raw?.tasks)) return raw.tasks
  if (Array.isArray(raw?.data)) return raw.data
  return []
}
const offlineName = (task: any) => task?.fileName || task?.name || task?.url || '离线任务'
const offlineStatusText = (task: any) => task?.status || task?.state || task?.phase || '等待中'
const offlineTargetText = (task: any) => {
  const val = task?.parentId ?? task?.targetFolderId ?? task?.saveTo
  if (val === null || val === 'root') return '根目录'
  return val || ''
}
const offlineSizeText = (task: any) => {
  const size = task?.totalBytes ?? task?.size ?? task?.totalSize ?? task?.total
  const num = typeof size === 'bigint' ? Number(size) : typeof size === 'string' ? Number(size) : size
  return typeof num === 'number' && Number.isFinite(num) ? formatSize(num) : null
}
const offlineDownloadedText = (task: any) => {
  const downloaded = task?.downloadedBytes ?? task?.downloaded ?? task?.loaded
  const total = task?.totalBytes ?? task?.size ?? task?.totalSize ?? task?.total
  const dNum = typeof downloaded === 'bigint' ? Number(downloaded) : typeof downloaded === 'string' ? Number(downloaded) : downloaded
  const tNum = typeof total === 'bigint' ? Number(total) : typeof total === 'string' ? Number(total) : total
  if (typeof dNum === 'number' && typeof tNum === 'number' && tNum > 0) {
    return `${formatSize(dNum)} / ${formatSize(tNum)}`
  }
  if (typeof dNum === 'number' && Number.isFinite(dNum)) return formatSize(dNum)
  return ''
}
const offlineProgress = (task: any) => {
  const downloaded = task?.downloadedBytes ?? task?.downloaded ?? task?.loaded
  const total = task?.totalBytes ?? task?.size ?? task?.totalSize ?? task?.total
  const dNum = typeof downloaded === 'bigint' ? Number(downloaded) : typeof downloaded === 'string' ? Number(downloaded) : downloaded
  const tNum = typeof total === 'bigint' ? Number(total) : typeof total === 'string' ? Number(total) : total
  if (typeof dNum === 'number' && typeof tNum === 'number' && tNum > 0) {
    return `${Math.round((dNum / tNum) * 100)}%`
  }
  const raw = task?.progress ?? task?.percent ?? task?.percentage ?? task?.progressPercent
  const rNum = typeof raw === 'bigint' ? Number(raw) : typeof raw === 'string' ? Number(raw) : raw
  if (typeof rNum === 'number' && Number.isFinite(rNum)) {
    const val = rNum <= 1 ? rNum * 100 : rNum
    return `${Math.round(val)}%`
  }
  return '-'
}
const offlineProgressValue = (task: any) => {
  const downloaded = task?.downloadedBytes ?? task?.downloaded ?? task?.loaded
  const total = task?.totalBytes ?? task?.size ?? task?.totalSize ?? task?.total
  const dNum = typeof downloaded === 'bigint' ? Number(downloaded) : typeof downloaded === 'string' ? Number(downloaded) : downloaded
  const tNum = typeof total === 'bigint' ? Number(total) : typeof total === 'string' ? Number(total) : total
  if (typeof dNum === 'number' && typeof tNum === 'number' && tNum > 0) {
    return Math.min(100, Math.max(0, Math.round((dNum / tNum) * 100)))
  }
  const raw = task?.progress ?? task?.percent ?? task?.percentage ?? task?.progressPercent
  const rNum = typeof raw === 'bigint' ? Number(raw) : typeof raw === 'string' ? Number(raw) : raw
  if (typeof rNum === 'number' && Number.isFinite(rNum)) {
    const val = rNum <= 1 ? rNum * 100 : rNum
    return Math.min(100, Math.max(0, Math.round(val)))
  }
  return null
}
const offlineStatusPill = (task: any) => {
  const status = (task?.status || task?.state || '').toLowerCase()
  if (status === 'success') return { label: '已完成', cls: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/30' }
  if (status === 'running') return { label: '进行中', cls: 'bg-neon-blue/15 text-neon-blue border-neon-blue/40 animate-pulse-slow' }
  if (status === 'queued') return { label: '排队中', cls: 'bg-cyber-black/50 text-cyber-text border-cyber-light/40' }
  if (status === 'failed') return { label: '失败', cls: 'bg-red-500/15 text-red-200 border-red-400/30' }
  return { label: status || '未知', cls: 'bg-cyber-black/50 text-cyber-text border-cyber-light/40' }
}
const offlinePlacement = (task: any) => {
  if (task?.parentId) return '已落盘'
  if (task?.stagingPath) return '暂存区'
  return ''
}
const offlineExpiresText = (task: any) => {
  if (!task?.expiresAt) return ''
  const date = new Date(task.expiresAt)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}
const offlineActionLoading = ref<Record<string, 'save' | 'delete'>>({})
const setOfflineActionLoading = (id: string, action: 'save' | 'delete' | null) => {
  const next = { ...offlineActionLoading.value }
  if (action) next[id] = action
  else delete next[id]
  offlineActionLoading.value = next
}

const fetchOfflineTasks = async () => {
  if (!authStore.isAuthed) {
    offlineRefreshing.value = false
    offlineError.value = '请先登录后查看离线任务'
    offlineTasks.value = []
    return
  }
  offlineRefreshing.value = true
  offlineError.value = ''
  try {
    const res = await offlineApi.listTasks(authStore.accessToken)
    offlineTasks.value = normalizeOfflineTasks(res)
  } catch (e: any) {
    offlineError.value = e?.message || '获取离线任务失败'
  } finally {
    offlineRefreshing.value = false
  }
}

const upsertOfflineTask = (task: any) => {
  if (!task) return
  const list = [...offlineTasks.value]
  const idx = task.id ? list.findIndex(t => t.id === task.id) : -1
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...task }
  } else {
    list.unshift(task)
  }
  offlineTasks.value = list
}

const createOfflineTask = async () => {
  const url = offlineForm.value.url.trim()
  offlineError.value = ''
  if (!authStore.isAuthed) {
    offlineError.value = '请先登录后再创建离线任务'
    return
  }
  if (!url) {
    offlineError.value = '请输入下载链接'
    return
  }
  offlineLoading.value = true
  try {
    const created = await offlineApi.createTask(authStore.accessToken, {
      url,
      parentId: (() => {
        const pid = offlineForm.value.parentId.trim()
        if (!pid || pid === 'root') return null
        return pid
      })(),
      fileName: offlineForm.value.fileName.trim() || undefined
    })
    if (created) upsertOfflineTask(created)
    offlineForm.value = {
      url: '',
      parentId: offlineForm.value.parentId,
      fileName: ''
    }
    await fetchOfflineTasks()
  } catch (e: any) {
    offlineError.value = e?.message || '创建离线任务失败'
  } finally {
    offlineLoading.value = false
  }
}

const handleOfflineUpdate = (evt: Event) => {
  const detail = (evt as CustomEvent).detail
  if (!detail) return
  if (!authStore.isAuthed) return
  offlineError.value = ''
  upsertOfflineTask(detail)
}

const saveOfflineTask = async (task: any) => {
  if (!authStore.isAuthed) {
    offlineError.value = '请先登录后再操作'
    return
  }
  if (!task?.id) return
  setOfflineActionLoading(task.id, 'save')
  offlineError.value = ''
  try {
    await offlineApi.saveTask(authStore.accessToken, task.id, null)
    await fetchOfflineTasks()
  } catch (e: any) {
    offlineError.value = e?.message || '转存失败'
  } finally {
    setOfflineActionLoading(task.id, null)
  }
}

const deleteOfflineTask = async (task: any) => {
  if (!authStore.isAuthed) {
    offlineError.value = '请先登录后再操作'
    return
  }
  if (!task?.id) return
  const ok = window.confirm('确定删除该任务及暂存文件吗？')
  if (!ok) return
  setOfflineActionLoading(task.id, 'delete')
  offlineError.value = ''
  try {
    await offlineApi.deleteTask(authStore.accessToken, task.id)
    offlineTasks.value = offlineTasks.value.filter(t => (t.id || t.url) !== (task.id || task.url))
  } catch (e: any) {
    offlineError.value = e?.message || '删除失败'
  } finally {
    setOfflineActionLoading(task.id, null)
  }
}

const isImage = (item: DriveItem | null | undefined) => {
  if (!item || item.type !== 'file') return false
  const mime = (item.mimeType || '').toLowerCase()
  const name = item.name.toLowerCase()
  return mime.startsWith('image/') || /\.(png|jpe?g|gif|bmp|webp|svg)$/i.test(name)
}
const isDocx = (item: DriveItem | null | undefined) => {
  if (!item || item.type !== 'file') return false
  const mime = (item.mimeType || '').toLowerCase()
  const name = item.name.toLowerCase()
  return mime.includes('word') || /\.(docx?|doc)$/i.test(name)
}
const isPdf = (item: DriveItem | null | undefined) => {
  if (!item || item.type !== 'file') return false
  const mime = (item.mimeType || '').toLowerCase()
  const name = item.name.toLowerCase()
  return mime.includes('pdf') || /\.pdf$/i.test(name)
}
const isTextFile = (item: DriveItem | null | undefined) => {
  if (!item || item.type !== 'file') return false
  const mime = (item.mimeType || '').toLowerCase()
  const name = item.name.toLowerCase()
  if (mime.startsWith('text/')) return true
  return /\.(txt|log|md|mdx|json|csv|yml|yaml|ini|conf)$/i.test(name)
}
const isSheet = (item: DriveItem | null | undefined) => {
  if (!item || item.type !== 'file') return false
  const mime = (item.mimeType || '').toLowerCase()
  const name = item.name.toLowerCase()
  return mime.includes('spreadsheet') || mime.includes('excel') || mime.includes('csv') || /\.(xlsx?|xls|csv)$/i.test(name)
}
const isPreviewable = (item: DriveItem | null | undefined) => isImage(item) || isDocx(item) || isSheet(item) || isTextFile(item) || isPdf(item)

const openItem = async (item: DriveItem) => {
  selectedId.value = item.id
  if (previewItem.value) {
    closePreview()
  }
  if (item.type === 'folder') {
    rememberFolders([item])
    driveStore.setFolder(item.id)
    await driveStore.fetchFolder(item.id)
    return
  }
  if (isPreviewable(item)) {
    await openPreview(item)
  }
}

const goUp = async () => {
  const parent = breadcrumbs.value.length > 1 ? breadcrumbs.value[breadcrumbs.value.length - 2].id : 'root'
  driveStore.setFolder(parent)
  await driveStore.fetchFolder(parent === 'root' ? undefined : parent)
}

const startEditPath = () => {
  skipNextPathBlur.value = true
  editingPath.value = true
  pathInput.value = breadcrumbs.value.map(b => b.name).join('/') || 'root'
  setTimeout(() => {
    skipNextPathBlur.value = false
    const el = document.getElementById('path-edit-input') as HTMLInputElement | null
    el?.focus()
    el?.select()
  }, 0)
}

const applyPath = async () => {
  editingPath.value = false
  await resolveAndNavigatePath(pathInput.value)
}

const handlePathBlur = (evt: MouseEvent) => {
  if (!editingPath.value) return
  if (skipNextPathBlur.value) return
  const container = pathContainer.value?.rootEl || pathContainer.value?.$el || pathContainer.value
  if (!container) return
  if (evt.target instanceof Node && !container.contains(evt.target)) {
    editingPath.value = false
  }
}

const openCreateFolder = async () => {
  newFolderName.value = '新建文件夹'
  createFolderError.value = ''
  showCreateDialog.value = true
  await nextTick()
  createInputRef.value?.focus()
  createInputRef.value?.select()
}

const submitCreateFolder = async () => {
  const name = newFolderName.value.trim()
  if (!name) {
    createFolderError.value = '请输入文件夹名称'
    return
  }
  const duplicate = driveStore.itemsInCurrent.some(i =>
    i.parent === driveStore.currentFolder &&
    i.type === 'folder' &&
    i.name.toLowerCase() === name.toLowerCase()
  )
  if (duplicate) {
    createFolderError.value = '当前目录已存在同名文件夹'
    return
  }
  try {
    await driveStore.createFolder(name)
    showCreateDialog.value = false
    createFolderError.value = ''
  } catch (e: any) {
    createFolderError.value = e?.message || '创建失败，请稍后再试'
  }
}

const cancelCreateFolder = () => {
  showCreateDialog.value = false
  createFolderError.value = ''
}

const handleApiError = (e: any, fallback = '操作失败') => {
  const msg = e?.message || fallback
  if (e?.status === 401 || /token/i.test(msg)) {
    alert('登录已失效，请重新登录')
    authStore.logout()
    return
  }
  alert(msg || fallback)
}

const purgeItem = async (item: DriveItem) => {
  try {
    await driveStore.purgeItem(item.id)
  } catch (e: any) {
    handleApiError(e, '删除失败，请重试')
  }
}

const emptyTrash = async () => {
  try {
    await driveStore.emptyTrash()
  } catch (e: any) {
    handleApiError(e, '清空回收站失败，请重试')
  }
}

const triggerUpload = () => fileInput.value?.click()
const handleUpload = async (evt: Event) => {
  const target = evt.target as HTMLInputElement
  if (target.files?.length) {
    try {
      await driveStore.uploadFiles(target.files)
    } catch (e: any) {
    }
    target.value = ''
  }
}

const deleteItem = async (item: DriveItem) => {
  await driveStore.deleteItem(item.id)
}

const restoreItem = async (item: DriveItem) => {
  try {
    await driveStore.restoreItem(item.id)
  } catch (e: any) {
    handleApiError(e, '恢复失败，请重试')
  }
}

const downloadItem = async (item: DriveItem) => {
  await driveStore.downloadItem(item)
}

const refresh = async () => {
  if (uiStore.currentView === 'trash') return driveStore.fetchTrash()
  return driveStore.fetchFolder(driveStore.currentFolder === 'root' ? undefined : driveStore.currentFolder)
}

const contextMenu = ref<{ show: boolean, x: number, y: number, item: DriveItem | null }>({ show: false, x: 0, y: 0, item: null })
const actionDialog = ref<{ type: 'rename' | null, item: DriveItem | null, value: string }>({ type: null, item: null, value: '' })
const overwriteDialog = ref<{ item: DriveItem, name: string } | null>(null)
const uploadConflictDialog = ref<{
  name: string
  size: number
  folderId: string
  folderLabel: string
  resolve: (decision: 'overwrite' | 'cancel') => void
} | null>(null)
const uploadConflictCache = new Map<string, Promise<'overwrite' | 'cancel'>>()

const showUploadConflictDialog = (info: { name: string, size: number, folderId: string }) => {
  const key = `${info.folderId}::${info.name.toLowerCase()}::${info.size}`
  if (uploadConflictCache.has(key)) return uploadConflictCache.get(key) as Promise<'overwrite' | 'cancel'>
  const promise = new Promise<'overwrite' | 'cancel'>((resolve) => {
    uploadConflictDialog.value = {
      ...info,
      folderLabel: parentName(info.folderId),
      resolve
    }
  }).finally(() => {
    uploadConflictCache.delete(key)
  })
  uploadConflictCache.set(key, promise)
  return promise
}
const chooseUploadConflict = (decision: 'overwrite' | 'cancel') => {
  uploadConflictDialog.value?.resolve(decision)
  uploadConflictDialog.value = null
}
const cancelUploadConflict = () => chooseUploadConflict('cancel')

driveStore.setUploadConflictHandler(showUploadConflictDialog)

const openContextMenu = (evt: MouseEvent, item: DriveItem | null = null) => {
  evt.preventDefault()
  evt.stopPropagation()
  const menuWidth = 240
  const menuHeight = 260
  const rawX = evt.clientX
  const rawY = evt.clientY
  const maxX = window.innerWidth - menuWidth - 8
  const maxY = window.innerHeight - menuHeight - 8
  const safeX = Math.max(8, Math.min(rawX, maxX))
  const safeY = Math.max(8, Math.min(rawY, maxY))
  contextMenu.value = { show: true, x: safeX, y: safeY, item }
}
const openBlankContextMenu = (evt: MouseEvent) => openContextMenu(evt, null)
const closeContextMenu = () => {
  contextMenu.value.show = false
}

const startRename = (item: DriveItem) => {
  actionDialog.value = { type: 'rename', item, value: item.name }
  closeContextMenu()
}
const findMoveNode = (id: string, list: MoveNode[]): MoveNode | null => {
  if (id === 'root') return { id: 'root', name: rootLabel, children: list, loaded: true, expanded: true }
  for (const n of list) {
    if (n.id === id) return n
    const child = n.children ? findMoveNode(id, n.children) : null
    if (child) return child
  }
  return null
}
const updateMovePath = (targetId: string) => {
  const base = [{ id: 'root', name: rootLabel }]
  if (targetId === 'root') {
    movePath.value = base
    return
  }
  const dfs = (list: MoveNode[], trail: { id: string, name: string }[]): { id: string, name: string }[] | null => {
    for (const node of list) {
      const next = [...trail, { id: node.id, name: node.name }]
      if (node.id === targetId) return next
      if (node.children?.length) {
        const found = dfs(node.children, next)
        if (found) return found
      }
    }
    return null
  }
  const res = dfs(moveTree.value, base) || base
  movePath.value = res
}
const loadMoveChildren = async (folderId: string, targetNode?: MoveNode | null, force = false) => {
  const setGlobalLoading = !targetNode
  if (setGlobalLoading) moveLoading.value = true
  addPendingId(movePendingIds, folderId)
  try {
    const entries = await getFolderEntries(folderId, force)
    const children: MoveNode[] = entries.map(mapEntryToNode)
    if (targetNode) {
      targetNode.children = children
      targetNode.loaded = true
    } else {
      moveTree.value = children
    }
  } catch (e) {
    console.error('load move folder failed', e)
  } finally {
    removePendingId(movePendingIds, folderId)
    if (setGlobalLoading) moveLoading.value = false
  }
}
const resetMoveDialog = () => {
  movePath.value = [{ id: 'root', name: rootLabel }]
  moveSelected.value = 'root'
  moveTree.value = []
}
const startMove = async (item: DriveItem | null) => {
  const target = item || moveTargetItem.value || contextMenu.value.item
  if (!target) return
  moveTargetItem.value = target
  resetMoveDialog()
  showFloatingPicker('move')
  await loadMoveChildren('root', null)
  updateMovePath('root')
  closeContextMenu()
}
const toggleMoveNode = async (node: MoveNode, expanded?: boolean) => {
  if (expanded !== false && (!node.loaded || !node.children?.length)) {
    await loadMoveChildren(node.id, node, true)
  }
  const next = expanded === undefined ? !node.expanded : expanded
  node.expanded = next
}
const enterMoveFolder = async (folder: MoveNode) => {
  const node = findMoveNode(folder.id, moveTree.value)
  if (!node) return
  await toggleMoveNode(node)
  moveSelected.value = node.id
  updateMovePath(node.id)
}
const jumpMoveBreadcrumb = async (idx: number) => {
  const target = movePath.value[idx]
  if (!target) return
  movePath.value = movePath.value.slice(0, idx + 1)
  const node = target.id === 'root' ? null : findMoveNode(target.id, moveTree.value)
  if (node && !node.loaded) {
    await loadMoveChildren(node.id, node, true)
    node.expanded = true
  }
  moveSelected.value = target.id
}
const selectMoveFolder = async (folder: MoveNode) => {
  moveSelected.value = folder.id
  updateMovePath(folder.id)
}
const confirmMove = async () => {
  if (!moveTargetItem.value) return
  const targetId = moveSelected.value
  await driveStore.moveItem(moveTargetItem.value.id, targetId === 'root' ? null : targetId)
  moveTargetItem.value = null
  hideFloatingPicker()
}
const confirmAction = async () => {
  const { type, item, value } = actionDialog.value
  if (!type || !item) return
  const targetName = value.trim()
  if (!targetName) return
  const conflict = driveStore.items.find(i => i.parent === item.parent && i.name === targetName && i.id !== item.id)
  if (conflict) {
    overwriteDialog.value = { item, name: targetName }
    return
  }
  await driveStore.renameItem(item.id, targetName, false)
  actionDialog.value = { type: null, item: null, value: '' }
}
const cancelAction = () => {
  actionDialog.value = { type: null, item: null, value: '' }
}

const toggleFavoriteFromContext = (item: DriveItem) => {
  driveStore.toggleFavorite(item.id)
  closeContextMenu()
}
const previewFromContext = (item: DriveItem) => {
  closeContextMenu()
  openPreview(item)
}

const stopDocxDrag = () => {
  docxDragging.value = false
  if (docxDragMoveListener) {
    document.removeEventListener('mousemove', docxDragMoveListener)
    docxDragMoveListener = null
  }
  if (docxDragUpListener) {
    document.removeEventListener('mouseup', docxDragUpListener)
    docxDragUpListener = null
  }
}
const onDocxDragMove = (evt: MouseEvent) => {
  if (!docxDragging.value) return
  const area = docxScrollArea.value
  if (!area) return
  const dx = evt.clientX - docxDragState.value.startX
  const dy = evt.clientY - docxDragState.value.startY
  area.scrollLeft = docxDragState.value.scrollLeft - dx
  area.scrollTop = docxDragState.value.scrollTop - dy
  evt.preventDefault()
}
const startDocxDrag = (evt: MouseEvent) => {
  if (evt.button !== 0) return
  const area = docxScrollArea.value
  if (!area) return
  docxDragging.value = true
  docxDragState.value = {
    startX: evt.clientX,
    startY: evt.clientY,
    scrollLeft: area.scrollLeft,
    scrollTop: area.scrollTop
  }
  docxDragMoveListener = (e: MouseEvent) => onDocxDragMove(e)
  docxDragUpListener = () => stopDocxDrag()
  document.addEventListener('mousemove', docxDragMoveListener, { passive: false })
  document.addEventListener('mouseup', docxDragUpListener)
  evt.preventDefault()
}

const confirmOverwrite = async () => {
  if (!overwriteDialog.value) return
  const { item, name } = overwriteDialog.value
  await driveStore.renameItem(item.id, name, true)
  overwriteDialog.value = null
  actionDialog.value = { type: null, item: null, value: '' }
}
const cancelOverwrite = () => {
  overwriteDialog.value = null
}

const contextUpload = () => {
  triggerUpload()
  closeContextMenu()
}
const contextCreateFolder = () => {
  openCreateFolder()
  closeContextMenu()
}
const contextRefresh = async () => {
  closeContextMenu()
  await refresh()
}

const favoritesLoading = ref(false)
const favoritesLoaded = ref(false)
const loadFavorites = async (force = false) => {
  if (!authStore.isAuthed || favoritesLoading.value) return
  if (favoritesLoaded.value && !force) return
  favoritesLoading.value = true
  try {
    await driveStore.fetchFavorites()
    favoritesLoaded.value = true
  } catch (e) {
    console.error('fetch favorites failed', e)
  } finally {
    favoritesLoading.value = false
  }
}

const handleDragEnter = (evt: DragEvent) => {
  const hasFiles = Array.from(evt.dataTransfer?.types || []).includes('Files')
  if (!hasFiles) return
  evt.preventDefault()
  dragCounter.value += 1
  isDropping.value = true
}
const handleDragOver = (evt: DragEvent) => {
  const hasFiles = Array.from(evt.dataTransfer?.types || []).includes('Files')
  if (!hasFiles) return
  evt.preventDefault()
  if (evt.dataTransfer) evt.dataTransfer.dropEffect = 'copy'
}
const handleDragLeave = (evt: DragEvent) => {
  const hasFiles = Array.from(evt.dataTransfer?.types || []).includes('Files')
  if (!hasFiles) return
  evt.preventDefault()
  dragCounter.value = Math.max(0, dragCounter.value - 1)
  if (dragCounter.value === 0) isDropping.value = false
}
const handleDrop = async (evt: DragEvent) => {
  const hasFiles = Array.from(evt.dataTransfer?.types || []).includes('Files')
  if (!hasFiles) return
  evt.preventDefault()
  dragCounter.value = 0
  isDropping.value = false
  if (uiStore.currentView !== 'drive') uiStore.setView('drive')
  const files = evt.dataTransfer?.files
  if (files?.length) {
    try {
      await driveStore.uploadFiles(files)
      await driveStore.fetchFolder(driveStore.currentFolder === 'root' ? undefined : driveStore.currentFolder)
    } catch (e) {
      console.error('drop upload failed', e)
    }
  }
}
const openSettings = () => {
  settingsServer.value = settingsStore.serverUrl
  settingsEncEnabled.value = encryptionAllowed.value && settingsStore.encryption.enabled
  settingsEncAlgo.value = settingsStore.encryption.algo || ''
  settingsEncIv.value = settingsStore.encryption.iv || ''
  settingsEncKP.value = settingsStore.encryption.keyPackages || ''
  settingsEncFilename.value = settingsStore.encryption.filenameEnc || ''
  settingsEncHash.value = settingsStore.encryption.contentHashEnc || ''
  showSettings.value = true
  if (!metaStore.meta && !metaLoading.value) {
    refreshMeta()
  }
}
const checkServerMeta = async () => {
  metaChecking.value = true
  metaCheckOk.value = null
  metaCheckMessage.value = ''
  try {
    const url = (settingsServer.value || '').replace(/\/$/, '')
    const res = await fetch(`${url}/meta`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    const valid = !!data && typeof data === 'object' && !Array.isArray(data)
    metaCheckOk.value = valid
    metaCheckMessage.value = valid ? '服务器可用，已返回 meta 信息' : '服务器返回的数据不完整，请检查版本'
    if (valid) {
      metaStore.meta = data as any
      if (!encryptionAllowed.value) settingsEncEnabled.value = false
    } else {
      metaStore.meta = null
      settingsEncEnabled.value = false
  }
} catch (e: any) {
  metaCheckOk.value = false
  metaCheckMessage.value = '无法连接或服务器无响应，请检查地址/网络'
  metaStore.meta = null
  settingsEncEnabled.value = false
} finally {
  metaChecking.value = false
}
}
const openProps = (item: DriveItem) => {
  propsItem.value = item
  showPropsDialog.value = true
  closeContextMenu()
}
const closeProps = () => {
  showPropsDialog.value = false
  propsItem.value = null
}
const cleanupPreviewUrl = () => {
  if (previewUrl.value) {
    URL.revokeObjectURL(previewUrl.value)
    previewUrl.value = ''
  }
}
const cleanupDocx = () => {
  const el = docxContainer.value
  if (el) el.innerHTML = ''
  docxDragging.value = false
  stopDocxDrag()
}
const cleanupSheet = () => {
  sheetRows.value = []
  sheetTruncated.value = false
}
const cleanupText = () => {
  textPreview.value = ''
  textTruncated.value = false
}
const cleanupPdf = () => {
  if (previewUrl.value && previewKind.value === 'pdf') {
    URL.revokeObjectURL(previewUrl.value)
    previewUrl.value = ''
  }
}
const closePreview = () => {
  try {
    previewController.value?.abort()
  } catch (_) {}
  previewController.value = null
  previewLoading.value = false
  previewError.value = ''
  cleanupPreviewUrl()
  cleanupDocx()
  cleanupSheet()
  cleanupPdf()
  cleanupText()
  previewKind.value = null
  previewItem.value = null
}
const openPreview = async (item: DriveItem) => {
  if (!isPreviewable(item)) return
  try {
    previewController.value?.abort()
  } catch (_) {}
  previewItem.value = item
  previewLoading.value = true
  previewError.value = ''
  previewKind.value = null
  cleanupPreviewUrl()
  cleanupDocx()
  const controller = new AbortController()
  previewController.value = controller
  try {
    if (isImage(item)) {
      previewKind.value = 'image'
      const blob = await driveStore.fetchPreview(item, { signal: controller.signal })
      if (controller.signal.aborted) return
      const url = URL.createObjectURL(blob)
      previewUrl.value = url
    } else if (isDocx(item)) {
      previewKind.value = 'docx'
      const blob = await driveStore.fetchFileBlob(item, { signal: controller.signal })
      const { renderAsync } = await import('docx-preview')
      if (controller.signal.aborted) return
      // 停止 loading，让容器渲染出来后再绘制 DOCX
      previewLoading.value = false
      await nextTick()
      const container = docxContainer.value
      if (!container) throw new Error('预览容器不存在')
      container.innerHTML = ''
      await renderAsync(blob, container, undefined, {
        className: 'docx-preview',
        inWrapper: true,
        ignoreFonts: true
      })
      return
    } else if (isPdf(item)) {
      previewKind.value = 'pdf'
      const blob = await driveStore.fetchFileBlob(item, { signal: controller.signal })
      if (controller.signal.aborted) return
      const url = URL.createObjectURL(blob)
      previewUrl.value = url
      previewLoading.value = false
      return
    } else if (isTextFile(item)) {
      previewKind.value = 'text'
      const blob = await driveStore.fetchFileBlob(item, { signal: controller.signal })
      const text = await blob.text()
      if (controller.signal.aborted) return
      const maxLen = 50000
      textTruncated.value = text.length > maxLen
      textPreview.value = textTruncated.value ? text.slice(0, maxLen) + '\n...（已截断显示前 50,000 字符）' : text
      previewLoading.value = false
      return
    } else if (isSheet(item)) {
      previewKind.value = 'sheet'
      const blob = await driveStore.fetchFileBlob(item, { signal: controller.signal })
      const { read, utils } = await import('xlsx')
      const buffer = await blob.arrayBuffer()
      if (controller.signal.aborted) return
      const workbook = read(buffer, { type: 'array' })
      const sheetName = workbook.SheetNames[0]
      if (!sheetName) throw new Error('空表格，无法预览')
      const sheet = workbook.Sheets[sheetName]
      const rows = utils.sheet_to_json(sheet, { header: 1, raw: true }) as any[][]
      const maxRows = 200
      const maxCols = 30
      sheetTruncated.value = rows.length > maxRows || (rows[0]?.length || 0) > maxCols
      const trimmed = rows.slice(0, maxRows).map(r => r.slice(0, maxCols))
      sheetRows.value = trimmed
      previewLoading.value = false
      return
    }
  } catch (e: any) {
    if (!controller.signal.aborted) {
      previewError.value = e?.message || '无法加载预览'
    }
  } finally {
    if (!controller.signal.aborted && previewKind.value !== 'docx' && previewKind.value !== 'sheet' && previewKind.value !== 'text' && previewKind.value !== 'pdf') {
      // 对于 docx/sheet/text/pdf 分支，上面提前置为 false
      previewLoading.value = false
    }
  }
}
const retryPreview = () => {
  if (previewItem.value) {
    openPreview(previewItem.value)
  }
}
const parentName = (id?: string | null) => {
  if (!id || id === 'root') return rootLabel
  return folderIndex.value.get(id)?.name || id
}
const iconFor = (item: DriveItem) => {
  if (item.type === 'folder') {
    return { icon: Folder, color: 'text-neon-blue' }
  }
  const mime = (item.mimeType || '').toLowerCase()
  const name = item.name.toLowerCase()
  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|bmp|webp|svg)$/.test(name)) {
    return { icon: ImageIcon, color: 'text-neon-pink' }
  }
  if (mime.includes('word') || /\.(docx?|doc)$/.test(name)) {
    return { icon: FileText, color: 'text-neon-blue' }
  }
  if (mime.includes('spreadsheet') || mime.includes('excel') || /\.(xlsx?|xls)$/.test(name)) {
    return { icon: FileSpreadsheet, color: 'text-neon-green' }
  }
  if (mime.includes('presentation') || /\.(pptx?|key|numbers)$/.test(name)) {
    return { icon: FileText, color: 'text-neon-orange' }
  }
  if (mime.includes('csv') || /\.(csv)$/.test(name)) {
    return { icon: FileSpreadsheet, color: 'text-neon-green' }
  }
  if (mime.startsWith('video/') || /\.(mp4|mkv|mov|avi|wmv|flv|webm)$/.test(name)) {
    return { icon: Video, color: 'text-neon-purple' }
  }
  if (mime.startsWith('audio/') || /\.(mp3|aac|flac|wav|ogg|m4a)$/.test(name)) {
    return { icon: Music, color: 'text-neon-green' }
  }
  if (mime.includes('pdf') || /\.pdf$/i.test(name)) {
    return { icon: FileType, color: 'text-neon-orange' }
  }
  if (mime.includes('zip') || mime.includes('rar') || mime.includes('7z') || /\.(zip|rar|7z|tar|gz)$/.test(name)) {
    return { icon: FileArchive, color: 'text-neon-yellow' }
  }
  if (mime.includes('json') || mime.includes('javascript') || mime.includes('typescript') || /\.(json|js|ts|tsx|jsx|vue|html|css|scss|md|mdx)$/i.test(name)) {
    return { icon: FileCode, color: 'text-neon-blue' }
  }
  if (mime.includes('text') || /\.(txt|log|rtf)$/i.test(name)) {
    return { icon: FileText, color: 'text-cyber-text' }
  }
  return { icon: File, color: 'text-neon-blue' }
}
watch(settingsServer, () => {
  metaCheckOk.value = null
  metaCheckMessage.value = ''
  metaStore.meta = null
})
watch(encryptionAllowed, (allowed) => {
  if (!allowed) {
    settingsEncEnabled.value = false
    driveStore.setEncryptionMeta(null)
  }
})
const applySettings = async () => {
  if (metaCheckOk.value !== true) {
    metaCheckMessage.value = metaCheckMessage.value || '请先检查并确认服务器可用'
    return
  }
  const enableEncryption = settingsEncEnabled.value && encryptionAllowed.value
  settingsStore.setServerUrl(settingsServer.value)
  settingsStore.setEncryption({
    enabled: enableEncryption,
    algo: settingsEncAlgo.value,
    iv: settingsEncIv.value,
    keyPackages: settingsEncKP.value,
    filenameEnc: settingsEncFilename.value,
    contentHashEnc: settingsEncHash.value
  })
  if (enableEncryption) {
    driveStore.setEncryptionMeta({
      encrypted: true,
      algo: settingsEncAlgo.value || undefined,
      iv: settingsEncIv.value || undefined,
      keyPackages: settingsEncKP.value || undefined,
      filenameEnc: settingsEncFilename.value || undefined,
      contentHashEnc: settingsEncHash.value || undefined
    })
  } else {
    driveStore.setEncryptionMeta(null)
  }
  wsStore.disconnect()
  if (authStore.isAuthed && authStore.accessToken) {
    wsStore.connect(authStore.accessToken)
    await driveStore.fetchFolder()
  }
  await refreshMeta()
  showSettings.value = false
}
const handleItemDragStart = (evt: DragEvent, item: DriveItem) => {
  if (item.type !== 'file') {
    evt.preventDefault()
    return
  }
  const transfer = evt.dataTransfer
  if (!transfer) return
  transfer.effectAllowed = 'copy'
  const url = driveStore.getDownloadUrl(item)
  const mime = item.mimeType || 'application/octet-stream'
  // fancy drag ghost
  const ghost = document.createElement('div')
  ghost.className = 'drag-ghost'
  ghost.innerHTML = `
    <div class="drag-ghost-inner">
      <div class="drag-ghost-icon">⬇</div>
      <div class="drag-ghost-name">${item.name}</div>
      <div class="drag-ghost-tip">拖到桌面或文件夹即可下载</div>
    </div>
  `
  document.body.appendChild(ghost)
  const { width, height } = ghost.getBoundingClientRect()
  transfer.setDragImage(ghost, width / 2, height / 2)
  setTimeout(() => ghost.remove(), 0)
  platform.download.dragDownload(transfer, url, item.name, mime)
}

watch(() => uiStore.currentView, async (view) => {
  if (view === 'trash') {
    await driveStore.fetchTrash()
  } else if (view === 'favorites') {
    await loadFavorites()
  } else if (view === 'shared') {
    await refreshShares()
  } else if (view === 'offline') {
    offlineError.value = ''
    if (!offlineForm.value.parentId) offlineForm.value.parentId = driveStore.currentFolder || 'root'
    await fetchOfflineTasks()
  } else {
    // ???????????? files
    await driveStore.fetchFolder()
  }
}, { immediate: true })


watch(() => authStore.isAuthed, async (val) => {
  if (val) {
    await loadFavorites()
    if (uiStore.currentView === 'offline') {
      if (!offlineForm.value.parentId) offlineForm.value.parentId = driveStore.currentFolder || 'root'
      await fetchOfflineTasks()
    }
  } else {
    driveStore.favorites.clear()
    driveStore.favoriteItems = []
    favoritesLoaded.value = false
    if (uiStore.currentView === 'offline') {
      offlineTasks.value = []
      offlineError.value = '请先登录后查看离线任务'
    }
  }
}, { immediate: true })

watch(() => settingsStore.encryption, (enc) => {
  if (enc.enabled && encryptionAllowed.value) {
    driveStore.setEncryptionMeta({
      encrypted: true,
      algo: enc.algo || undefined,
      iv: enc.iv || undefined,
      keyPackages: enc.keyPackages || undefined,
      filenameEnc: enc.filenameEnc || undefined,
      contentHashEnc: enc.contentHashEnc || undefined
    })
  } else {
    driveStore.setEncryptionMeta(null)
  }
}, { deep: true, immediate: true })

onMounted(async () => {
  window.addEventListener('click', closeContextMenu)
  document.addEventListener('click', handlePathBlur)
  window.addEventListener('aurora-open-settings', openSettings as any)
  window.addEventListener('offline-task-updated', handleOfflineUpdate as any)
  window.addEventListener('keydown', handleFloatingKeydown)
  driveStore.loadTransferHistory()
  if (authStore.isAuthed) {
    await loadFavorites()
    await driveStore.restorePendingUploads()
    if (!driveStore.items.length) {
      await driveStore.fetchFolder()
    }
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('click', closeContextMenu)
  document.removeEventListener('click', handlePathBlur)
  window.removeEventListener('aurora-open-settings', openSettings as any)
  window.removeEventListener('offline-task-updated', handleOfflineUpdate as any)
  window.removeEventListener('keydown', handleFloatingKeydown)
  closePreview()
  driveStore.setUploadConflictHandler(null)
})
</script>

<template>
  <div
    class="flex flex-col gap-4 pb-28 relative"
    @dragenter.prevent="handleDragEnter"
    @dragover.prevent="handleDragOver"
    @dragleave.prevent="handleDragLeave"
    @drop.prevent="handleDrop"
  >

    <section
      v-if="isFileBrowserView"
      class="rounded-2xl border border-cyber-light/20 bg-cyber-black/70 p-4 shadow-aurora-card space-y-3"
    >
      <DriveToolbar
        ref="pathContainer"
        :breadcrumbs="breadcrumbs"
        :root-label="rootLabel"
        :editing-path="editingPath"
        :path-input="pathInput"
        :view-mode="viewMode"
        :show-filters="showFilters"
        :type-filter="typeFilter"
        :sort-mode="sortMode"
        :stats="stats"
        :search="search"
        :current-view="uiStore.currentView"
        :format-size="formatSize"
        @go-up="goUp"
        @breadcrumb="(id: string) => { driveStore.setFolder(id); driveStore.fetchFolder(id === 'root' ? undefined : id) }"
        @start-edit-path="startEditPath"
        @update:path-input="(val: string) => pathInput = val"
        @apply-path="applyPath"
        @cancel-edit-path="editingPath = false"
        @set-view-mode="(mode: 'grid' | 'list') => viewMode = mode"
        @toggle-filters="showFilters = !showFilters"
        @update:search="(val: string) => search = val"
        @set-type-filter="(val: 'all' | 'folder' | 'file') => typeFilter = val"
        @set-sort-mode="(val: 'recent' | 'name' | 'size' | 'type') => sortMode = val"
        @empty-trash="emptyTrash"
      />
    </section>

    <SharedView
      v-if="uiStore.currentView === 'shared'"
      :share-list="shareList"
      :loading="sharesLoading"
      :share-logs-state="shareLogsState"
      :format-date="formatDate"
      :share-file-names="shareFileNames"
      :copy-share-link="copyShareLink"
      :refresh-shares="refreshShares"
      :open-share-dialog="openShareDialog"
      :toggle-share-logs="toggleShareLogs"
      :revoke-share="revokeShare"
      :open-deep-link-dialog="openDeepLinkDialog"
    />

    <UploadHistory
      v-if="uiStore.currentView === 'uploads'"
      :upload-history="uploadHistory"
      :download-history="downloadHistory"
      :format-size="formatSize"
      :remove-history="(type, id) => driveStore.removeHistory(type, id)"
      :clear-all-history="clearHistory"
    />

    <div v-else-if="uiStore.currentView === 'offline'" class="space-y-4">
      <div class="rounded-2xl border border-neon-blue/30 bg-gradient-to-r from-cyber-black/90 via-cyber-dark/85 to-cyber-black/90 p-5 shadow-[0_18px_60px_rgba(91,231,255,0.12)] relative overflow-hidden">
        <div class="pointer-events-none absolute inset-0 bg-aurora-ribbon opacity-20 blur-3xl"></div>
        <OfflineForm
          :model-value="offlineForm"
          :loading="offlineLoading"
          :error="offlineError"
          @update:model-value="(val) => offlineForm = val as any"
          @submit="createOfflineTask"
        />
      </div>

      <OfflineTasks
        :loading="offlineLoading"
        :refreshing="offlineRefreshing"
        :error="offlineError"
        :tasks="offlineTasks"
        :action-loading="offlineActionLoading"
        :format-size="formatSize"
        :name-fn="offlineName"
        :status-pill="offlineStatusPill"
        :progress-text="offlineProgress"
        :progress-value="offlineProgressValue"
        :downloaded-text="offlineDownloadedText"
        :size-text="offlineSizeText"
        :target-text="offlineTargetText"
        :placement-text="offlinePlacement"
        :expires-text="offlineExpiresText"
        @refresh="fetchOfflineTasks"
        @save="saveOfflineTask"
        @delete="deleteOfflineTask"
      />
    </div>

    <div v-else-if="uiStore.currentView !== 'shared'" class="relative min-h-[320px]" @contextmenu.prevent="openBlankContextMenu">
      <template v-if="filteredItems.length">
        <DriveFileList
          :items="filteredItems"
          :view-mode="viewMode"
          :selected-id="selectedId"
          :is-trash="uiStore.currentView === 'trash'"
          :favorites="driveStore.favorites"
          :icon-for="iconFor"
          :format-size="formatSize"
          :format-date="formatDate"
          @open="openItem"
          @context="(payload) => openContextMenu(payload.event, payload.item)"
          @download="downloadItem"
          @delete="deleteItem"
          @restore="restoreItem"
          @purge="purgeItem"
          @toggle-favorite="(item) => driveStore.toggleFavorite(item.id)"
          @dragstart="(evt, item) => handleItemDragStart(evt, item)"
        />
      </template>

      <EmptyState v-else>
        <template #icon>
          <Sparkles class="text-neon-blue" :size="32" />
        </template>
      </EmptyState>
    </div>

    <DropOverlay :show="isDropping" />


    <ShareCreateDialog
      v-model:open="showShareDialog"
      :form="shareForm"
      :selected-path="shareSelectedPath"
      :members="shareMembers"
      :error="shareError"
      :loading="sharesLoading"
      @update:form="(val) => (shareForm.value = val)"
      @update:open="(val: boolean) => (val ? (showShareDialog = val) : closeShareDialog())"
      @open-file-picker="openShareFilePicker"
      @open-member-search="openMemberSearch"
      @remove-member="removeMember"
      @submit="submitShare"
    />

    <MemberSearchDialog
      v-model:open="memberSearchDialog"
      :query="memberSearchQuery"
      :loading="memberSearchLoading"
      :error="memberSearchError"
      :result="memberSearchResult"
      @update:query="(val: string) => memberSearchQuery = val"
      @update:open="(val: boolean) => val ? memberSearchDialog = val : closeMemberSearch()"
      @search="searchMember"
      @confirm="confirmAddMember"
    />

    <ShareResolveDialog
      v-model:open="deepLinkDialog"
      :input-value="deepLinkInput"
      :loading="deepLinkLoading"
      :error="deepLinkError"
      :info="deepLinkDisplay"
      :files="deepLinkFilesDisplay"
      :selected-file-id="deepLinkSelectedFileId"
      :selected-type="deepLinkSelectedType"
      :owner-name="deepLinkOwnerName"
      :owner-avatar="deepLinkOwnerAvatar"
      @update:input="(val: string) => deepLinkInput = val"
      @parse="fetchDeepLinkInfo"
      @select-file="selectDeepLinkFile"
      @download="downloadDeepLinkFile"
      @save="openSavePicker"
    />

    <FloatingPicker
      :open="floatingPickerVisible"
      :mode="floatingPickerMode"
      :title="floatingPickerTitle"
      :confirm-text="floatingPickerConfirmText"
      :root-label="rootLabel"
      :move="{ flatNodes: moveFlatNodes, loading: moveLoading, path: movePath, selected: moveSelected, pendingIds: movePendingIds }"
      :share="{ flatNodes: sharePickerFlat, loading: shareLoading, path: sharePickerPath, selected: sharePickerSelected, pendingIds: sharePendingIds, allowFiles: true }"
      :save="{ flatNodes: saveFlatNodes, loading: saveLoading, path: savePath, selected: saveSelected, pendingIds: savePendingIds }"
      @close="hideFloatingPicker"
      @confirm="confirmFloatingPicker"
      @move-toggle="toggleMoveNode"
      @move-enter="enterMoveFolder"
      @move-select="selectMoveFolder"
      @move-breadcrumb="jumpMoveBreadcrumb"
      @share-toggle="toggleShareNode"
      @share-enter="enterShareFolder"
      @share-select="selectShareNode"
      @share-breadcrumb="shareBreadcrumb"
      @save-toggle="toggleSaveNode"
      @save-enter="enterSaveFolder"
      @save-select="selectSaveFolder"
      @save-breadcrumb="jumpSaveBreadcrumb"
    />

    <FileContextMenu
      :show="contextMenu.show"
      :x="contextMenu.x"
      :y="contextMenu.y"
      :item="contextMenu.item"
      :is-favorited="!!(contextMenu.item && driveStore.favorites.has(contextMenu.item.id))"
      :is-trash-view="uiStore.currentView === 'trash'"
      @close="closeContextMenu"
      @rename="startRename"
      @props="openProps"
      @move="startMove"
      @preview="previewFromContext"
      @toggle-favorite="toggleFavoriteFromContext"
      @download="downloadItem"
      @delete="deleteItem"
      @restore="restoreItem"
      @purge="purgeItem"
      @upload="contextUpload"
      @create-folder="contextCreateFolder"
      @refresh="contextRefresh"
    />

    <PropsDialog
      :show="showPropsDialog"
      :item="propsItem"
      :parent-name="parentName"
      :format-size="formatSize"
      :format-date="formatDate"
      :icon-for="iconFor"
      @close="closeProps"
    />

    <Teleport to="body">
      <div
        v-if="previewItem"
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4"
        @click.self="closePreview"
      >
        <div class="w-full max-w-5xl rounded-2xl border border-neon-blue/40 bg-gradient-to-br from-cyber-black/90 via-cyber-dark/90 to-cyber-black/90 shadow-[0_25px_80px_rgba(0,255,255,0.18)] p-4 space-y-4">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2 text-sm text-cyber-text-bright">
              <Eye :size="18" class="text-neon-blue" />
              <div class="flex flex-col">
                <span class="font-semibold truncate max-w-[420px]">{{ previewItem.name }}</span>
                <span class="text-[11px] text-cyber-text/60">{{ previewItem.mimeType || 'image/*' }}</span>
              </div>
            </div>
              <div class="flex items-center gap-2">
              <button
                v-if="previewItem"
                @click.stop="downloadItem(previewItem)"
                class="px-3 py-1.5 rounded-lg border border-cyber-light/25 text-sm text-neon-blue hover:border-neon-blue/60 hover:bg-neon-blue/10 transition"
              >
                下载
              </button>
              <button
      @click.stop="closePreview"
      class="px-3 py-1.5 rounded-lg border border-cyber-light/25 text-sm text-cyber-text hover:text-neon-pink hover:border-neon-pink/50 transition"
    >
      关闭
    </button>
            </div>
          </div>
          <div
            class="relative min-h-[240px] max-h-[85vh] flex bg-cyber-black/60 rounded-xl border border-cyber-light/20 overflow-hidden"
            :class="previewKind === 'docx' ? 'items-stretch justify-center' : 'items-center justify-center'"
          >
            <div v-if="previewLoading" class="text-sm text-cyber-text/70 animate-pulse">?..</div>
            <div v-else-if="previewError" class="text-sm text-neon-pink flex flex-col items-center gap-2">
              <span class="text-center px-4">{{ previewError }}</span>
              <button @click.stop="retryPreview" class="px-3 py-1.5 rounded-lg border border-neon-blue/50 text-neon-blue hover:bg-neon-blue/10 transition">
                
              </button>
            </div>
            <img
              v-else-if="previewKind === 'image' && previewUrl"
              :src="previewUrl"
              :alt="previewItem?.name"
              class="max-h-[70vh] max-w-full object-contain rounded-lg shadow-aurora-card"
            />
            <div
              v-else-if="previewKind === 'text'"
              class="w-full h-full flex-1 min-h-0 min-w-0 overflow-auto px-3 py-2 max-h-[70vh]"
            >
              <div class="text-[12px] text-cyber-text/60 mb-2">
                { textTruncated ? '  ? : '' }}
              </div>
              <pre class="whitespace-pre-wrap font-mono text-sm text-cyber-text bg-black/30 border border-cyber-light/15 rounded-lg p-3 leading-relaxed">
{{ textPreview }}
              </pre>
            </div>
            <div
              v-else-if="previewKind === 'docx'"
              ref="docxScrollArea"
              class="w-full h-full flex-1 min-h-0 min-w-0 overflow-auto px-3 py-2 max-h-[85vh]"
              :class="docxDragging ? 'cursor-grabbing' : 'cursor-grab'"
              @mousedown.stop="startDocxDrag"
            >
              <div ref="docxContainer" class="docx-container text-left text-cyber-text"></div>
            </div>
            <div
              v-else-if="previewKind === 'pdf' && previewUrl"
              class="w-full h-full flex-1 min-h-0 min-w-0 overflow-auto max-h-[85vh] bg-cyber-black/80"
            >
              <iframe
                :src="previewUrl"
                class="w-full h-[85vh] min-h-[240px] border-0"
                title="PDF "
              ></iframe>
            </div>
            <div
              v-else-if="previewKind === 'sheet'"
              class="w-full h-full flex-1 min-h-0 min-w-0 overflow-auto px-3 py-2 max-h-[85vh]"
            >
            <div class="text-[12px] text-cyber-text/60 mb-2">
              {{ sheetRows.length ? `行 ${sheetRows.length}${sheetTruncated ? ' · 已截断显示最多200行/30列' : ''}` : '空表' }}
            </div>
            <div class="overflow-auto border border-cyber-light/20 rounded-lg bg-white/5">
                <table class="min-w-max text-sm text-left">
                  <tbody>
                    <tr v-for="(row, rIdx) in sheetRows" :key="rIdx" class="border-b border-cyber-light/10 last:border-b-0">
                      <td
                        v-for="(cell, cIdx) in row"
                        :key="cIdx"
                        class="px-2 py-1 border-r border-cyber-light/10 last:border-r-0 whitespace-pre text-cyber-text"
                      >
                        {{ cell === null || cell === undefined ? '' : cell }}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <div class="flex items-center justify-between text-[12px] text-cyber-text/60">
            <span> {{ previewItem.size ? formatSize(previewItem.size) : '-' }}</span>
            <span> {{ formatDate(previewItem.modified) }}</span>
          </div>
        </div>
      </div>
    </Teleport>


    <Teleport to="body">
      <div v-if="showSettings" class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4" @click.self="showSettings = false">
        <div class="w-full max-w-3xl rounded-2xl border border-neon-blue/40 bg-gradient-to-br from-cyber-black/90 via-cyber-dark/90 to-cyber-black/90 shadow-[0_25px_80px_rgba(0,255,255,0.15)] p-6 space-y-5">
          <div class="flex items-center justify-between">
            <div>
              <div class="text-xl font-bold text-cyber-text-bright flex items-center gap-2">
                <Settings :size="18" class="text-neon-blue" />
                全局设置
              </div>
              <p class="text-sm text-cyber-text/60">切换服务器地址、启用端到端加密等偏好。</p>
            </div>
            <button @click="showSettings = false" class="px-3 py-1.5 rounded-lg border border-cyber-light/25 text-cyber-text hover:border-neon-pink/50 hover:text-neon-pink transition">关闭</button>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div class="p-4 rounded-xl border border-cyber-light/15 bg-white/5 space-y-3">
              <div class="flex items-center justify-between">
                <h3 class="text-sm font-semibold text-cyber-text-bright">服务器地址</h3>
                <span class="text-[11px] text-cyber-text/60">自动保存</span>
              </div>
              <div class="relative">
                <input
                  v-model="settingsServer"
                  class="w-full px-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm text-cyber-text-bright focus:border-neon-blue focus:shadow-neon-blue-inset outline-none pr-28"
                  placeholder="例如：https://api.example.com"
                />
                <button
                  @click="checkServerMeta"
                  class="absolute right-2 top-1/2 -translate-y-1/2 px-3 py-1 rounded-lg text-xs font-semibold border transition"
                  :class="metaCheckOk === true
                    ? 'border-emerald-400 text-emerald-200 hover:bg-emerald-500/10'
                    : metaCheckOk === false
                      ? 'border-red-400 text-red-200 hover:bg-red-500/10'
                      : 'border-neon-blue/50 text-neon-blue hover:bg-neon-blue/10'"
                  :disabled="metaChecking"
                >
                  {{ metaChecking ? '检查中...' : '检查' }}
                </button>
              </div>
              <div v-if="metaCheckMessage" class="text-[11px]" :class="metaCheckOk ? 'text-emerald-300' : 'text-red-300'">
                {{ metaCheckMessage }}
              </div>
              <div class="flex gap-2">
                <button @click="settingsServer = settingsStore.serverUrl" class="px-3 py-2 text-sm rounded-lg border border-cyber-light/25 text-cyber-text hover:border-neon-blue/50 hover:text-neon-blue transition">恢复当前</button>
                <button @click="settingsStore.resetServerUrl(); settingsServer = settingsStore.serverUrl" class="px-3 py-2 text-sm rounded-lg border border-neon-blue/40 bg-neon-blue/10 text-neon-blue hover:bg-neon-blue/20 transition">重置为默认</button>
              </div>
              <div
                v-if="metaStore.meta || metaCheckOk === false"
                class="mt-2 p-3 rounded-xl text-[12px] text-cyber-text-bright space-y-2"
                :class="metaCheckOk === false
                  ? 'border border-red-400/60 bg-red-500/5 shadow-[0_0_18px_rgba(248,113,113,0.25)]'
                  : 'border border-emerald-400/40 bg-emerald-500/5 shadow-[0_0_18px_rgba(16,185,129,0.2)]'"
              >
                <div class="flex items-center justify-between">
                  <span :class="metaCheckOk === false ? 'text-red-200 font-semibold' : 'text-emerald-200 font-semibold'">
                    {{ metaCheckOk === false ? '服务器不可用或不支持' : '服务器可用' }}
                  </span>
                  <span class="text-cyber-text/60">
                    {{ metaStore.meta?.timezone || '-' }} · {{ metaStore.meta?.serverTime ? new Date(metaStore.meta.serverTime).toLocaleString() : '-' }}
                  </span>
                </div>
                <template v-if="metaCheckOk !== false">
                  <div class="grid grid-cols-2 gap-2">
                    <div class="p-2 rounded-lg bg-white/5 border border-white/10">
                      <div class="text-cyber-text/60">版本</div>
                      <div class="font-semibold">v{{ metaStore.meta?.version }} ({{ metaStore.meta?.build || 'unknown' }})</div>
                    </div>
                    <div class="p-2 rounded-lg bg-white/5 border border-white/10">
                      <div class="text-cyber-text/60">存储模式</div>
                      <div class="font-semibold">{{ metaStore.meta?.storageMode }} <span v-if="metaStore.meta?.encryptedModeEnabled" class="text-emerald-300 text-[11px] ml-1">加密启用</span></div>
                    </div>
                    <div class="p-2 rounded-lg bg-white/5 border border-white/10">
                      <div class="text-cyber-text/60">最大单文件</div>
                      <div class="font-semibold">{{ metaStore.meta?.maxFileSizeHuman || (metaStore.meta?.maxFileSizeMB + ' MB') }}</div>
                    </div>
                    <div class="p-2 rounded-lg bg-white/5 border border-white/10">
                      <div class="text-cyber-text/60">Tus / 下载限速</div>
                      <div class="font-semibold">{{ metaStore.meta?.tusVersion || '1.0.0' }} · {{ metaStore.meta?.downloadRateLimitKbps ? metaStore.meta.downloadRateLimitKbps + ' Kbps' : '不限速' }}</div>
                    </div>
                  </div>
                  <div class="text-[11px] text-cyber-text/60">
                    MIME: {{ metaStore.meta?.mimeWhitelist || '*/*' }} | 禁止: {{ metaStore.meta?.mimeBlacklist || '无' }}
                  </div>
                </template>
                <template v-else>
                  <div class="text-[12px] text-red-200">服务器未返回完整 meta 或不支持请求，请检查地址/网络。</div>
                </template>
              </div>
            </div>

            <div class="p-4 rounded-xl border border-cyber-light/15 bg-white/5 space-y-3">
              <div class="flex items-center justify-between">
                <h3 class="text-sm font-semibold text-cyber-text-bright">端到端加密</h3>
                <label class="flex items-center gap-2 text-sm text-cyber-text cursor-pointer">
                  <input
                    type="checkbox"
                    v-model="settingsEncEnabled"
                    class="accent-neon-blue w-4 h-4"
                    :disabled="!encryptionAllowed"
                  />
                  启用
                  <span v-if="!encryptionAllowed" class="text-[11px] text-red-300">服务器未启用加密</span>
                </label>
              </div>
              <div class="grid grid-cols-1 gap-2" :class="{ 'opacity-60 pointer-events-none': !settingsEncEnabled || !encryptionAllowed }">
                <input v-model="settingsEncAlgo" class="w-full px-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm text-cyber-text-bright focus:border-neon-blue focus:shadow-neon-blue-inset outline-none" placeholder="算法（如 AES-256-GCM）" />
                <input v-model="settingsEncIv" class="w-full px-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm text-cyber-text-bright focus:border-neon-blue focus:shadow-neon-blue-inset outline-none" placeholder="IV（Base64）" />
                <input v-model="settingsEncKP" class="w-full px-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm text-cyber-text-bright focus:border-neon-blue focus:shadow-neon-blue-inset outline-none" placeholder="KeyPackages（JSON / Base64）" />
                <input v-model="settingsEncFilename" class="w-full px-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm text-cyber-text-bright focus:border-neon-blue focus:shadow-neon-blue-inset outline-none" placeholder="加密文件名（可选）" />
                <input v-model="settingsEncHash" class="w-full px-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm text-cyber-text-bright focus:border-neon-blue focus:shadow-neon-blue-inset outline-none" placeholder="加密内容 Hash（可选）" />
              </div>
              <p class="text-[12px] text-cyber-text/60">开启后，秒传和 tus 上传都会携带加密标识。请确保算法、IV、密钥包与后端一致。</p>
            </div>
          </div>

          <div class="flex justify-end gap-3">
            <button @click="showSettings = false" class="px-4 py-2 rounded-lg border border-cyber-light/25 text-cyber-text hover:text-neon-pink hover:border-neon-pink/50 transition">取消</button>
            <button
              @click="applySettings"
              :disabled="metaCheckOk !== true"
              class="px-4 py-2 rounded-lg bg-neon-blue text-cyber-black font-semibold hover:shadow-[0_0_16px_rgba(91,231,255,0.5)] transition disabled:opacity-60 disabled:cursor-not-allowed"
            >
              保存并应用
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="showPropsDialog && propsItem" class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4" @click.self="closeProps">
        <div class="w-full max-w-lg rounded-2xl border border-neon-blue/40 bg-gradient-to-br from-cyber-black/90 via-cyber-dark/90 to-cyber-black/90 shadow-[0_25px_80px_rgba(0,255,255,0.15)] p-6 space-y-4">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-3">
              <component :is="iconFor(propsItem).icon" :class="iconFor(propsItem).color" :size="24" />
              <div>
                <div class="text-lg font-bold text-cyber-text-bright">{{ propsItem.name }}</div>
                <div class="text-xs text-cyber-text/60">{{ propsItem.id }}</div>
              </div>
            </div>
            <button @click="closeProps" class="px-3 py-1.5 rounded-lg border border-cyber-light/25 text-cyber-text hover:text-neon-pink hover:border-neon-pink/50 transition">
              关闭
            </button>
          </div>
          <ul class="space-y-2 text-sm text-cyber-text">
            <li class="flex justify-between items-center px-3 py-2 rounded-lg border border-cyber-light/15 bg-white/5">
              <span class="text-cyber-text/60 text-xs">类型</span>
              <span class="font-semibold">{{ propsItem.type === 'folder' ? '文件夹' : (propsItem.mimeType || '文件') }}</span>
            </li>
            <li class="flex justify-between items-center px-3 py-2 rounded-lg border border-cyber-light/15 bg-white/5">
              <span class="text-cyber-text/60 text-xs">大小</span>
              <span class="font-semibold">{{ propsItem.type === 'folder' ? '-' : formatSize(propsItem.size) }}</span>
            </li>
            <li class="flex justify-between items-center px-3 py-2 rounded-lg border border-cyber-light/15 bg-white/5">
              <span class="text-cyber-text/60 text-xs">修改时间</span>
              <span class="font-semibold">{{ formatDate(propsItem.modified) }}</span>
            </li>
            <li class="flex justify-between items-center px-3 py-2 rounded-lg border border-cyber-light/15 bg-white/5">
              <span class="text-cyber-text/60 text-xs">所在目录</span>
              <span class="font-semibold truncate max-w-[240px] text-right">{{ parentName(propsItem.parent) }}</span>
            </li>
            <li v-if="propsItem.mimeType" class="flex justify-between items-center px-3 py-2 rounded-lg border border-cyber-light/15 bg-white/5">
              <span class="text-cyber-text/60 text-xs">MIME</span>
              <span class="font-semibold truncate max-w-[240px] text-right">{{ propsItem.mimeType }}</span>
            </li>
            <li class="flex justify-between items-center px-3 py-2 rounded-lg border border-cyber-light/15 bg-white/5">
              <span class="text-cyber-text/60 text-xs">ID</span>
              <span class="font-mono text-[12px] text-cyber-text-bright truncate max-w-[240px] text-right">{{ propsItem.id }}</span>
            </li>
          </ul>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="showCreateDialog" class="fixed inset-0 z-40 flex items-center justify-center bg-black/40 backdrop-blur-sm" @click.self="cancelCreateFolder">
        <div class="w-[360px] rounded-xl border border-neon-blue/40 bg-cyber-dark/90 p-5 shadow-aurora-card space-y-3">
          <div class="text-lg font-bold text-cyber-text-bright">新建文件夹</div>
          <div class="space-y-2">
            <input
              ref="createInputRef"
              v-model="newFolderName"
              @keydown.enter="submitCreateFolder"
              @keydown.esc="cancelCreateFolder"
              class="w-full px-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm text-cyber-text-bright focus:border-neon-blue focus:shadow-neon-blue-inset outline-none"
              placeholder="输入文件夹名称"
            />
            <div v-if="createFolderError" class="text-sm text-neon-pink">{{ createFolderError }}</div>
          </div>
          <div class="flex justify-end gap-2">
            <button @click="cancelCreateFolder" class="px-3 py-2 rounded-lg border border-cyber-light/30 text-sm text-cyber-text hover:border-neon-pink/50 hover:text-neon-pink transition">
              取消
            </button>
            <button @click="submitCreateFolder" class="px-3 py-2 rounded-lg bg-neon-blue text-cyber-black text-sm font-bold hover:shadow-[0_0_12px_rgba(91,231,255,0.6)] transition">
              创建
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <div v-if="actionDialog.type === 'rename'" class="fixed inset-0 z-40 flex items-center justify-center bg-black/40 backdrop-blur-sm" @click.self="cancelAction">
      <div class="w-[520px] rounded-xl border border-cyber-light/25 bg-cyber-dark/90 p-5 shadow-aurora-card space-y-3">
        <div class="text-lg font-bold text-cyber-text-bright">重命名</div>
        <input
          v-model="actionDialog.value"
          class="w-full px-3 py-2 bg-cyber-black/70 border border-cyber-light/25 rounded-lg text-sm text-cyber-text-bright focus:border-neon-blue focus:shadow-neon-blue-inset outline-none"
          placeholder="输入新的名称"
        />
        <div class="flex justify-end gap-2 pt-1">
          <button @click="cancelAction" class="px-3 py-2 rounded-lg border border-cyber-light/30 text-sm text-cyber-text hover:border-neon-pink/50 hover:text-neon-pink transition">
            取消
          </button>
          <button
            @click="confirmAction"
            class="px-3 py-2 rounded-lg bg-neon-blue text-cyber-black text-sm font-bold hover:shadow-[0_0_12px_rgba(91,231,255,0.6)] transition"
          >
            确认
          </button>
        </div>
      </div>
    </div>

    <ConfirmDialog
      :show="!!overwriteDialog"
      title="存在同名文件"
      :message="`目标目录已存在 ${overwriteDialog?.name || ''}，是否覆盖？`"
      confirm-text="覆盖"
      :confirm-style="'bg-neon-pink'"
      @cancel="cancelOverwrite"
      @confirm="confirmOverwrite"
    />

    <ConfirmDialog
      :show="!!uploadConflictDialog"
      title="上传冲突"
      :message="uploadConflictDialog ? `目录 ${uploadConflictDialog.folderLabel} 已存在 ${uploadConflictDialog.name}（${formatSize(uploadConflictDialog.size)}），是否覆盖？` : ''"
      confirm-text="覆盖"
      @cancel="cancelUploadConflict"
      @confirm="() => chooseUploadConflict('overwrite')"
    />

    <input ref="fileInput" type="file" multiple class="hidden" @change="handleUpload" />

    <TransferOverlay
      :uploads="driveStore.uploads"
      :downloads="driveStore.downloads"
      @pause-upload="driveStore.pauseUpload"
      @resume-upload="driveStore.resumeUpload"
      @cancel-upload="driveStore.cancelUpload"
      @pause-download="driveStore.pauseDownload"
      @resume-download="driveStore.resumeDownload"
      @cancel-download="driveStore.cancelDownload"
      @pause-all="pauseAllTransfers"
      @resume-all="resumeAllTransfers"
      @cancel-all="cancelAllTransfers"
      @clear-finished="driveStore.clearFinishedTransfers"
      @dismiss-entry="dismissTransferEntry"
    />
  </div>
</template>

<style scoped>
@keyframes fade-in {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}

.animate-fade-in {
  animation: fade-in 120ms ease-out;
}

.drop-overlay::after {
  content: '';
  position: absolute;
  inset: -20%;
  background: conic-gradient(from 90deg, rgba(91,231,255,0.3), rgba(255,0,153,0.25), rgba(106,245,194,0.3), rgba(91,231,255,0.3));
  filter: blur(30px);
  opacity: 0.7;
  animation: spin 6s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

@keyframes ribbon {
  0% { transform: translate3d(-8%, -10%, 0) rotate(2deg); }
  50% { transform: translate3d(10%, 8%, 0) rotate(-3deg); }
  100% { transform: translate3d(-6%, 6%, 0) rotate(1deg); }
}

.animate-ribbon {
  animation: ribbon 9s ease-in-out infinite alternate;
}

@keyframes pulse-slow {
  0% { opacity: 0.7; }
  50% { opacity: 1; }
  100% { opacity: 0.7; }
}

:global(.docx-container) {
  max-width: 100%;
}

.animate-pulse-slow {
  animation: pulse-slow 2.4s ease-in-out infinite;
}

:global(.drop-fade-enter-active),
:global(.drop-fade-leave-active) {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
:global(.drop-fade-enter-from),
:global(.drop-fade-leave-to) {
  opacity: 0;
  transform: scale(0.97);
}

:global(.picker-fade-enter-active),
:global(.picker-fade-leave-active) {
  transition: opacity 0.18s ease;
}
:global(.picker-fade-enter-from),
:global(.picker-fade-leave-to) {
  opacity: 0;
}

:global(.neon-select) {
  background-color: transparent;
  color: #e2f7ff;
}

:global(.neon-select option),
:global(.neon-select optgroup) {
  background-color: rgba(3, 8, 20, 0.95);
  color: #e2f7ff;
  font-size: 0.9rem;
}

:global(.neon-select option:hover) {
  background-color: rgba(91, 231, 255, 0.15);
}

.drag-ghost {
  position: fixed;
  top: -9999px;
  left: -9999px;
  pointer-events: none;
  background: linear-gradient(135deg, rgba(91,231,255,0.2), rgba(255,0,153,0.2));
  border: 1px solid rgba(91,231,255,0.4);
  box-shadow: 0 0 24px rgba(91, 231, 255, 0.35), 0 0 18px rgba(255, 0, 153, 0.2);
  border-radius: 16px;
  padding: 14px 16px;
  color: #e8f4ff;
  backdrop-filter: blur(8px);
}
.drag-ghost-inner {
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: flex-start;
}
.drag-ghost-icon {
  font-size: 20px;
  color: #5be7ff;
  text-shadow: 0 0 10px rgba(91, 231, 255, 0.8);
}
.drag-ghost-name {
  font-weight: 700;
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drag-ghost-tip {
  font-size: 11px;
  color: rgba(232, 244, 255, 0.7);
}
</style>
