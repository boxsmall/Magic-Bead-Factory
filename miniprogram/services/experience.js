const { ensureCloudDatabaseCollections } = require('./cloudSetup')
const { getLocalUserProfile } = require('./userAccount')

const EVENT_COLLECTION = 'experience_events'
const QUEUE_KEY = 'experience_event_queue'

function trackEvent(eventName, payload = {}) {
  return saveExperienceEvent({
    eventName,
    level: payload.level || 'info',
    message: payload.message || '',
    detail: payload.detail || {},
    taskId: payload.taskId || '',
    page: payload.page || getCurrentPagePath(),
    source: payload.source || 'miniprogram'
  })
}

function trackError(eventName, error, payload = {}) {
  const message = error && (error.errMsg || error.message)
    ? (error.errMsg || error.message)
    : String(error || payload.message || 'unknown error')
  return saveExperienceEvent({
    eventName,
    level: 'error',
    message,
    detail: {
      ...(payload.detail || {}),
      errMsg: message
    },
    taskId: payload.taskId || '',
    page: payload.page || getCurrentPagePath(),
    source: payload.source || 'miniprogram'
  })
}

async function saveExperienceEvent(event) {
  const profile = getLocalUserProfile()
  const data = {
    ...event,
    userId: profile.userId || '',
    openid: profile.openid || '',
    clientInfo: getClientInfo(),
    createdAt: Date.now()
  }

  if (!wx.cloud || !wx.cloud.database) {
    enqueue(data)
    return { ok: false, queued: true }
  }

  try {
    await ensureCloudDatabaseCollections()
    await wx.cloud.database().collection(EVENT_COLLECTION).add({ data })
    return { ok: true }
  } catch (error) {
    enqueue(data)
    return { ok: false, queued: true, error }
  }
}

async function flushExperienceQueue() {
  const queue = wx.getStorageSync(QUEUE_KEY) || []
  if (!queue.length || !wx.cloud || !wx.cloud.database) return { ok: true, count: 0 }

  const remain = []
  for (const item of queue) {
    try {
      await wx.cloud.database().collection(EVENT_COLLECTION).add({ data: item })
    } catch (error) {
      remain.push(item)
    }
  }
  wx.setStorageSync(QUEUE_KEY, remain.slice(-50))
  return { ok: remain.length === 0, count: queue.length - remain.length }
}

function enqueue(event) {
  const queue = wx.getStorageSync(QUEUE_KEY) || []
  queue.push(event)
  wx.setStorageSync(QUEUE_KEY, queue.slice(-50))
}

function getClientInfo() {
  try {
    return wx.getDeviceInfo ? wx.getDeviceInfo() : wx.getSystemInfoSync()
  } catch (error) {
    return {}
  }
}

function getCurrentPagePath() {
  const pages = getCurrentPages()
  const page = pages && pages[pages.length - 1]
  return page ? page.route : ''
}

module.exports = {
  flushExperienceQueue,
  trackError,
  trackEvent
}
