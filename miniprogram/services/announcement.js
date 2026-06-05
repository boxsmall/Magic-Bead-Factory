const { ensureCloudDatabaseCollections } = require('./cloudSetup')

const COLLECTION = 'app_announcements'

async function getActiveAnnouncement(pageName) {
  if (!wx.cloud || !wx.cloud.database) return null

  try {
    await ensureCloudDatabaseCollections()
    const now = Date.now()
    const res = await wx.cloud.database()
      .collection(COLLECTION)
      .where({ status: 'active' })
      .limit(20)
      .get()
    const items = (res.data || [])
      .filter((item) => isInTime(item, now))
      .filter((item) => isTargetPage(item, pageName))
      .filter((item) => shouldShow(item))
      .sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0))
    return items[0] || null
  } catch (error) {
    return null
  }
}

function markAnnouncementRead(item) {
  if (!item) return
  const id = item._id || item.id
  if (!id) return
  const rule = item.showRule || 'once'
  if (rule === 'once') {
    wx.setStorageSync(`announcement_read_${id}`, Date.now())
  }
  if (rule === 'daily') {
    wx.setStorageSync(`announcement_daily_${id}_${getTodayKey()}`, Date.now())
  }
}

function isInTime(item, now) {
  const startAt = Number(item.startAt) || 0
  const endAt = Number(item.endAt) || 0
  return (!startAt || now >= startAt) && (!endAt || now <= endAt)
}

function isTargetPage(item, pageName) {
  const target = item.targetPage || 'all'
  return target === 'all' || target === pageName
}

function shouldShow(item) {
  const id = item._id || item.id
  const rule = item.showRule || 'once'
  if (!id || rule === 'every_launch') return true
  if (rule === 'daily') return !wx.getStorageSync(`announcement_daily_${id}_${getTodayKey()}`)
  return !wx.getStorageSync(`announcement_read_${id}`)
}

function getTodayKey() {
  const date = new Date()
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`
}

module.exports = {
  getActiveAnnouncement,
  markAnnouncementRead
}
