const ADMIN_KEY = 'bead_factory_admin_store_v1'
const ADMIN_API_BASE_KEY = 'bead_factory_admin_api_base'
const ADMIN_API_TOKEN_KEY = 'bead_factory_admin_api_token'

const initialStore = {
  generation_tasks: [],
  user_patterns: [],
  user_profiles: [],
  palette_colors: [],
  safety_items: [],
  feedback_items: [],
  app_announcements: [],
  experience_events: [],
  api_configs: [
    { key: 'aliyun_segment', name: '阿里云通用分割', status: 'enabled', costPerCall: 0.03, dailyLimit: 1000 },
    { key: 'cloud_storage', name: '微信云存储', status: 'enabled', costPerCall: 0.002, dailyLimit: 10000 },
    { key: 'content_safety', name: '内容安全检测', status: 'pending', costPerCall: 0.005, dailyLimit: 1000 }
  ],
  logs: []
}

function loadStore() {
  try {
    const saved = JSON.parse(localStorage.getItem(ADMIN_KEY) || '{}')
    return { ...initialStore, ...saved }
  } catch (error) {
    return { ...initialStore }
  }
}

function saveStore(nextStore) {
  localStorage.setItem(ADMIN_KEY, JSON.stringify(nextStore))
}

function getStore() {
  return loadStore()
}

function updateStore(mutator) {
  const store = loadStore()
  mutator(store)
  saveStore(store)
  return store
}

function adminShell(active, title, subtitle, body) {
  const apiState = hasAdminApi() ? '云端已配置' : '本地模式'
  document.body.innerHTML = `
    <div class="app">
      <aside class="sidebar">
        <div class="logo"><img src="assets/logo.png" alt=""><span>神奇拼豆工厂</span></div>
        <div class="nav-title">管理</div>
        ${navLink('index.html', '工作台', active === 'dashboard')}
        ${navLink('tasks.html', '生成任务', active === 'tasks')}
        ${navLink('palette.html', '色卡管理', active === 'palette')}
        ${navLink('files.html', '图纸文件', active === 'files')}
        ${navLink('safety.html', '内容安全', active === 'safety')}
        ${navLink('feedback.html', '用户反馈', active === 'feedback')}
        ${navLink('announcements.html', '公告管理', active === 'announcements')}
        ${navLink('cost.html', '成本统计', active === 'cost')}
        <div class="nav-title">系统</div>
        ${navLink('users.html', '用户管理', active === 'users')}
        ${navLink('api.html', 'API 配置', active === 'api')}
        ${navLink('experience.html', '体验监控', active === 'experience')}
        ${navLink('logs.html', '日志监控', active === 'logs')}
      </aside>
      <main>
        <div class="topbar">
          <div><h1>${title}</h1><div class="subtitle">${subtitle}</div></div>
          <div class="actions">
            <input id="globalSearch" class="search" placeholder="搜索当前页面">
            <span id="apiState" class="api-state">${apiState}</span>
            <button id="apiConfigBtn" class="btn">API 设置</button>
            <button id="syncApiBtn" class="btn btn-primary">同步云端</button>
            <label class="file-btn btn-primary" for="jsonImport">导入云数据库 JSON</label>
            <input id="jsonImport" type="file" accept=".json,application/json" multiple>
            <button id="exportAllBtn" class="btn">导出全部数据</button>
          </div>
        </div>
        ${body}
      </main>
    </div>
    <div id="toast" class="toast"></div>
  `
  bindGlobalActions()
}

function navLink(href, text, active) {
  return `<a class="nav-item ${active ? 'active' : ''}" href="${href}">${text}</a>`
}

function bindGlobalActions() {
  const input = document.getElementById('jsonImport')
  const exportBtn = document.getElementById('exportAllBtn')
  const apiConfigBtn = document.getElementById('apiConfigBtn')
  const syncApiBtn = document.getElementById('syncApiBtn')
  if (input) input.addEventListener('change', importJsonFiles)
  if (exportBtn) exportBtn.addEventListener('click', exportAllData)
  if (apiConfigBtn) apiConfigBtn.addEventListener('click', configureAdminApi)
  if (syncApiBtn) syncApiBtn.addEventListener('click', syncFromApi)
}

function getAdminApiConfig() {
  return {
    baseUrl: String(localStorage.getItem(ADMIN_API_BASE_KEY) || '').replace(/\/+$/, ''),
    token: String(localStorage.getItem(ADMIN_API_TOKEN_KEY) || '')
  }
}

function hasAdminApi() {
  const config = getAdminApiConfig()
  return Boolean(config.baseUrl && config.token)
}

function configureAdminApi() {
  const current = getAdminApiConfig()
  const baseUrl = prompt('请输入云托管 API 地址，例如 https://xxx.service.tcloudbase.com', current.baseUrl)
  if (baseUrl === null) return
  const token = prompt('请输入 ADMIN_TOKEN', current.token)
  if (token === null) return
  localStorage.setItem(ADMIN_API_BASE_KEY, String(baseUrl).trim().replace(/\/+$/, ''))
  localStorage.setItem(ADMIN_API_TOKEN_KEY, String(token).trim())
  toast('API 设置已保存')
  setTimeout(() => location.reload(), 300)
}

async function syncFromApi() {
  const btn = document.getElementById('syncApiBtn')
  if (btn) {
    btn.disabled = true
    btn.textContent = '同步中...'
  }
  try {
    const data = await apiRequest('/api/admin/snapshot')
    const errors = data.__errors || {}
    const currentStore = loadStore()
    const nextStore = {
      ...initialStore,
      ...currentStore,
      ...data,
      api_configs: Array.isArray(data.api_configs) && data.api_configs.length ? data.api_configs : initialStore.api_configs,
      logs: Array.isArray(data.logs) ? data.logs : []
    }
    const errorKeys = Object.keys(errors)
    errorKeys.forEach((key) => {
      if (Array.isArray(currentStore[key])) nextStore[key] = currentStore[key]
    })
    saveStore(nextStore)
    if (errorKeys.length) {
      alert(`云端数据已同步，但以下集合读取失败：${errorKeys.join('、')}\n\n${errorKeys.map(key => `${key}: ${errors[key].message || 'unknown error'}`).join('\n')}`)
    }
    toast('云端数据已同步')
    setTimeout(() => location.reload(), 300)
  } catch (error) {
    toast(`同步失败：${error.message}`)
    alert(`同步失败：${error.message}`)
  } finally {
    if (btn) {
      btn.disabled = false
      btn.textContent = '同步云端'
    }
  }
}

async function apiRequest(path, options = {}) {
  const config = getAdminApiConfig()
  if (!config.baseUrl || !config.token) throw new Error('请先配置 API 地址和 ADMIN_TOKEN')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 40000)
  const response = await fetch(`${config.baseUrl}${path}`, {
    ...options,
    signal: controller.signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.token}`,
      ...(options.headers || {})
    }
  }).finally(() => clearTimeout(timer))
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`)
  return data
}

async function updateRemoteTask(taskId, patch) {
  if (!hasAdminApi()) return false
  await apiRequest(`/api/admin/tasks/${encodeURIComponent(taskId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch)
  })
  return true
}

async function updateRemoteUser(userId, patch) {
  if (!hasAdminApi()) return false
  await apiRequest(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch)
  })
  return true
}

async function updateRemoteApiConfig(key, patch) {
  if (!hasAdminApi()) return false
  await apiRequest(`/api/admin/api-configs/${encodeURIComponent(key)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch)
  })
  return true
}

async function saveRemotePaletteColor(color) {
  if (!hasAdminApi()) return false
  await apiRequest('/api/admin/palette', {
    method: 'POST',
    body: JSON.stringify(color)
  })
  return true
}

async function saveRemoteSafetyItem(item) {
  if (!hasAdminApi()) return false
  await apiRequest('/api/admin/safety', {
    method: 'POST',
    body: JSON.stringify(item)
  })
  return true
}

async function updateRemoteSafetyItem(id, patch) {
  if (!hasAdminApi()) return false
  await apiRequest(`/api/admin/safety/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch)
  })
  return true
}

async function saveRemoteFeedback(item) {
  if (!hasAdminApi()) return false
  await apiRequest('/api/admin/feedback', {
    method: 'POST',
    body: JSON.stringify(item)
  })
  return true
}

async function updateRemoteFeedback(id, patch) {
  if (!hasAdminApi()) return false
  await apiRequest(`/api/admin/feedback/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch)
  })
  return true
}

async function saveRemoteAnnouncement(item) {
  if (!hasAdminApi()) return false
  await apiRequest('/api/admin/announcements', {
    method: 'POST',
    body: JSON.stringify(item)
  })
  return true
}

async function updateRemoteAnnouncement(id, patch) {
  if (!hasAdminApi()) return false
  await apiRequest(`/api/admin/announcements/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch)
  })
  return true
}

async function deleteRemoteAnnouncement(id) {
  if (!hasAdminApi()) return false
  await apiRequest(`/api/admin/announcements/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  })
  return true
}

async function updateRemoteExperience(id, patch) {
  if (!hasAdminApi()) return false
  await apiRequest(`/api/admin/experience/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch)
  })
  return true
}

async function clearRemoteLogs() {
  if (!hasAdminApi()) return false
  await apiRequest('/api/admin/logs', { method: 'DELETE' })
  return true
}

async function importJsonFiles(event) {
  const files = Array.from(event.target.files || [])
  for (const file of files) {
    const text = await file.text()
    const data = JSON.parse(text)
    mergeImportedData(detectDataSet(data, file.name))
  }
  addLog('import', `导入 ${files.length} 个 JSON 文件`)
  toast('数据导入完成')
  location.reload()
}

function detectDataSet(data, fileName) {
  if (Array.isArray(data)) {
    const key = detectCollectionKey(data, fileName)
    return { [key]: data }
  }
  if (data && typeof data === 'object') {
    return {
      generation_tasks: arr(data.generation_tasks || data.tasks),
      user_patterns: arr(data.user_patterns || data.patterns),
      user_profiles: arr(data.user_profiles || data.users),
      palette_colors: arr(data.palette_colors || data.colors || data.markColors),
      safety_items: arr(data.safety_items || data.safety),
      feedback_items: arr(data.feedback_items || data.feedback),
      app_announcements: arr(data.app_announcements || data.announcements),
      experience_events: arr(data.experience_events || data.experience),
      api_configs: arr(data.api_configs || data.apis),
      logs: arr(data.logs)
    }
  }
  return {}
}

function detectCollectionKey(rows, fileName) {
  const name = String(fileName || '').toLowerCase()
  const first = rows[0] || {}
  if (name.includes('profile') || first.generationCount !== undefined || first.memberLevel !== undefined) return 'user_profiles'
  if (name.includes('pattern') || first.patternId !== undefined || first.size !== undefined) return 'user_patterns'
  if (name.includes('palette') || first.hex !== undefined || first.rgb !== undefined) return 'palette_colors'
  if (name.includes('safety') || first.riskLevel !== undefined) return 'safety_items'
  if (name.includes('feedback') || first.message !== undefined) return 'feedback_items'
  if (name.includes('announcement') || first.showRule !== undefined || first.targetPage !== undefined) return 'app_announcements'
  if (name.includes('experience') || first.eventName !== undefined || first.level !== undefined) return 'experience_events'
  if (name.includes('api') || first.costPerCall !== undefined) return 'api_configs'
  if (name.includes('log') || first.action !== undefined) return 'logs'
  return 'generation_tasks'
}

function mergeImportedData(data) {
  updateStore((store) => {
    Object.keys(initialStore).forEach((key) => {
      if (Array.isArray(data[key]) && data[key].length) {
        store[key] = dedupe(store[key].concat(data[key]), key)
      }
    })
  })
}

function dedupe(rows, key) {
  const map = new Map()
  rows.forEach((row, index) => {
    const id = rowId(row, key, index)
    map.set(id, row)
  })
  return Array.from(map.values())
}

function rowId(row, key, index) {
  if (key === 'user_profiles') return row.openid || row.userId || row._id || `user_${index}`
  if (key === 'palette_colors') return row.code || row._id || `color_${index}`
  if (key === 'api_configs') return row.key || row.name || `api_${index}`
  if (key === 'feedback_items') return row.id || row._id || `feedback_${index}`
  if (key === 'app_announcements') return row.id || row._id || `announcement_${index}`
  if (key === 'experience_events') return row.id || row._id || `${row.eventName || 'event'}_${row.createdAt || index}`
  if (key === 'logs') return row.id || `${row.action}_${row.createdAt}_${index}`
  return row.taskId || row.patternId || row._id || `${key}_${index}`
}

function exportAllData() {
  downloadJson('bead_factory_admin_export.json', getStore())
}

function downloadJson(fileName, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
}

function addLog(action, message, level = 'info') {
  updateStore((store) => {
    store.logs.unshift({
      id: `${action}_${Date.now()}`,
      action,
      message,
      level,
      createdAt: Date.now()
    })
    store.logs = store.logs.slice(0, 500)
  })
}

function sampleData() {
  return {
    generation_tasks: [
      { taskId: 'local_real_001', userId: 'local_user_demo', openid: 'o_demo_001', status: 'success', patternSize: '50x50', colorCount: 24, beadCount: 2500, backgroundRemovalStatus: 'success', uploadMode: 'cloud', createdAt: Date.now() - 3600000 },
      { taskId: 'manual_real_002', userId: 'local_user_demo', openid: 'o_demo_001', status: 'success', patternSize: '16x16', colorCount: 5, beadCount: 256, backgroundRemovalStatus: 'manual', uploadMode: 'manual', createdAt: Date.now() - 1800000 },
      { taskId: 'local_real_003', userId: 'local_user_2', status: 'failed', patternSize: '80x80', colorCount: 0, beadCount: 6400, backgroundRemovalStatus: 'skipped', uploadMode: 'cloud', failureReason: 'canvasGetImageData failed', createdAt: Date.now() - 600000 }
    ],
    user_patterns: [
      { taskId: 'local_real_001', userId: 'local_user_demo', size: '50x50', colors: 24, beadCount: 2500, createdAt: Date.now() - 3000000 },
      { taskId: 'manual_real_002', userId: 'local_user_demo', size: '16x16', colors: 5, beadCount: 256, createdAt: Date.now() - 1200000 }
    ],
    user_profiles: [
      { userId: 'local_user_demo', openid: 'o_demo_001', nickname: '豆豆玩家', avatarUrl: '', profileStatus: 'profiled', status: 'active', memberLevel: 'pro', memberExpireAt: Date.now() + 86400000 * 30, generationCount: 8, savedCount: 3, lastLoginAt: Date.now(), updatedAt: Date.now() },
      { userId: 'local_user_2', openid: '', nickname: '', avatarUrl: '', profileStatus: 'anonymous', status: 'active', memberLevel: 'free', generationCount: 2, savedCount: 0, updatedAt: Date.now() - 86400000 }
    ],
    palette_colors: [
      { code: 'H7', name: 'H7', hex: '#010101', family: 'black', recommended: true },
      { code: 'P1', name: 'P1', hex: '#FCF7F8', family: 'white', recommended: true },
      { code: 'G3', name: 'G3', hex: '#F1C4A5', family: 'skin', recommended: true }
    ],
    safety_items: [
      { id: 'safe_1', taskId: 'local_real_003', status: 'pending', riskLevel: 'medium', reason: '低清复杂背景', createdAt: Date.now() - 400000 }
    ],
    feedback_items: [
      { id: 'fb_1', userId: 'local_user_demo', type: 'bug', status: 'open', message: '希望导出按钮更明显', createdAt: Date.now() - 200000 }
    ]
  }
}

function calculateStats(store = getStore()) {
  const total = store.generation_tasks.length
  const success = store.generation_tasks.filter(isSuccessTask).length
  const failed = store.generation_tasks.filter(isFailedTask).length
  const segmentSuccess = store.generation_tasks.filter((task) => task.backgroundRemovalStatus === 'success').length
  const cloudUploads = store.generation_tasks.filter((task) => task.uploadMode === 'cloud').length
  const apiConfigs = store.api_configs || []
  const segmentApi = apiConfigs.find((item) => item.key === 'aliyun_segment') || { costPerCall: 0.03 }
  const storageApi = apiConfigs.find((item) => item.key === 'cloud_storage') || { costPerCall: 0.002 }
  return {
    total,
    success,
    failed,
    patterns: store.user_patterns.length,
    users: store.user_profiles.length,
    segmentSuccess,
    cloudUploads,
    estimatedCost: segmentSuccess * Number(segmentApi.costPerCall || 0) + cloudUploads * Number(storageApi.costPerCall || 0)
  }
}

function statusBadge(value) {
  const status = String(value || '').toLowerCase()
  if (status === 'success' || status === 'resolved' || status === 'enabled') return '<span class="status success">成功</span>'
  if (status.includes('fail') || status === 'blocked' || status === 'disabled') return '<span class="status failed">失败</span>'
  if (status === 'pending' || status === 'open') return '<span class="status pending">待处理</span>'
  return '<span class="status processing">处理中</span>'
}

function isSuccessTask(task) { return String(task.status || '').toLowerCase() === 'success' }
function isFailedTask(task) { return String(task.status || '').toLowerCase().includes('fail') }
function arr(value) { return Array.isArray(value) ? value : [] }
function fmt(value) { return value === undefined || value === null || value === '' ? '-' : String(value) }
function money(value) { return `¥${Number(value || 0).toFixed(2)}` }
function time(value) {
  const n = Number(value)
  if (!n) return '-'
  const d = new Date(n)
  return `${d.getMonth() + 1}-${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
function html(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}
function toast(message) {
  const el = document.getElementById('toast')
  if (!el) return
  el.textContent = message
  el.classList.add('show')
  setTimeout(() => el.classList.remove('show'), 1800)
}
