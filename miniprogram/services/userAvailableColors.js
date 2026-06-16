const { ensureCloudDatabaseCollections } = require('./cloudSetup')
const { getLocalUserProfile } = require('./userAccount')

const STORAGE_KEY = 'user_available_colors'
const COLLECTION = 'user_available_colors'

function getAvailableColorCodes(brandId) {
  const record = getAllAvailableColors()[brandId] || {}
  return Object.keys(record).filter((code) => record[code] && record[code].enabled !== false)
}

function getAllAvailableColors() {
  try {
    return wx.getStorageSync(STORAGE_KEY) || {}
  } catch (error) {
    return {}
  }
}

function isColorAvailable(brandId, colorCode) {
  const record = getAllAvailableColors()[brandId] || {}
  return !!(record[colorCode] && record[colorCode].enabled !== false)
}

function toggleAvailableColor(brandId, colorCode) {
  const nextEnabled = !isColorAvailable(brandId, colorCode)
  setAvailableColor(brandId, colorCode, nextEnabled)
  return nextEnabled
}

function setAvailableColor(brandId, colorCode, enabled) {
  const targetBrand = String(brandId || '')
  const targetCode = String(colorCode || '')
  if (!targetBrand || !targetCode) return getAvailableColorCodes(targetBrand)

  const all = getAllAvailableColors()
  all[targetBrand] = all[targetBrand] || {}
  all[targetBrand][targetCode] = {
    brandId: targetBrand,
    colorCode: targetCode,
    enabled: enabled !== false,
    updatedAt: Date.now()
  }
  wx.setStorageSync(STORAGE_KEY, all)
  syncAvailableColor(all[targetBrand][targetCode])
  return getAvailableColorCodes(targetBrand)
}

function saveAvailableColorCodes(brandId, colorCodes) {
  const targetBrand = String(brandId || '')
  if (!targetBrand) return []

  const codeSet = (colorCodes || []).reduce((set, code) => {
    const value = String(code || '')
    if (value) set[value] = true
    return set
  }, {})
  const all = getAllAvailableColors()
  all[targetBrand] = {}
  Object.keys(codeSet).forEach((code) => {
    all[targetBrand][code] = {
      brandId: targetBrand,
      colorCode: code,
      enabled: true,
      updatedAt: Date.now()
    }
  })
  wx.setStorageSync(STORAGE_KEY, all)
  syncAvailableColorBatch(targetBrand, all[targetBrand])
  return Object.keys(codeSet)
}

async function syncAvailableColor(record) {
  if (!record || !record.brandId || !record.colorCode || !isCloudReady()) return { ok: false, skipped: true }
  try {
    await ensureCloudDatabaseCollections()
    const profile = getLocalUserProfile()
    const db = wx.cloud.database()
    await db.collection(COLLECTION).add({
      data: {
        ...record,
        userId: profile.userId || '',
        openid: profile.openid || ''
      }
    })
    return { ok: true }
  } catch (error) {
    return { ok: false, skipped: false, error }
  }
}

async function syncAvailableColorBatch(brandId, records) {
  const entries = Object.keys(records || {}).map((code) => records[code])
  for (const entry of entries.slice(0, 200)) {
    await syncAvailableColor(entry)
  }
  return { ok: true, brandId, count: entries.length }
}

function isCloudReady() {
  const app = getApp()
  return !!(app.globalData && app.globalData.env && wx.cloud && wx.cloud.database)
}

module.exports = {
  getAvailableColorCodes,
  getAllAvailableColors,
  isColorAvailable,
  toggleAvailableColor,
  setAvailableColor,
  saveAvailableColorCodes
}
