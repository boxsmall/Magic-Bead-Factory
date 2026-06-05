const { getActiveAnnouncement, markAnnouncementRead } = require('../../services/announcement')
const { trackEvent } = require('../../services/experience')

Page({
  data: {
    recentPatterns: [],
    announcementVisible: false,
    activeAnnouncement: null
  },
  onShow() {
    const patterns = wx.getStorageSync('my_patterns') || []
    const recentPatterns = patterns
      .filter((item) => item && this.isSupportedTaskId(item.taskId))
      .slice(0, 3)

    this.setData({ recentPatterns })
    this.checkAnnouncement()
    trackEvent('page_view_index')
  },
  async checkAnnouncement() {
    const announcement = await getActiveAnnouncement('index')
    if (announcement) {
      this.setData({
        announcementVisible: true,
        activeAnnouncement: announcement
      })
    }
  },
  closeAnnouncement(e) {
    markAnnouncementRead(e.detail && e.detail.announcement)
    this.setData({
      announcementVisible: false,
      activeAnnouncement: null
    })
  },
  openPattern(e) {
    const taskId = e.currentTarget.dataset.taskId
    if (!taskId) return

    wx.navigateTo({
      url: `/pages/result/result?taskId=${taskId}`
    })
  },
  showComingSoon() {
    wx.showToast({
      title: '功能开发中',
      icon: 'none'
    })
  },
  isSupportedTaskId(taskId) {
    const id = String(taskId || '')
    return id.startsWith('local_real_') || id.startsWith('manual_real_')
  }
})
