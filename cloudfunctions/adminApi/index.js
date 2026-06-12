const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const COLLECTIONS = {
  tasks: 'generation_tasks',
  patterns: 'user_patterns',
  users: 'user_profiles',
  palette: 'palette_colors',
  safety: 'safety_items',
  feedback: 'feedback_items',
  api: 'api_configs',
  logs: 'logs',
  announcements: 'app_announcements',
  experience: 'experience_events'
}

exports.main = async (event = {}) => {
  if (isHttpEvent(event)) return handleHttp(event)

  const adminToken = process.env.ADMIN_TOKEN || ''
  if (!adminToken) return { ok: false, error: 'ADMIN_TOKEN is not configured' }
  if ((event.adminToken || event.token) !== adminToken) return { ok: false, error: 'Unauthorized' }

  const action = event.action || ''
  const payload = event.payload || {}

  if (action === 'snapshot') return snapshot()
  if (action === 'debug') return debug()
  if (action === 'updateTask') return updateByAnyId(COLLECTIONS.tasks, ['taskId', '_id'], payload.taskId, payload.patch)
  if (action === 'updateUser') return updateByAnyId(COLLECTIONS.users, ['userId', 'openid', '_id'], payload.userId, payload.patch)
  if (action === 'userDetail') return userDetail(payload.userId)
  if (action === 'upsertPalette') return upsertById(COLLECTIONS.palette, 'code', payload.color && payload.color.code, payload.color)
  if (action === 'createSafety') return upsertById(COLLECTIONS.safety, 'id', payload.item && payload.item.id, payload.item)
  if (action === 'updateSafety') return updateByAnyId(COLLECTIONS.safety, ['id', '_id'], payload.id, payload.patch)
  if (action === 'createFeedback') return upsertById(COLLECTIONS.feedback, 'id', payload.item && payload.item.id, payload.item)
  if (action === 'updateFeedback') return updateByAnyId(COLLECTIONS.feedback, ['id', '_id'], payload.id, payload.patch)
  if (action === 'upsertAnnouncement') return upsertById(COLLECTIONS.announcements, 'id', payload.item && payload.item.id, payload.item)
  if (action === 'updateAnnouncement') return updateByAnyId(COLLECTIONS.announcements, ['id', '_id'], payload.id, payload.patch)
  if (action === 'deleteAnnouncement') return deleteByAnyId(COLLECTIONS.announcements, ['id', '_id'], payload.id)
  if (action === 'updateExperience') return updateByAnyId(COLLECTIONS.experience, ['id', '_id'], payload.id, payload.patch)
  if (action === 'experienceSummary') return experienceSummary()
  if (action === 'updateApiConfig') return upsertById(COLLECTIONS.api, 'key', payload.key, { key: payload.key, ...(payload.patch || {}), updatedAt: Date.now() })
  if (action === 'clearLogs') return clearLogs()
  if (action === 'cost') return cost()

  return { ok: false, error: 'unsupported_action' }
}

async function handleHttp(event) {
  const method = String(event.httpMethod || event.method || '').toUpperCase()
  const path = normalizePath(event.path || event.rawPath || '')
  const headers = lowerHeaders(event.headers || {})

  if (method === 'OPTIONS') return http(204, '')

  const token = String(headers.authorization || '').replace(/^Bearer\s+/i, '')
  const adminToken = process.env.ADMIN_TOKEN || ''
  if (!adminToken) return http(500, { error: 'ADMIN_TOKEN is not configured' })
  if (token !== adminToken) return http(401, { error: 'Unauthorized' })

  try {
    const body = parseBody(event.body)
    if (method === 'GET' && path.endsWith('/api/admin/snapshot')) return http(200, (await snapshot()).data)
    if (method === 'GET' && path.endsWith('/api/admin/debug')) return http(200, { ok: true, ...(await debug()).data })
    if (method === 'GET' && path.endsWith('/api/admin/tasks')) return http(200, { data: (await snapshot()).data.generation_tasks || [] })
    if (method === 'PATCH' && /\/api\/admin\/tasks\/[^/]+$/.test(path)) {
      return http(200, await updateByAnyId(COLLECTIONS.tasks, ['taskId', '_id'], decodeURIComponent(path.split('/').pop()), body))
    }
    if (method === 'GET' && path.endsWith('/api/admin/users')) return http(200, { data: (await snapshot()).data.user_profiles || [] })
    if (method === 'GET' && /\/api\/admin\/users\/[^/]+\/detail$/.test(path)) {
      const parts = path.split('/')
      return http(200, await userDetail(decodeURIComponent(parts[parts.length - 2])))
    }
    if (method === 'PATCH' && /\/api\/admin\/users\/[^/]+$/.test(path)) {
      return http(200, await updateByAnyId(COLLECTIONS.users, ['userId', 'openid', '_id'], decodeURIComponent(path.split('/').pop()), body))
    }
    if (method === 'GET' && path.endsWith('/api/admin/patterns')) return http(200, { data: (await snapshot()).data.user_patterns || [] })
    if (method === 'GET' && path.endsWith('/api/admin/palette')) return http(200, { data: (await snapshot()).data.palette_colors || [] })
    if (method === 'POST' && path.endsWith('/api/admin/palette')) return http(200, await upsertById(COLLECTIONS.palette, 'code', body.code, body))
    if (method === 'GET' && path.endsWith('/api/admin/safety')) return http(200, { data: (await snapshot()).data.safety_items || [] })
    if (method === 'POST' && path.endsWith('/api/admin/safety')) {
      const id = body.id || `safe_${Date.now()}`
      return http(200, await upsertById(COLLECTIONS.safety, 'id', id, { ...body, id }))
    }
    if (method === 'PATCH' && /\/api\/admin\/safety\/[^/]+$/.test(path)) {
      return http(200, await updateByAnyId(COLLECTIONS.safety, ['id', '_id'], decodeURIComponent(path.split('/').pop()), body))
    }
    if (method === 'GET' && path.endsWith('/api/admin/feedback')) return http(200, { data: (await snapshot()).data.feedback_items || [] })
    if (method === 'POST' && path.endsWith('/api/admin/feedback')) {
      const id = body.id || `fb_${Date.now()}`
      return http(200, await upsertById(COLLECTIONS.feedback, 'id', id, { ...body, id }))
    }
    if (method === 'PATCH' && /\/api\/admin\/feedback\/[^/]+$/.test(path)) {
      return http(200, await updateByAnyId(COLLECTIONS.feedback, ['id', '_id'], decodeURIComponent(path.split('/').pop()), body))
    }
    if (method === 'GET' && path.endsWith('/api/admin/announcements')) return http(200, { data: (await snapshot()).data.app_announcements || [] })
    if (method === 'POST' && path.endsWith('/api/admin/announcements')) {
      const id = body.id || `ann_${Date.now()}`
      return http(200, await upsertById(COLLECTIONS.announcements, 'id', id, { ...body, id }))
    }
    if (method === 'PATCH' && /\/api\/admin\/announcements\/[^/]+$/.test(path)) {
      return http(200, await updateByAnyId(COLLECTIONS.announcements, ['id', '_id'], decodeURIComponent(path.split('/').pop()), body))
    }
    if (method === 'DELETE' && /\/api\/admin\/announcements\/[^/]+$/.test(path)) {
      return http(200, await deleteByAnyId(COLLECTIONS.announcements, ['id', '_id'], decodeURIComponent(path.split('/').pop())))
    }
    if (method === 'GET' && path.endsWith('/api/admin/experience')) return http(200, { data: (await snapshot()).data.experience_events || [] })
    if (method === 'GET' && path.endsWith('/api/admin/experience/summary')) return http(200, (await experienceSummary()).data)
    if (method === 'PATCH' && /\/api\/admin\/experience\/[^/]+$/.test(path)) {
      return http(200, await updateByAnyId(COLLECTIONS.experience, ['id', '_id'], decodeURIComponent(path.split('/').pop()), body))
    }
    if (method === 'GET' && path.endsWith('/api/admin/api-configs')) return http(200, { data: (await snapshot()).data.api_configs || [] })
    if (method === 'PATCH' && /\/api\/admin\/api-configs\/[^/]+$/.test(path)) {
      const key = decodeURIComponent(path.split('/').pop())
      return http(200, await upsertById(COLLECTIONS.api, 'key', key, { key, ...body, updatedAt: Date.now() }))
    }
    if (method === 'GET' && path.endsWith('/api/admin/logs')) return http(200, { data: (await snapshot()).data.logs || [] })
    if (method === 'DELETE' && path.endsWith('/api/admin/logs')) return http(200, await clearLogs())
    if (method === 'GET' && path.endsWith('/api/admin/cost')) return http(200, (await cost()).data)

    return http(404, { error: 'Not Found', path, method })
  } catch (error) {
    return http(500, { error: error.message || 'Internal Server Error', detail: normalizeError(error) })
  }
}

async function snapshot() {
  const data = {}
  const errors = {}
  await Promise.all(Object.values(COLLECTIONS).map(async (name) => {
    try {
      data[name] = await list(name, snapshotLimit(name))
    } catch (error) {
      data[name] = []
      errors[name] = normalizeError(error)
    }
  }))
  data.__errors = errors
  return { ok: true, data }
}

async function debug() {
  const collections = {}
  await Promise.all(Object.values(COLLECTIONS).map(async (name) => {
    try {
      const rows = await list(name, 20)
      collections[name] = { ok: true, count: rows.length }
    } catch (error) {
      collections[name] = { ok: false, error: normalizeError(error).message }
    }
  }))
  return { ok: true, data: { collections } }
}

async function userDetail(userId) {
  if (!userId) return { ok: false, error: 'user_id_required' }
  const user = await findByAnyId(COLLECTIONS.users, ['userId', 'openid', '_id'], userId)
  if (!user) return { ok: false, error: 'record_not_found' }
  const relatedIds = [user.userId, user.openid, user._id].filter(Boolean)
  const tasks = (await list(COLLECTIONS.tasks, 300))
    .filter((task) => relatedIds.includes(task.userId) || relatedIds.includes(task.openid))
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
    .slice(0, 20)
  const patterns = (await list(COLLECTIONS.patterns, 300))
    .filter((pattern) => relatedIds.includes(pattern.userId) || relatedIds.includes(pattern.openid))
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
    .slice(0, 20)
  return {
    ok: true,
    data: { user, tasks, patterns }
  }
}

async function list(collectionName, limit = 100) {
  const db = cloud.database()
  const batchSize = Math.min(Math.max(Number(limit) || 100, 1), 100)
  const rows = []

  try {
    while (rows.length < limit) {
      const result = await db.collection(collectionName)
        .skip(rows.length)
        .limit(Math.min(batchSize, limit - rows.length))
        .get()
      const batch = result.data || []
      rows.push(...batch)
      if (batch.length < batchSize) break
    }
    return rows
  } catch (error) {
    if (isCollectionMissing(error)) return []
    throw error
  }
}

async function updateByAnyId(collectionName, fields, value, patch = {}) {
  if (!value) return { ok: false, error: 'id_required' }
  const db = cloud.database()
  const collection = db.collection(collectionName)
  for (const field of fields) {
    if (field === '_id') {
      try {
        await collection.doc(value).update({ data: { ...patch, updatedAt: Date.now() } })
        await addLog(`update_${collectionName}`, `更新 ${collectionName}/${value}`)
        return { ok: true }
      } catch (error) {
        continue
      }
    }
    const found = await collection.where({ [field]: value }).limit(1).get()
    if (found.data && found.data[0] && found.data[0]._id) {
      await collection.doc(found.data[0]._id).update({ data: { ...patch, updatedAt: Date.now() } })
      await addLog(`update_${collectionName}`, `更新 ${collectionName}/${value}`)
      return { ok: true }
    }
  }
  return { ok: false, error: 'record_not_found' }
}

async function findByAnyId(collectionName, fields, value) {
  if (!value) return null
  const db = cloud.database()
  const collection = db.collection(collectionName)
  for (const field of fields) {
    if (field === '_id') {
      try {
        const found = await collection.doc(value).get()
        if (found.data) return found.data
      } catch (error) {
        continue
      }
    }
    const found = await collection.where({ [field]: value }).limit(1).get()
    if (found.data && found.data[0]) return found.data[0]
  }
  return null
}

async function upsertById(collectionName, field, value, data = {}) {
  if (!value) return { ok: false, error: `${field}_required` }
  const db = cloud.database()
  const collection = db.collection(collectionName)
  await ensureCollection(collectionName)
  const found = await collection.where({ [field]: value }).limit(1).get()
  if (found.data && found.data[0] && found.data[0]._id) {
    await collection.doc(found.data[0]._id).update({ data: { ...data, updatedAt: Date.now() } })
  } else {
    await collection.add({ data: { ...data, createdAt: data.createdAt || Date.now() } })
  }
  await addLog(`upsert_${collectionName}`, `保存 ${collectionName}/${value}`)
  return { ok: true }
}

async function clearLogs() {
  const db = cloud.database()
  let removed = 0
  let guard = 0

  while (guard < 100) {
    guard += 1
    const rows = await list(COLLECTIONS.logs, 100)
    const removableRows = rows.filter((row) => row._id)
    if (!removableRows.length) break

    await Promise.all(removableRows.map((row) => db.collection(COLLECTIONS.logs).doc(row._id).remove()))
    removed += removableRows.length
    if (rows.length < 100) break
  }

  return { ok: true, removed }
}

async function deleteByAnyId(collectionName, fields, value) {
  if (!value) return { ok: false, error: 'id_required' }
  const db = cloud.database()
  const collection = db.collection(collectionName)
  for (const field of fields) {
    if (field === '_id') {
      try {
        const doc = await collection.doc(value).get()
        if (!doc.data) continue
        await collection.doc(value).remove()
        await addLog(`delete_${collectionName}`, `删除 ${collectionName}/${value}`)
        return { ok: true }
      } catch (error) {
        continue
      }
    }
    const found = await collection.where({ [field]: value }).limit(1).get()
    if (found.data && found.data[0] && found.data[0]._id) {
      await collection.doc(found.data[0]._id).remove()
      await addLog(`delete_${collectionName}`, `删除 ${collectionName}/${value}`)
      return { ok: true }
    }
  }
  return { ok: false, error: 'record_not_found' }
}

async function experienceSummary() {
  const events = await list(COLLECTIONS.experience, 1000)
  const todayStart = getTodayStart()
  const todayEvents = events.filter((item) => Number(item.createdAt || 0) >= todayStart)
  const errors = todayEvents.filter((item) => item.level === 'error')
  return {
    ok: true,
    data: {
      todayEvents: todayEvents.length,
      todayErrors: errors.length,
      generationFailures: errors.filter((item) => item.eventName === 'pattern_generate_failed').length,
      canvasFailures: errors.filter((item) => /canvas/i.test(`${item.eventName} ${item.message}`)).length,
      exportFailures: errors.filter((item) => item.eventName === 'png_export_failed').length,
      pendingFeedback: (await list(COLLECTIONS.feedback, 1000)).filter((item) => item.status !== 'resolved' && item.status !== 'ignored').length
    }
  }
}

function getTodayStart() {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

async function cost() {
  const tasks = await list(COLLECTIONS.tasks, 1000)
  const configs = await list(COLLECTIONS.api, 100)
  const segmentApi = configs.find((item) => item.key === 'aliyun_segment') || { costPerCall: 0.03 }
  const storageApi = configs.find((item) => item.key === 'cloud_storage') || { costPerCall: 0.002 }
  const segmentSuccess = tasks.filter((task) => task.backgroundRemovalStatus === 'success').length
  const cloudUploads = tasks.filter((task) => task.uploadMode === 'cloud').length
  return {
    ok: true,
    data: {
      segmentSuccess,
      cloudUploads,
      estimatedCost: segmentSuccess * Number(segmentApi.costPerCall || 0) + cloudUploads * Number(storageApi.costPerCall || 0)
    }
  }
}

async function addLog(action, message, level = 'info') {
  await ensureCollection(COLLECTIONS.logs)
  await cloud.database().collection(COLLECTIONS.logs).add({
    data: {
      action,
      message,
      level,
      createdAt: Date.now()
    }
  })
}

async function ensureCollection(collectionName) {
  const db = cloud.database()
  try {
    await db.createCollection(collectionName)
  } catch (error) {
    if (!isCollectionExists(error)) throw error
  }
}

function snapshotLimit(collectionName) {
  if (collectionName === COLLECTIONS.logs) return 500
  if (collectionName === COLLECTIONS.palette) return 500
  return 1000
}

function isCollectionMissing(error) {
  const message = String((error && (error.message || error.errMsg)) || '')
  const code = error && (error.code || error.errCode)
  return code === -502005 || /collection.*not.*exist|not.*found|does not exist/i.test(message)
}

function isCollectionExists(error) {
  const message = String((error && (error.message || error.errMsg)) || '')
  const code = error && (error.code || error.errCode)
  return code === -501001 || /exist|already/i.test(message)
}

function normalizeError(error) {
  return {
    message: error && (error.message || error.errMsg) ? (error.message || error.errMsg) : String(error || ''),
    code: error && (error.code || error.errCode) ? (error.code || error.errCode) : ''
  }
}

function isHttpEvent(event) {
  return Boolean(event && (event.httpMethod || event.method || event.headers || event.rawPath))
}

function lowerHeaders(headers) {
  const result = {}
  Object.keys(headers || {}).forEach((key) => {
    result[String(key).toLowerCase()] = headers[key]
  })
  return result
}

function normalizePath(path) {
  const value = String(path || '')
  if (!value) return ''
  return value.startsWith('/') ? value : `/${value}`
}

function parseBody(body) {
  if (!body) return {}
  if (typeof body === 'object') return body
  try {
    return JSON.parse(body)
  } catch (error) {
    return {}
  }
}

function http(statusCode, data) {
  return {
    statusCode,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
      'Content-Type': 'application/json; charset=utf-8'
    },
    body: typeof data === 'string' ? data : JSON.stringify(data)
  }
}
