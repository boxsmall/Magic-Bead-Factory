function removeBackground(uploadResult, enabled) {
  if (!enabled) {
    return Promise.resolve(buildSkippedResult(uploadResult, 'disabled'))
  }

  const app = getApp()
  const env = app.globalData && app.globalData.env
  if (!env || !wx.cloud || !wx.cloud.callFunction) {
    return Promise.resolve(buildSkippedResult(uploadResult, 'local_fallback'))
  }

  return new Promise((resolve) => {
    wx.cloud.callFunction({
      name: 'imageSegmenter',
      data: {
        type: 'segmentImage',
        imageUrl: uploadResult.url,
        fileId: uploadResult.fileId || ''
      },
      success: (res) => {
        const payload = res.result
        if (!payload || !payload.success || !payload.data) {
          resolve(buildSkippedResult(uploadResult, 'cloud_failed'))
          return
        }
        resolve({
          status: payload.data.status || 'success',
          reason: payload.data.reason || '',
          originalImageUrl: payload.data.originalImageUrl || uploadResult.url,
          cutoutImageUrl: payload.data.cutoutImageUrl || uploadResult.url
        })
      },
      fail: () => {
        resolve(buildSkippedResult(uploadResult, 'cloud_failed'))
      }
    })
  })
}

function buildSkippedResult(uploadResult, reason) {
  return {
    status: 'skipped',
    reason,
    originalImageUrl: uploadResult.url,
    cutoutImageUrl: uploadResult.url
  }
}

module.exports = {
  removeBackground
}
