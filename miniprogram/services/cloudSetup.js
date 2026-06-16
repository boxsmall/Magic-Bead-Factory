const SETUP_STORAGE_KEY = 'cloud_db_setup_checked'
const COLLECTIONS = [
  'generation_tasks',
  'user_patterns',
  'user_profiles',
  'app_announcements',
  'experience_events',
  'feedback_items',
  'api_configs',
  'palette_colors',
  'user_available_colors',
  'safety_items',
  'logs'
]

async function ensureCloudDatabaseCollections() {
  const app = getApp()
  const env = app.globalData && app.globalData.env
  if (!env || !wx.cloud) {
    return Promise.resolve({ ok: false, skipped: true })
  }

  const checkedAt = Number(wx.getStorageSync(SETUP_STORAGE_KEY) || 0)
  if (checkedAt && Date.now() - checkedAt < 24 * 60 * 60 * 1000) {
    return Promise.resolve({ ok: true, cached: true })
  }

  const functionResult = await createCollectionsByCloudFunction()
  if (functionResult.ok) {
    wx.setStorageSync(SETUP_STORAGE_KEY, Date.now())
    return functionResult
  }

  const processorResult = await createCollectionsByBeadProcessor()
  if (processorResult.ok) {
    wx.setStorageSync(SETUP_STORAGE_KEY, Date.now())
    return processorResult
  }

  const clientResult = await createCollectionsByClient()
  if (clientResult.ok) {
    wx.setStorageSync(SETUP_STORAGE_KEY, Date.now())
  }

  return clientResult
}

function createCollectionsByCloudFunction() {
  if (!wx.cloud.callFunction) {
    return Promise.resolve({ ok: false, skipped: true })
  }

  return new Promise((resolve) => {
    wx.cloud.callFunction({
      name: 'dbSetup',
      data: {},
      success: (res) => resolve(res.result || { ok: true }),
      fail: (error) => {
        console.warn('cloud database setup function failed:', error)
        resolve({ ok: false, skipped: false, error })
      }
    })
  })
}

function createCollectionsByBeadProcessor() {
  if (!wx.cloud.callFunction) {
    return Promise.resolve({ ok: false, skipped: true })
  }

  return new Promise((resolve) => {
    wx.cloud.callFunction({
      name: 'beadProcessor',
      data: {
        type: 'setupDatabase'
      },
      success: (res) => {
        const result = res.result || {}
        resolve({
          ok: !!result.success,
          skipped: false,
          results: result.data && result.data.results
        })
      },
      fail: (error) => {
        console.warn('beadProcessor database setup failed:', error)
        resolve({ ok: false, skipped: false, error })
      }
    })
  })
}

async function createCollectionsByClient() {
  if (!wx.cloud.database) {
    return { ok: false, skipped: true }
  }

  try {
    const db = wx.cloud.database()
    if (!db || typeof db.createCollection !== 'function') {
      return { ok: false, skipped: true }
    }

    const results = []
    for (const name of COLLECTIONS) {
      results.push(await createClientCollection(db, name))
    }

    return {
      ok: results.every((item) => item.status === 'created' || item.status === 'exists'),
      results
    }
  } catch (error) {
    console.warn('cloud database setup client failed:', error)
    return { ok: false, skipped: false, error }
  }
}

async function createClientCollection(db, name) {
  try {
    await db.createCollection(name)
    return { name, status: 'created' }
  } catch (error) {
    const message = error && (error.errMsg || error.message) ? (error.errMsg || error.message) : String(error || '')
    const code = error && (error.errCode || error.code)
    const exists = /exist|already|collection.*exists/i.test(message) || code === -501001
    return {
      name,
      status: exists ? 'exists' : 'failed',
      code: code || '',
      message
    }
  }
}

module.exports = {
  ensureCloudDatabaseCollections
}
