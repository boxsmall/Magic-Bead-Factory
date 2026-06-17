const { getGenerationTask, saveGenerationTask } = require('../../services/generationStore')
const { deleteCloudPattern, fetchCloudPatterns, getCloudGenerationTask } = require('../../services/cloudTaskStore')
const { assertSafeImage, assertSafeText, isContentSafetyRejected } = require('../../services/contentSafety')
const {
  ensureUserProfile,
  getUsageSummary,
  updateUserPublicProfile,
  uploadUserAvatar
} = require('../../services/userAccount')
const { getActiveAnnouncement, markAnnouncementRead } = require('../../services/announcement')
const { trackError, trackEvent } = require('../../services/experience')

Page({
  data: {
    patterns: [],
    deletingPatternId: '',
    syncStatusText: '本地保存',
    savingProfile: false,
    profileFormNickname: '',
    userSummary: {
      displayUserId: '',
      memberLabel: '免费版',
      statusLabel: '正常',
      profileStatusLabel: '未完善',
      nickname: '',
      avatarUrl: '',
      generationCount: 0,
      savedCount: 0
    },
    announcementVisible: false,
    activeAnnouncement: null
  },
  noop() {},
  onShow() {
    this.loadPatterns()
    this.checkAnnouncement()
  },
  async checkAnnouncement() {
    const announcement = await getActiveAnnouncement('mine')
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
  async loadPatterns() {
    this.setData({
      userSummary: getUsageSummary(),
      profileFormNickname: getUsageSummary().nickname || ''
    })
    const profile = await ensureUserProfile()
    this.setData({
      userSummary: {
        ...getUsageSummary(),
        displayUserId: profile.openid ? `wx_${profile.openid.slice(-8)}` : getUsageSummary().displayUserId
      },
      profileFormNickname: profile.nickname || ''
    })

    const patterns = wx.getStorageSync('my_patterns') || []
    const localPatterns = patterns
      .filter((item) => item && this.isSupportedTaskId(item.taskId))
      .map((item) => ({
        ...item,
        source: 'local'
      }))

    this.setData({
      patterns: localPatterns,
      syncStatusText: '同步中'
    })

    const cloudResult = await fetchCloudPatterns()
    const mergedPatterns = this.mergePatterns(localPatterns, cloudResult.patterns || [])
    this.setData({
      patterns: mergedPatterns,
      syncStatusText: cloudResult.ok ? '云端已同步' : '本地保存'
    })
  },
  onNicknameInput(e) {
    this.setData({
      profileFormNickname: e.detail.value
    })
  },
  async onChooseAvatar(e) {
    const avatarUrl = e.detail && e.detail.avatarUrl
    if (!avatarUrl) return

    this.setData({ savingProfile: true })
    try {
      const uploadResult = await uploadUserAvatar(avatarUrl)
      await assertSafeImage(uploadResult, {
        source: 'user_avatar',
        message: '头像可能包含不适宜内容，请更换后再保存'
      })
      const profile = await updateUserPublicProfile({
        nickname: this.data.profileFormNickname,
        avatarUrl: uploadResult.avatarUrl,
        avatarFileId: uploadResult.avatarFileId
      })
      this.setData({
        userSummary: {
          ...getUsageSummary(),
          ...profile
        }
      })
      trackEvent('user_profile_avatar_saved')
      wx.showToast({ title: '头像已保存', icon: 'success' })
    } catch (error) {
      trackError('user_profile_avatar_save_failed', error)
      wx.showToast({ title: isContentSafetyRejected(error) ? error.message : '头像保存失败', icon: 'none' })
    } finally {
      this.setData({ savingProfile: false })
    }
  },
  async saveProfile() {
    this.setData({ savingProfile: true })
    try {
      await assertSafeText(this.data.profileFormNickname, {
        source: 'user_nickname',
        message: '昵称可能包含不适宜信息，请修改后再保存'
      })
      const profile = await updateUserPublicProfile({
        nickname: this.data.profileFormNickname
      })
      this.setData({
        userSummary: {
          ...getUsageSummary(),
          ...profile
        }
      })
      trackEvent('user_profile_saved')
      wx.showToast({ title: '资料已保存', icon: 'success' })
    } catch (error) {
      trackError('user_profile_save_failed', error)
      wx.showToast({ title: isContentSafetyRejected(error) ? error.message : '保存失败', icon: 'none' })
    } finally {
      this.setData({ savingProfile: false })
    }
  },
  openHelpFeedback() {
    wx.showModal({
      title: '帮助与反馈',
      content: '如遇到图纸生成、颜色不准或导出问题，可在生成结果页提交问题反馈。',
      showCancel: false
    })
  },
  onShareAppMessage(e) {
    const id = e.target && e.target.dataset && e.target.dataset.id
    const pattern = this.data.patterns.find((item) => String(item.id) === String(id))
    trackEvent('share_started', {
      taskId: pattern && pattern.taskId,
      detail: { source: 'mine', patternId: id || '' }
    })
    return {
      title: pattern ? `${pattern.size} 拼豆图纸 · ${pattern.colors} 色` : '神奇拼豆工厂：我的拼豆图纸',
      path: pattern ? `/pages/index/index?sharedTaskId=${encodeURIComponent(pattern.taskId || '')}` : '/pages/mine/mine',
      imageUrl: pattern && pattern.imagePath ? pattern.imagePath : ''
    }
  },
  mergePatterns(localPatterns, cloudPatterns) {
    const map = {}
    localPatterns.concat(cloudPatterns).forEach((item) => {
      if (!item || !item.taskId) return
      const key = String(item.taskId)
      const existing = map[key]
      if (!existing || existing.source !== 'local') {
        map[key] = item
      }
    })

    return Object.keys(map)
      .map((key) => map[key])
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  },
  async openPattern(e) {
    const id = e.currentTarget.dataset.id
    const pattern = this.data.patterns.find((item) => String(item.id) === String(id))
    if (!pattern) return
    if (!pattern.taskId) {
      wx.showToast({ title: '旧图纸已失效，请重新生成', icon: 'none' })
      return
    }

    const cachedTask = getGenerationTask(pattern.taskId)
    if (!cachedTask) {
      wx.showLoading({ title: '读取图纸' })
      const cloudTask = await getCloudGenerationTask(pattern.taskId)
      wx.hideLoading()

      if (!cloudTask) {
        wx.showToast({ title: '图纸数据不存在', icon: 'none' })
        return
      }

      saveGenerationTask(cloudTask)
    }

    getApp().globalData.currentDraft = {
      imagePath: pattern.imagePath,
      palette: pattern.palette,
      paletteId: pattern.paletteId || pattern.brandId || '',
      brandId: pattern.brandId || pattern.paletteId || '',
      brandName: pattern.brandName || '',
      size: pattern.size,
      colorLimit: pattern.colorLimit || pattern.colors,
      photoModeLabel: pattern.photoModeLabel,
      contentPreset: pattern.contentPreset || '',
      contentPresetLabel: pattern.contentPresetLabel || '',
      dithering: pattern.dithering === true,
      noiseFilter: pattern.noiseFilter === true,
      noiseFilterLabel: pattern.noiseFilterLabel || '',
      backgroundCleanupMode: pattern.backgroundCleanupMode || 'off',
      backgroundCleanupLabel: pattern.backgroundCleanupLabel || '',
      useInventoryOnly: pattern.useInventoryOnly === true,
      excludedColorCodes: pattern.excludedColorCodes || []
    }
    const query = pattern.taskId ? `?taskId=${pattern.taskId}` : ''
    wx.navigateTo({ url: `/pages/result/result${query}` })
  },
  confirmDeletePattern(e) {
    const id = e.currentTarget.dataset.id
    const pattern = this.data.patterns.find((item) => String(item.id) === String(id))
    if (!pattern) return

    wx.showModal({
      title: '删除图纸',
      content: '删除后将从我的图纸中移除，不会删除已导出的 PNG。',
      confirmText: '删除',
      confirmColor: '#E54D42',
      success: (res) => {
        if (res.confirm) {
          this.deletePattern(pattern)
        }
      }
    })
  },
  async deletePattern(pattern) {
    if (!pattern || !pattern.taskId || this.data.deletingPatternId) return

    const taskId = String(pattern.taskId)
    this.setData({ deletingPatternId: String(pattern.id) })
    try {
      this.deleteLocalPattern(taskId)
      this.setData({
        patterns: this.data.patterns.filter((item) => String(item.taskId) !== taskId)
      })

      const cloudResult = await deleteCloudPattern(taskId)
      trackEvent('saved_pattern_deleted', {
        taskId,
        detail: {
          source: pattern.source || '',
          cloudDeleted: !!cloudResult.deleted,
          cloudSkipped: !!cloudResult.skipped,
          cloudOk: !!cloudResult.ok
        }
      })

      wx.showToast({
        title: cloudResult.ok || cloudResult.skipped ? '已删除' : '本地已删除',
        icon: 'success'
      })
    } catch (error) {
      trackError('saved_pattern_delete_failed', error, { taskId })
      wx.showToast({ title: '删除失败', icon: 'none' })
      this.loadPatterns()
    } finally {
      this.setData({ deletingPatternId: '' })
    }
  },
  deleteLocalPattern(taskId) {
    const patterns = wx.getStorageSync('my_patterns') || []
    wx.setStorageSync(
      'my_patterns',
      patterns.filter((item) => String(item && item.taskId) !== String(taskId))
    )
  },
  isSupportedTaskId(taskId) {
    const id = String(taskId || '')
    return id.startsWith('local_real_') || id.startsWith('manual_real_')
  }
})
