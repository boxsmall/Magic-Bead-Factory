const express = require('express')
const path = require('path')
const https = require('https')

const PORT = Number(process.env.PORT || 80)
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || ''
const WECHAT_APPID = process.env.WECHAT_APPID || ''
const WECHAT_APPSECRET = process.env.WECHAT_APPSECRET || ''
const WECHAT_CLOUD_ENV = process.env.WECHAT_CLOUD_ENV || process.env.TCB_ENV_ID || ''
const ADMIN_ORIGIN = process.env.ADMIN_ORIGIN || (process.env.NODE_ENV === 'production' ? '' : '*')
let accessTokenCache = null
const verifyWechatTls = process.env.WECHAT_TLS_INSECURE !== 'true'

process.on('unhandledRejection', (error) => {
  console.error('unhandledRejection', error)
})

process.on('uncaughtException', (error) => {
  console.error('uncaughtException', error)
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

const app = express()
app.use(express.json({ limit: '2mb' }))
app.use('/admin', express.static(path.join(__dirname, 'public', 'admin')))

app.use((req, res, next) => {
  if (ADMIN_ORIGIN) res.setHeader('Access-Control-Allow-Origin', ADMIN_ORIGIN)
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS')
  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return
  }
  next()
})

app.use('/api/admin', (req, res, next) => {
  if (!ADMIN_TOKEN) {
    res.status(500).json({ error: 'ADMIN_TOKEN is not configured' })
    return
  }
  const auth = String(req.headers.authorization || '')
  const token = auth.replace(/^Bearer\s+/i, '')
  if (token !== ADMIN_TOKEN) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }
  next()
})

app.get('/healthz', (req, res) => {
  res.json({
    ok: true,
    service: 'bead-factory-admin-server',
    wechatApi: Boolean(WECHAT_APPID && WECHAT_APPSECRET && WECHAT_CLOUD_ENV)
  })
})

app.get('/', (req, res) => {
  res.redirect('/admin/index.html')
})

app.get('/api/admin/snapshot', asyncRoute(async (req, res) => {
  const result = await callAdminFunction('snapshot')
  res.json(result.data || {})
}))

app.get('/api/admin/debug', asyncRoute(async (req, res) => {
  const result = await callAdminFunction('debug')
  res.json({
    ok: true,
    env: WECHAT_CLOUD_ENV || 'missing',
    ...(result.data || {})
  })
}))

app.get('/api/admin/tasks', asyncRoute(async (req, res) => {
  const result = await callAdminFunction('snapshot')
  res.json({ data: (result.data && result.data.generation_tasks) || [] })
}))

app.patch('/api/admin/tasks/:taskId', asyncRoute(async (req, res) => {
  const taskId = req.params.taskId
  const patch = pick(req.body, ['status', 'retryAt', 'failureReason', 'backgroundRemovalReason'])
  patch.updatedAt = Date.now()
  res.json(await callAdminFunction('updateTask', { taskId, patch }))
}))

app.get('/api/admin/users', asyncRoute(async (req, res) => {
  const result = await callAdminFunction('snapshot')
  res.json({ data: (result.data && result.data.user_profiles) || [] })
}))

app.get('/api/admin/users/:userId/detail', asyncRoute(async (req, res) => {
  res.json(await callAdminFunction('userDetail', { userId: req.params.userId }))
}))

app.patch('/api/admin/users/:userId', asyncRoute(async (req, res) => {
  const userId = req.params.userId
  const patch = pick(req.body, [
    'memberLevel',
    'memberExpireAt',
    'status',
    'blockReason',
    'adminRemark',
    'generationCount',
    'savedCount'
  ])
  patch.updatedAt = Date.now()
  res.json(await callAdminFunction('updateUser', { userId, patch }))
}))

app.get('/api/admin/patterns', asyncRoute(async (req, res) => {
  const result = await callAdminFunction('snapshot')
  res.json({ data: (result.data && result.data.user_patterns) || [] })
}))

app.get('/api/admin/palette', asyncRoute(async (req, res) => {
  const result = await callAdminFunction('snapshot')
  res.json({ data: (result.data && result.data.palette_colors) || [] })
}))

app.post('/api/admin/palette', asyncRoute(async (req, res) => {
  const item = pick(req.body, ['code', 'name', 'hex', 'family', 'recommended'])
  item.createdAt = Date.now()
  res.json(await callAdminFunction('upsertPalette', { color: item }))
}))

app.get('/api/admin/safety', asyncRoute(async (req, res) => {
  const result = await callAdminFunction('snapshot')
  res.json({ data: (result.data && result.data.safety_items) || [] })
}))

app.post('/api/admin/safety', asyncRoute(async (req, res) => {
  const item = pick(req.body, ['id', 'taskId', 'riskLevel', 'reason', 'status'])
  item.id = item.id || `safe_${Date.now()}`
  item.createdAt = Date.now()
  res.json(await callAdminFunction('createSafety', { item }))
}))

app.patch('/api/admin/safety/:id', asyncRoute(async (req, res) => {
  res.json(await callAdminFunction('updateSafety', { id: req.params.id, patch: pick(req.body, ['status', 'reason', 'riskLevel']) }))
}))

app.get('/api/admin/feedback', asyncRoute(async (req, res) => {
  const result = await callAdminFunction('snapshot')
  res.json({ data: (result.data && result.data.feedback_items) || [] })
}))

app.post('/api/admin/feedback', asyncRoute(async (req, res) => {
  const item = pick(req.body, ['id', 'userId', 'type', 'message', 'status'])
  item.id = item.id || `fb_${Date.now()}`
  item.createdAt = Date.now()
  res.json(await callAdminFunction('createFeedback', { item }))
}))

app.patch('/api/admin/feedback/:id', asyncRoute(async (req, res) => {
  res.json(await callAdminFunction('updateFeedback', { id: req.params.id, patch: pick(req.body, ['status', 'message', 'type']) }))
}))

app.get('/api/admin/announcements', asyncRoute(async (req, res) => {
  const result = await callAdminFunction('snapshot')
  res.json({ data: (result.data && result.data.app_announcements) || [] })
}))

app.post('/api/admin/announcements', asyncRoute(async (req, res) => {
  const item = pick(req.body, ['id', 'title', 'content', 'status', 'type', 'priority', 'targetPage', 'showRule', 'buttonText', 'buttonUrl', 'startAt', 'endAt'])
  item.id = item.id || `ann_${Date.now()}`
  item.updatedAt = Date.now()
  res.json(await callAdminFunction('upsertAnnouncement', { item }))
}))

app.patch('/api/admin/announcements/:id', asyncRoute(async (req, res) => {
  res.json(await callAdminFunction('updateAnnouncement', {
    id: req.params.id,
    patch: {
      ...pick(req.body, ['title', 'content', 'status', 'type', 'priority', 'targetPage', 'showRule', 'buttonText', 'buttonUrl', 'startAt', 'endAt']),
      updatedAt: Date.now()
    }
  }))
}))

app.delete('/api/admin/announcements/:id', asyncRoute(async (req, res) => {
  res.json(await callAdminFunction('deleteAnnouncement', { id: req.params.id }))
}))

app.get('/api/admin/experience', asyncRoute(async (req, res) => {
  const result = await callAdminFunction('snapshot')
  res.json({ data: (result.data && result.data.experience_events) || [] })
}))

app.get('/api/admin/experience/summary', asyncRoute(async (req, res) => {
  const result = await callAdminFunction('experienceSummary')
  res.json(result.data || {})
}))

app.patch('/api/admin/experience/:id', asyncRoute(async (req, res) => {
  res.json(await callAdminFunction('updateExperience', { id: req.params.id, patch: pick(req.body, ['status', 'adminRemark']) }))
}))

app.get('/api/admin/api-configs', asyncRoute(async (req, res) => {
  const result = await callAdminFunction('snapshot')
  res.json({ data: (result.data && result.data.api_configs) || [] })
}))

app.patch('/api/admin/api-configs/:key', asyncRoute(async (req, res) => {
  const key = req.params.key
  const patch = pick(req.body, ['status', 'costPerCall', 'dailyLimit'])
  patch.updatedAt = Date.now()
  res.json(await callAdminFunction('updateApiConfig', { key, patch }))
}))

app.get('/api/admin/logs', asyncRoute(async (req, res) => {
  const result = await callAdminFunction('snapshot')
  res.json({ data: (result.data && result.data.logs) || [] })
}))

app.delete('/api/admin/logs', asyncRoute(async (req, res) => {
  res.json(await callAdminFunction('clearLogs'))
}))

app.get('/api/admin/cost', asyncRoute(async (req, res) => {
  const result = await callAdminFunction('cost')
  res.json(result.data || {})
}))

app.use((error, req, res, next) => {
  console.error(error)
  sendServerError(res, error)
})

app.listen(PORT, () => {
  console.log(`admin server listening on ${PORT}`)
})

async function callAdminFunction(action, payload = {}) {
  const accessToken = await getWechatAccessToken()
  const url = `https://api.weixin.qq.com/tcb/invokecloudfunction?access_token=${encodeURIComponent(accessToken)}&env=${encodeURIComponent(WECHAT_CLOUD_ENV)}&name=adminApi`
  const event = JSON.stringify({
    action,
    payload,
    adminToken: ADMIN_TOKEN
  })
  const data = await postJson(url, event)
  if (data.errcode) throw new Error(`invokecloudfunction failed: ${data.errcode} ${data.errmsg || ''}`)
  const response = parseCloudFunctionResponse(data.resp_data)
  if (response.ok === false) throw new Error(response.error || 'adminApi failed')
  return response
}

async function getWechatAccessToken() {
  if (!WECHAT_APPID || !WECHAT_APPSECRET || !WECHAT_CLOUD_ENV) {
    throw new Error('WECHAT_APPID, WECHAT_APPSECRET and WECHAT_CLOUD_ENV are required')
  }
  if (accessTokenCache && accessTokenCache.expiresAt > Date.now() + 60000) {
    return accessTokenCache.token
  }
  const url = `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(WECHAT_APPID)}&secret=${encodeURIComponent(WECHAT_APPSECRET)}`
  const data = await getJson(url)
  if (!data.access_token) throw new Error(`get access_token failed: ${data.errcode || ''} ${data.errmsg || ''}`)
  accessTokenCache = {
    token: data.access_token,
    expiresAt: Date.now() + Number(data.expires_in || 7200) * 1000
  }
  return accessTokenCache.token
}

async function getJson(url) {
  try {
    return await requestJson('GET', url)
  } catch (error) {
    throw enrichFetchError(error, url)
  }
}

async function postJson(url, body) {
  try {
    return await requestJson('POST', url, body)
  } catch (error) {
    throw enrichFetchError(error, url)
  }
}

function requestJson(method, url, body) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url)
    const payload = body || ''
    const req = https.request({
      method,
      hostname: parsed.hostname,
      path: `${parsed.pathname}${parsed.search}`,
      port: parsed.port || 443,
      rejectUnauthorized: verifyWechatTls,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      },
      timeout: 20000
    }, (res) => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => { text += chunk })
      res.on('end', () => {
        let data = {}
        try {
          data = text ? JSON.parse(text) : {}
        } catch (error) {
          data = { raw: text }
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`HTTP ${res.statusCode}`))
          return
        }
        resolve(data)
      })
    })
    req.on('timeout', () => {
      req.destroy(new Error('request timeout'))
    })
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}

function parseCloudFunctionResponse(respData) {
  if (!respData) return {}
  if (typeof respData === 'object') return respData
  try {
    return JSON.parse(respData)
  } catch (error) {
    return { ok: false, error: String(respData) }
  }
}

function pick(source, keys) {
  const result = {}
  keys.forEach((key) => {
    if (source && source[key] !== undefined) result[key] = source[key]
  })
  return result
}

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next)
  }
}

function sendServerError(res, error) {
  const payload = { error: error && error.message ? error.message : 'Internal Server Error' }
  if (process.env.NODE_ENV !== 'production') {
    payload.detail = normalizeError(error)
  }
  res.status(500).json(payload)
}

function normalizeError(error) {
  return {
    message: error && error.message ? error.message : String(error || ''),
    code: error && (error.code || error.errCode || error.statusCode) ? (error.code || error.errCode || error.statusCode) : '',
    cause: error && error.cause ? {
      message: error.cause.message || '',
      code: error.cause.code || '',
      errno: error.cause.errno || '',
      syscall: error.cause.syscall || '',
      address: error.cause.address || '',
      port: error.cause.port || ''
    } : null,
    stack: process.env.NODE_ENV === 'production' ? '' : (error && error.stack ? error.stack : '')
  }
}

function enrichFetchError(error, url) {
  const target = safeUrl(url)
  const cause = error && error.cause ? error.cause : null
  const detail = cause ? `${cause.code || cause.errno || ''} ${cause.syscall || ''} ${cause.address || ''}:${cause.port || ''}`.trim() : ''
  const wrapped = new Error(`fetch failed: ${target}${detail ? ` (${detail})` : ''}`)
  wrapped.cause = cause || error
  return wrapped
}

function safeUrl(url) {
  try {
    const parsed = new URL(url)
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}`
  } catch (error) {
    return String(url || '')
  }
}
