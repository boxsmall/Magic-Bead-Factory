const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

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

exports.main = async () => {
  const db = cloud.database()
  const results = []

  for (const name of COLLECTIONS) {
    try {
      await db.createCollection(name)
      results.push({ name, status: 'created' })
    } catch (error) {
      const message = error && error.message ? error.message : String(error || '')
      const code = error && (error.errCode || error.code)
      const exists = /exist|already/i.test(message) || code === -501001
      results.push({
        name,
        status: exists ? 'exists' : 'failed',
        code: code || '',
        message
      })
    }
  }

  return {
    ok: results.every((item) => item.status === 'created' || item.status === 'exists'),
    results
  }
}
