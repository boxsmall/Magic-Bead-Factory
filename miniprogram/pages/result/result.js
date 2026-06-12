const { getGenerationTask } = require('../../services/generationStore')
const { saveCloudPattern } = require('../../services/cloudTaskStore')
const { recordSavedPattern } = require('../../services/userAccount')
const { getDeveloperContact, saveFeedback } = require('../../services/feedback')
const { isContentSafetyRejected } = require('../../services/contentSafety')
const { trackError, trackEvent } = require('../../services/experience')

Page({
  data: {
    taskReady: false,
    activeTab: 'pattern',
    originImage: '',
    statusText: '',
    patternSize: '',
    beadCount: 0,
    colorCount: 0,
    colorLimit: 0,
    photoMode: false,
    photoModeLabel: '',
    gridSize: 0,
    saved: false,
    pngExported: false,
    pngTempPath: '',
    showExportSheet: false,
    exportQuality: 'high',
    exportGridColor: '#000000',
    exportMirrorX: false,
    exportMirrorY: false,
    previewTempPath: '',
    patternPreviewTempPath: '',
    previewReady: false,
    rating: '',
    feedbackExpanded: false,
    feedbackSubmitting: false,
    feedbackContent: '',
    feedbackContact: '',
    feedbackImages: [],
    problemTypes: [],
    problemOptions: [
      { label: '颜色不准', value: 'color_wrong' },
      { label: '图纸太糊', value: 'too_blurry' },
      { label: '主体没识别出来', value: 'subject_missing' },
      { label: '预览不完整', value: 'preview_incomplete' },
      { label: '导出失败', value: 'export_failed' },
      { label: '其他问题', value: 'other' }
    ],
    grid: [],
    materials: []
  },
  onLoad(options) {
    const task = this.resolveTask(options && options.taskId)
    if (!task) {
      wx.showToast({ title: '任务不存在', icon: 'none' })
      return
    }

    this.setData({
      taskReady: true,
      taskId: task.taskId,
      originImage: task.originImage,
      statusText: `${task.palette} · ${task.patternSize} · ${task.photoModeLabel || '普通图片'} · 实际 ${task.colorCount} 色 / 上限 ${task.colorLimit || task.colorCount} 色 · ${task.beadCount} 颗`,
      patternSize: task.patternSize,
      beadCount: task.beadCount,
      colorCount: task.colorCount,
      colorLimit: task.colorLimit || task.colorCount,
      photoMode: task.photoMode === true,
      photoModeLabel: task.photoModeLabel || '普通图片',
      gridSize: task.gridSize,
      grid: task.grid,
      materials: task.materials
    }, () => {
      this.preparePreviewImages()
    })
    trackEvent('result_page_loaded', {
      taskId: task.taskId,
      detail: { size: task.patternSize }
    })
  },
  resolveTask(taskId) {
    if (taskId) return getGenerationTask(taskId)
    return null
  },
  switchTab(e) {
    this.setData({ activeTab: e.currentTarget.dataset.tab })
  },
  regenerate() {
    wx.navigateBack()
  },
  async exportPNG() {
    this.setData({ showExportSheet: true })
  },
  closeExportSheet() {
    this.setData({ showExportSheet: false })
  },
  selectExportQuality(e) {
    this.setData({ exportQuality: e.currentTarget.dataset.value })
  },
  selectExportGridColor(e) {
    this.setData({ exportGridColor: e.currentTarget.dataset.value })
  },
  toggleExportMirrorX(e) {
    this.setData({ exportMirrorX: e.detail.value })
  },
  toggleExportMirrorY(e) {
    this.setData({ exportMirrorY: e.detail.value })
  },
  async confirmExportPNG() {
    wx.showLoading({ title: '生成 PNG' })
    try {
      const tempFilePath = await this.generatePatternPng()
      const savedToAlbum = await this.savePngToAlbum(tempFilePath)
      this.recordExport('png', tempFilePath)
      this.setData({
        showExportSheet: false,
        pngExported: true,
        pngTempPath: tempFilePath
      })
      trackEvent('png_export_success', {
        taskId: this.data.taskId,
        detail: { savedToAlbum }
      })
      wx.hideLoading()
      wx.showToast({
        title: savedToAlbum ? '已保存到相册' : 'PNG 已生成',
        icon: 'success'
      })
    } catch (error) {
      this.setData({ showExportSheet: false })
      wx.hideLoading()
      trackError('png_export_failed', error, { taskId: this.data.taskId })
      wx.showToast({ title: 'PNG 生成失败', icon: 'none' })
    }
  },
  recordExport(type, filePath) {
    const logs = wx.getStorageSync('generation_export_logs') || []
    logs.unshift({
      id: `${type}_${Date.now()}`,
      taskId: this.data.taskId,
      type,
      filePath: filePath || '',
      patternSize: this.data.patternSize,
      beadCount: this.data.beadCount,
      createdAt: Date.now()
    })
    wx.setStorageSync('generation_export_logs', logs.slice(0, 100))
  },
  async preparePreviewImages() {
    try {
      const previewTempPath = await this.renderPreviewImage('beads')
      const patternPreviewTempPath = await this.renderPreviewImage('pattern')
      this.setData({
        previewTempPath,
        patternPreviewTempPath,
        previewReady: true
      })
      trackEvent('preview_render_success', { taskId: this.data.taskId })
    } catch (error) {
      this.setData({ previewReady: false })
      trackError('preview_render_failed', error, { taskId: this.data.taskId })
    }
  },
  renderPreviewImage(type) {
    return new Promise((resolve, reject) => {
      const canvasId = type === 'beads' ? 'beadPreviewCanvas' : 'patternPreviewCanvas'
      const canvasSize = type === 'beads' ? 900 : 1200
      const gridSize = this.data.gridSize
      const cells = this.data.grid

      if (!gridSize || !cells.length) {
        reject(new Error('empty grid'))
        return
      }

      const ctx = wx.createCanvasContext(canvasId, this)
      ctx.setFillStyle(type === 'beads' ? '#FFFDF7' : '#FFFFFF')
      ctx.fillRect(0, 0, canvasSize, canvasSize)

      const padding = type === 'beads' ? 36 : 54
      const cellSize = (canvasSize - padding * 2) / gridSize

      cells.forEach((cell, index) => {
        const x = padding + (index % gridSize) * cellSize
        const y = padding + Math.floor(index / gridSize) * cellSize

        if (type === 'beads') {
          ctx.setFillStyle(cell.color)
          ctx.beginPath()
          ctx.arc(x + cellSize / 2, y + cellSize / 2, Math.max(1, cellSize * 0.44), 0, Math.PI * 2)
          ctx.fill()
          ctx.setFillStyle('rgba(255,255,255,.28)')
          ctx.beginPath()
          ctx.arc(x + cellSize * 0.38, y + cellSize * 0.34, Math.max(1, cellSize * 0.12), 0, Math.PI * 2)
          ctx.fill()
          return
        }

        ctx.setFillStyle(cell.color)
        ctx.fillRect(x, y, cellSize, cellSize)
        ctx.setStrokeStyle('#D2D2D2')
        ctx.setLineWidth(1)
        ctx.strokeRect(x, y, cellSize, cellSize)
        if (cellSize >= 13) {
          ctx.setFillStyle(this.getReadableTextColor(cell.color))
          ctx.setTextAlign('center')
          ctx.setTextBaseline('middle')
          ctx.setFontSize(Math.max(8, Math.floor(cellSize * 0.32)))
          ctx.fillText(cell.code, x + cellSize / 2, y + cellSize / 2)
        }
      })

      ctx.draw(false, () => {
        wx.canvasToTempFilePath({
          canvasId,
          width: canvasSize,
          height: canvasSize,
          destWidth: canvasSize,
          destHeight: canvasSize,
          fileType: 'png',
          success: (res) => resolve(res.tempFilePath),
          fail: reject
        }, this)
      })
    })
  },
  generatePatternPng() {
    return new Promise((resolve, reject) => {
      const gridSize = this.data.gridSize
      const cells = this.data.grid

      if (!gridSize || !cells.length) {
        reject(new Error('empty grid'))
        return
      }

      const qualityCellSizeMap = {
        high: gridSize > 64 ? 20 : 24,
        medium: gridSize > 64 ? 16 : 20,
        low: gridSize > 64 ? 12 : 16
      }
      const cellSize = qualityCellSizeMap[this.data.exportQuality] || qualityCellSizeMap.high
      const axisSize = 28
      const titleHeight = 76
      const footerGap = 34
      const swatchWidth = 72
      const swatchHeight = 58
      const swatchGap = 10
      const footerLabelHeight = 34
      const gridPixels = gridSize * cellSize
      const canvasWidth = gridPixels + axisSize * 2
      const footerColumns = Math.max(1, Math.floor((canvasWidth - swatchGap) / (swatchWidth + swatchGap)))
      const footerRows = Math.ceil(this.data.materials.length / footerColumns)
      const footerHeight = footerLabelHeight + footerRows * (swatchHeight + swatchGap) + 24
      const canvasHeight = titleHeight + axisSize + gridPixels + axisSize + footerGap + footerHeight
      const gridStartX = axisSize
      const gridStartY = titleHeight + axisSize
      const ctx = wx.createCanvasContext('patternExportCanvas', this)
      ctx.setFillStyle('#FFFFFF')
      ctx.fillRect(0, 0, canvasWidth, canvasHeight)

      ctx.setFillStyle('#2E3138')
      ctx.setTextAlign('center')
      ctx.setTextBaseline('middle')
      ctx.setFontSize(30)
      ctx.fillText('神奇拼豆工厂', canvasWidth / 2, 35)
      ctx.setFillStyle('#6F7482')
      ctx.setFontSize(16)
      ctx.fillText(`${this.data.statusText}`, canvasWidth / 2, 61)

      this.drawAxis(ctx, gridSize, gridStartX, titleHeight, gridPixels, axisSize, 'top')
      this.drawAxis(ctx, gridSize, gridStartX, gridStartY + gridPixels, gridPixels, axisSize, 'bottom')
      this.drawAxis(ctx, gridSize, 0, gridStartY, gridPixels, axisSize, 'left')
      this.drawAxis(ctx, gridSize, gridStartX + gridPixels, gridStartY, gridPixels, axisSize, 'right')

      for (let index = 0; index < cells.length; index += 1) {
        const cell = this.getExportCell(index)
        const x = gridStartX + (index % gridSize) * cellSize
        const y = gridStartY + Math.floor(index / gridSize) * cellSize
        ctx.setFillStyle(cell.color)
        ctx.fillRect(x, y, cellSize, cellSize)
        ctx.setStrokeStyle(this.data.exportGridColor)
        ctx.setLineWidth(1)
        ctx.strokeRect(x, y, cellSize, cellSize)

        ctx.setFillStyle(this.getReadableTextColor(cell.color))
        ctx.setFontSize(Math.max(7, Math.floor(cellSize * 0.33)))
        ctx.setTextAlign('center')
        ctx.setTextBaseline('middle')
        ctx.fillText(cell.code, x + cellSize / 2, y + cellSize / 2)
      }

      this.drawMaterialFooter(ctx, {
        x: 10,
        y: gridStartY + gridPixels + axisSize + footerGap,
        width: canvasWidth - 20,
        swatchWidth,
        swatchHeight,
        swatchGap,
        columns: footerColumns
      })

      ctx.draw(false, () => {
        wx.canvasToTempFilePath({
          canvasId: 'patternExportCanvas',
          width: canvasWidth,
          height: canvasHeight,
          destWidth: canvasWidth,
          destHeight: canvasHeight,
          fileType: 'png',
          success: (res) => resolve(res.tempFilePath),
          fail: reject
        }, this)
      })
    })
  },
  getExportCell(index) {
    const gridSize = this.data.gridSize
    const x = index % gridSize
    const y = Math.floor(index / gridSize)
    const sourceX = this.data.exportMirrorX ? gridSize - 1 - x : x
    const sourceY = this.data.exportMirrorY ? gridSize - 1 - y : y
    return this.data.grid[sourceY * gridSize + sourceX]
  },
  drawAxis(ctx, gridSize, x, y, gridPixels, axisSize, position) {
    const cellSize = gridPixels / gridSize
    ctx.setFillStyle('#FFD41F')
    if (position === 'top' || position === 'bottom') {
      ctx.fillRect(x, y, gridPixels, axisSize)
      for (let i = 0; i < gridSize; i += 1) {
        const left = x + i * cellSize
        ctx.setStrokeStyle('#C99A00')
        ctx.strokeRect(left, y, cellSize, axisSize)
        ctx.setFillStyle('#2E3138')
        ctx.setTextAlign('center')
        ctx.setTextBaseline('middle')
        ctx.setFontSize(8)
        ctx.fillText(String(i + 1), left + cellSize / 2, y + axisSize / 2)
      }
      return
    }

    ctx.fillRect(x, y, axisSize, gridPixels)
    for (let i = 0; i < gridSize; i += 1) {
      const top = y + i * cellSize
      ctx.setStrokeStyle('#C99A00')
      ctx.strokeRect(x, top, axisSize, cellSize)
      ctx.setFillStyle('#2E3138')
      ctx.setTextAlign('center')
      ctx.setTextBaseline('middle')
      ctx.setFontSize(8)
      ctx.fillText(String(i + 1), x + axisSize / 2, top + cellSize / 2)
    }
  },
  drawMaterialFooter(ctx, layout) {
    ctx.setFillStyle('#2E3138')
    ctx.setFontSize(14)
    ctx.setTextAlign('left')
    ctx.setTextBaseline('middle')
    ctx.fillText(`颜色对照表 ${this.data.patternSize}｜实际 ${this.data.colorCount} 色 / 上限 ${this.data.colorLimit || this.data.colorCount} 色｜${this.data.beadCount} 颗`, layout.x, layout.y)

    this.data.materials.forEach((item, index) => {
      const col = index % layout.columns
      const row = Math.floor(index / layout.columns)
      const x = layout.x + col * (layout.swatchWidth + layout.swatchGap)
      const y = layout.y + 24 + row * (layout.swatchHeight + layout.swatchGap)

      ctx.setFillStyle(item.hex)
      ctx.fillRect(x, y, layout.swatchWidth, layout.swatchHeight)
      ctx.setStrokeStyle('#2E3138')
      ctx.setLineWidth(1)
      ctx.strokeRect(x, y, layout.swatchWidth, layout.swatchHeight)

      ctx.setFillStyle(this.getReadableTextColor(item.hex))
      ctx.setTextAlign('center')
      ctx.setTextBaseline('middle')
      ctx.setFontSize(9)
      ctx.fillText(String(item.count), x + layout.swatchWidth / 2, y + 10)
      ctx.setFontSize(16)
      ctx.fillText(item.code, x + layout.swatchWidth / 2, y + layout.swatchHeight / 2 + 6)
    })
  },
  getReadableTextColor(hex) {
    const color = String(hex || '#FFFFFF').replace('#', '')
    const rValue = parseInt(color.slice(0, 2), 16)
    const gValue = parseInt(color.slice(2, 4), 16)
    const bValue = parseInt(color.slice(4, 6), 16)
    const r = Number.isNaN(rValue) ? 255 : rValue
    const g = Number.isNaN(gValue) ? 255 : gValue
    const b = Number.isNaN(bValue) ? 255 : bValue
    const brightness = (r * 299 + g * 587 + b * 114) / 1000
    return brightness > 150 ? '#1F2328' : '#FFFFFF'
  },
  savePngToAlbum(filePath) {
    if (!wx.saveImageToPhotosAlbum) {
      return Promise.resolve(false)
    }

    return new Promise((resolve) => {
      wx.saveImageToPhotosAlbum({
        filePath,
        success: () => resolve(true),
        fail: () => resolve(false)
      })
    })
  },
  savePattern() {
    if (this.data.saved) {
      wx.showToast({ title: '已在我的图纸中', icon: 'none' })
      return
    }

    const draft = getApp().globalData.currentDraft || {}
    const pattern = {
      id: Date.now(),
      icon: '🧩',
      title: '神奇拼豆图纸',
      taskId: this.data.taskId,
      imagePath: this.data.originImage || draft.imagePath || '',
      pngTempPath: this.data.pngTempPath,
      size: this.data.patternSize,
      colors: this.data.colorCount,
      colorLimit: this.data.colorLimit || this.data.colorCount,
      photoMode: this.data.photoMode,
      photoModeLabel: this.data.photoModeLabel,
      beadCount: this.data.beadCount,
      palette: draft.palette || 'Mard 244 色',
      date: this.formatDate(new Date()),
      createdAt: Date.now()
    }
    const patterns = wx.getStorageSync('my_patterns') || []
    wx.setStorageSync('my_patterns', [pattern].concat(patterns))
    recordSavedPattern()
    saveCloudPattern(pattern)
    this.setData({ saved: true })
    trackEvent('pattern_saved', { taskId: this.data.taskId })
    wx.showToast({ title: '已保存', icon: 'success' })
  },
  async submitRating(e) {
    const rating = e.currentTarget.dataset.rating
    this.setData({
      rating,
      feedbackExpanded: rating !== 'good'
    })
    try {
      await saveFeedback({
        taskId: this.data.taskId,
        rating,
        sourcePage: 'result'
      })
      trackEvent('pattern_rating_submitted', {
        taskId: this.data.taskId,
        detail: { rating, hasContent: false, imageCount: 0 }
      })
      if (rating === 'good') {
        wx.showToast({ title: '感谢反馈', icon: 'success' })
      }
    } catch (error) {
      trackError('pattern_rating_submit_failed', error, { taskId: this.data.taskId })
      wx.showToast({ title: isContentSafetyRejected(error) ? error.message : '反馈保存失败', icon: 'none' })
    }
  },
  openFeedback() {
    this.setData({ feedbackExpanded: true })
  },
  toggleProblemType(e) {
    const value = e.currentTarget.dataset.value
    const exists = this.data.problemTypes.includes(value)
    this.setData({
      problemTypes: exists
        ? this.data.problemTypes.filter((item) => item !== value)
        : this.data.problemTypes.concat(value)
    })
  },
  onFeedbackContentInput(e) {
    this.setData({ feedbackContent: e.detail.value })
  },
  onFeedbackContactInput(e) {
    this.setData({ feedbackContact: e.detail.value })
  },
  chooseFeedbackImages() {
    const remain = 3 - this.data.feedbackImages.length
    if (remain <= 0) {
      wx.showToast({ title: '最多上传 3 张', icon: 'none' })
      return
    }
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const files = (res.tempFiles || []).map((item) => item.tempFilePath).filter(Boolean)
        this.setData({
          feedbackImages: this.data.feedbackImages.concat(files).slice(0, 3)
        })
      }
    })
  },
  removeFeedbackImage(e) {
    const index = Number(e.currentTarget.dataset.index)
    this.setData({
      feedbackImages: this.data.feedbackImages.filter((_, itemIndex) => itemIndex !== index)
    })
  },
  async submitFeedback() {
    if (this.data.feedbackSubmitting) return

    const hasContent = !!(this.data.feedbackContent || this.data.feedbackContact || this.data.feedbackImages.length || this.data.problemTypes.length)
    this.setData({ feedbackSubmitting: true })
    try {
      await saveFeedback({
        taskId: this.data.taskId,
        rating: this.data.rating || 'normal',
        problemTypes: this.data.problemTypes,
        content: this.data.feedbackContent,
        images: this.data.feedbackImages,
        contact: this.data.feedbackContact,
        sourcePage: 'result'
      })
      trackEvent('pattern_feedback_submitted', {
        taskId: this.data.taskId,
        detail: {
          rating: this.data.rating || 'normal',
          hasContent,
          imageCount: this.data.feedbackImages.length
        }
      })
      this.setData({ feedbackSubmitting: false, feedbackExpanded: false })
      if (hasContent) {
        await this.showDeveloperContact()
      } else {
        wx.showToast({ title: '感谢反馈', icon: 'success' })
      }
    } catch (error) {
      this.setData({ feedbackSubmitting: false })
      trackError('pattern_feedback_submit_failed', error, { taskId: this.data.taskId })
      wx.showToast({ title: isContentSafetyRejected(error) ? error.message : '反馈发送失败', icon: 'none' })
    }
  },
  async showDeveloperContact() {
    const contact = await getDeveloperContact()
    const wechat = contact.wechat || ''
    const email = contact.email || ''
    const lines = ['感谢反馈，我们会尽快查看。']
    if (wechat) lines.push(`微信：${wechat}`)
    if (email) lines.push(`邮箱：${email}`)
    if (!wechat && !email) lines.push('开发者联系方式暂未配置。')

    wx.showModal({
      title: '反馈已发送',
      content: lines.join('\n'),
      confirmText: wechat ? '复制微信' : '知道了',
      cancelText: '关闭',
      showCancel: !!wechat,
      success: (res) => {
        if (res.confirm && wechat) {
          wx.setClipboardData({ data: wechat })
        }
      }
    })
  },
  formatDate(date) {
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${month}-${day}`
  }
})
