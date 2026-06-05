Page({
  data: {
    imageSelected: false
  },
  chooseImage() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      success: () => {
        this.setData({ imageSelected: true })
      }
    })
  },
  showAdvanced() {
    wx.showToast({
      title: '专业设置后续接入',
      icon: 'none'
    })
  },
  startGenerate() {
    wx.showLoading({ title: '生成中' })
    setTimeout(() => {
      wx.hideLoading()
      wx.navigateTo({ url: '/pages/result/result' })
    }, 700)
  }
})
