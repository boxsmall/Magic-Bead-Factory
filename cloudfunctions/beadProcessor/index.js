const cloud = require('wx-server-sdk')
const {
  processPixelMatrix
} = require('./processor')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

exports.main = async (event) => {
  if (event && event.type === 'setupDatabase') {
    return setupDatabase()
  }

  if (event && event.type === 'getUserContext') {
    const context = cloud.getWXContext()
    return {
      success: true,
      data: {
        openid: context.OPENID || '',
        appid: context.APPID || '',
        unionid: context.UNIONID || ''
      }
    }
  }

  if (!event || event.type !== 'processPixelMatrix') {
    return {
      success: false,
      errorCode: 'unsupported_type',
      errorMessage: 'Only processPixelMatrix, setupDatabase and getUserContext are supported.'
    }
  }

  try {
    const result = processPixelMatrix(event.data || {})
    return {
      success: true,
      data: result
    }
  } catch (error) {
    return {
      success: false,
      errorCode: 'process_failed',
      errorMessage: error.message
    }
  }
}

async function setupDatabase() {
  const db = cloud.database()
  const collections = [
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
  const results = []

  for (const name of collections) {
    try {
      await db.createCollection(name)
      results.push({ name, status: 'created' })
    } catch (error) {
      const message = error && (error.errMsg || error.message) ? (error.errMsg || error.message) : String(error || '')
      const code = error && (error.errCode || error.code)
      const exists = /exist|already|collection.*exists/i.test(message) || code === -501001
      results.push({
        name,
        status: exists ? 'exists' : 'failed',
        code: code || '',
        message
      })
    }
  }

  return {
    success: results.every((item) => item.status === 'created' || item.status === 'exists'),
    data: {
      results
    }
  }
}
