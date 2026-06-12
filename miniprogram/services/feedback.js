const { ensureCloudDatabaseCollections } = require('./cloudSetup')
const { assertSafeImage, assertSafeText } = require('./contentSafety')
const { getLocalUserProfile } = require('./userAccount')

const FEEDBACK_COLLECTION = 'feedback_items'
const CONFIG_COLLECTION = 'api_configs'

async function saveFeedback(payload = {}) {
  const profile = getLocalUserProfile()
  const now = Date.now()
  const content = String(payload.content || '').slice(0, 300)
  const contact = String(payload.contact || '').slice(0, 80)
  await assertSafeText([content, contact].filter(Boolean).join('\n'), {
    source: 'feedback',
    taskId: payload.taskId || '',
    message: '反馈内容可能包含不适宜信息，请修改后再提交'
  })
  const imageResults = await uploadFeedbackImages(payload.images || [], profile)
  for (const image of imageResults) {
    await assertSafeImage(image, {
      source: 'feedback_image',
      taskId: payload.taskId || '',
      message: '反馈图片可能包含不适宜内容，请更换后再提交'
    })
  }
  const data = {
    taskId: payload.taskId || '',
    userId: profile.userId || '',
    openid: profile.openid || '',
    rating: payload.rating || '',
    problemTypes: payload.problemTypes || [],
    content,
    images: imageResults,
    contact,
    status: 'pending',
    sourcePage: payload.sourcePage || 'result',
    updatedAt: now
  }

  if (!wx.cloud || !wx.cloud.database) {
    saveLocalFeedback({ ...data, id: `local_feedback_${now}`, createdAt: now })
    return { ok: false, local: true }
  }

  await ensureCloudDatabaseCollections()
  const db = wx.cloud.database()
  const key = data.taskId && data.openid ? { taskId: data.taskId, openid: data.openid } : null
  const existing = key ? ((await db.collection(FEEDBACK_COLLECTION).where(key).limit(1).get()).data || [])[0] : null
  if (existing && existing._id) {
    await db.collection(FEEDBACK_COLLECTION).doc(existing._id).update({ data })
    return { ok: true, id: existing._id }
  }

  const res = await db.collection(FEEDBACK_COLLECTION).add({
    data: {
      ...data,
      createdAt: now
    }
  })
  return { ok: true, id: res._id }
}

async function getDeveloperContact() {
  if (!wx.cloud || !wx.cloud.database) return {}

  try {
    const res = await wx.cloud.database()
      .collection(CONFIG_COLLECTION)
      .where({ key: 'developer_contact' })
      .limit(1)
      .get()
    const item = res.data && res.data[0]
    return (item && (item.value || item.config || item.data)) || {}
  } catch (error) {
    return {}
  }
}

async function uploadFeedbackImages(images, profile) {
  const list = images.slice(0, 3)
  if (!wx.cloud || !wx.cloud.uploadFile) {
    return list.map((path) => ({ fileId: '', url: path }))
  }

  const safeUserId = String(profile.openid || profile.userId || 'user').replace(/[^\w-]/g, '')
  const results = []
  for (const path of list) {
    const ext = String(path).toLowerCase().includes('.png') ? 'png' : 'jpg'
    const cloudPath = `feedback/${safeUserId}_${Date.now()}_${results.length}.${ext}`
    const res = await wx.cloud.uploadFile({ cloudPath, filePath: path })
    results.push({
      fileId: res.fileID || '',
      url: res.fileID || path
    })
  }
  return results
}

function saveLocalFeedback(item) {
  const list = wx.getStorageSync('local_feedback_items') || []
  wx.setStorageSync('local_feedback_items', [item].concat(list).slice(0, 100))
}

module.exports = {
  getDeveloperContact,
  saveFeedback
}
