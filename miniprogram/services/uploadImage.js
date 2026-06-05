function uploadImage(filePath, meta) {
  const app = getApp()
  const env = app.globalData && app.globalData.env

  if (!env || !wx.cloud || !wx.cloud.uploadFile) {
    return Promise.resolve(createLocalFallbackUploadResult(filePath, meta))
  }

  const cloudPath = buildCloudPath(filePath)
  return new Promise((resolve) => {
    wx.cloud.uploadFile({
      cloudPath,
      filePath,
      success: (res) => {
        resolve({
          imageId: `cloud_${Date.now()}`,
          mode: 'cloud',
          fileId: res.fileID,
          url: res.fileID,
          width: meta && meta.width,
          height: meta && meta.height,
          size: meta && meta.size
        })
      },
      fail: () => {
        resolve(createLocalFallbackUploadResult(filePath, meta))
      }
    })
  })
}

function buildCloudPath(filePath) {
  const extMatch = String(filePath).match(/\.(jpg|jpeg|png|webp)$/i)
  const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg'
  return `uploads/original/${Date.now()}.${ext}`
}

function createLocalFallbackUploadResult(filePath, meta) {
  return {
    imageId: `local_${Date.now()}`,
    mode: 'local_fallback',
    fileId: '',
    url: filePath,
    width: meta && meta.width,
    height: meta && meta.height,
    size: meta && meta.size
  }
}

module.exports = {
  uploadImage
}
