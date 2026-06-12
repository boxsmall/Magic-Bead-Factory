const REJECTED_ERROR_CODE = 'content_safety_rejected'

async function assertSafeText(content, options = {}) {
  const text = String(content || '').trim()
  if (!text) return { safe: true, skipped: true, reason: 'empty_text' }

  const result = await checkContentSafety({
    type: 'checkText',
    content: text,
    source: options.source || '',
    taskId: options.taskId || '',
    scene: options.scene || 2
  })
  assertSafetyResult(result, options.message || '内容包含不适宜信息，请修改后再提交')
  return result
}

async function assertSafeImage(image, options = {}) {
  const fileId = image && (image.fileId || image.fileID || image.avatarFileId || image.url || image.avatarUrl || '')
  const mediaUrl = image && (image.mediaUrl || image.url || image.avatarUrl || '')
  if (!fileId && !mediaUrl) return { safe: true, skipped: true, reason: 'empty_image' }

  const result = await checkContentSafety({
    type: 'checkImage',
    fileId: isCloudFileId(fileId) ? fileId : '',
    mediaUrl: !isCloudFileId(fileId) ? mediaUrl : '',
    source: options.source || '',
    taskId: options.taskId || '',
    scene: options.scene || 2
  })
  assertSafetyResult(result, options.message || '图片可能包含不适宜内容，请更换图片后再试')
  return result
}

function checkContentSafety(payload) {
  if (!wx.cloud || !wx.cloud.callFunction) {
    return Promise.resolve({ safe: true, skipped: true, reason: 'cloud_unavailable' })
  }

  return new Promise((resolve) => {
    wx.cloud.callFunction({
      name: 'contentSecurity',
      data: payload,
      success: (res) => {
        const data = res.result && res.result.data
        if (!res.result || res.result.success === false || !data) {
          resolve({ safe: true, skipped: true, reason: 'content_security_unavailable' })
          return
        }
        resolve(data)
      },
      fail: (error) => {
        resolve({
          safe: true,
          skipped: true,
          reason: error && error.errMsg ? error.errMsg : 'content_security_call_failed'
        })
      }
    })
  })
}

function assertSafetyResult(result, message) {
  if (!result || result.safe !== false) return

  const error = new Error(message)
  error.code = REJECTED_ERROR_CODE
  error.reason = result.reason || ''
  error.safetyStatus = result.status || ''
  throw error
}

function isContentSafetyRejected(error) {
  return !!(error && error.code === REJECTED_ERROR_CODE)
}

function isCloudFileId(value) {
  return String(value || '').indexOf('cloud://') === 0
}

module.exports = {
  assertSafeImage,
  assertSafeText,
  isContentSafetyRejected
}
