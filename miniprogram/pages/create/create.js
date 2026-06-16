const { defaultPalette } = require('../../data/palettes')
const { uploadImage } = require('../../services/uploadImage')
const { assertSafeImage, isContentSafetyRejected } = require('../../services/contentSafety')
const { generatePatternFromImage } = require('../../services/localPatternGenerator')
const { saveGenerationTask } = require('../../services/generationStore')
const { saveCloudGenerationTask } = require('../../services/cloudTaskStore')
const { assertUserCanGenerate, recordGenerationUsage } = require('../../services/userAccount')
const { getActiveAnnouncement, markAnnouncementRead } = require('../../services/announcement')
const { trackError, trackEvent } = require('../../services/experience')

Page({
  data: {
    imageSelected: false,
    imagePath: '',
    imageSize: 0,
    imageWidth: 0,
    imageHeight: 0,
    originalImagePath: '',
    editedImagePath: '',
    editorSourceImagePath: '',
    showImageEditor: false,
    confirmedEditState: null,
    inputImageMeta: null,
    rotation: 0,
    editorX: 0,
    editorY: 0,
    editorScale: 1,
    editorFrameSize: 0,
    baseImageWidth: 300,
    baseImageHeight: 300,
    touchMode: '',
    touchStartX: 0,
    touchStartY: 0,
    touchStartDistance: 0,
    touchStartEditorX: 0,
    touchStartEditorY: 0,
    touchStartScale: 1,
    imageMetaText: '',
    generating: false,
    generateText: '生成中',
    samplingCanvasVisible: false,
    announcementVisible: false,
    activeAnnouncement: null,
    paletteLabel: `${defaultPalette.displayName} · 24 色`,
    selectedSize: '50×50',
    selectedSizeGroup: 'standard',
    customSize: 100,
    customSizeActive: false,
    selectedColorLimit: 24,
    selectedColorLimitLabel: '24 色',
    selectedOutline: 'light',
    selectedOutlineLabel: '轻微',
    showSizeSheet: false,
    showPaletteSheet: false,
    showOutlineSheet: false,
    colorLimitOptions: [
      {
        label: '基础 24 色',
        value: 24,
        desc: '适合头像、宠物和简单图案，材料准备更轻松。'
      },
      {
        label: '精细 36 色',
        value: 36,
        desc: '适合人像、头像和普通照片，肤色与阴影层次更丰富。'
      },
      {
        label: '丰富 48 色',
        value: 48,
        desc: '适合复杂照片和大尺寸作品，细节更多但材料复杂度更高。'
      },
      {
        label: '细致 64 色',
        value: 64,
        desc: '适合人像、照片和大型作品，肤色、头发与阴影层次更细。'
      }
    ],
    photoMode: false,
    photoModeLabel: '普通图片',
    photoModeOptions: [
      {
        label: '普通图片',
        value: 'normal',
        desc: '适合图标、宠物、玩偶和色块边界清晰的图片。'
      },
      {
        label: '人像/照片',
        value: 'photo',
        desc: '优先保留肤色、头发和阴影层次，适合头像和真实照片。'
      }
    ],
    sizeGroups: [
      {
        key: 'starter',
        title: '入门',
        desc: '小型项目，成本低，制作简单，适合新手入门',
        options: ['16×16', '26×26', '29×29']
      },
      {
        key: 'standard',
        title: '标准',
        desc: '最常用尺寸，效果与制作成本平衡',
        options: ['32×32', '50×50', '52×52']
      },
      {
        key: 'advanced',
        title: '高级',
        desc: '更高清，适合宠物、人物、复杂角色',
        options: ['58×58', '64×64', '80×80']
      },
      {
        key: 'pro',
        title: '专业',
        desc: '大型作品，需要更多时间和材料投入',
        options: ['87×87', '100×100', '116×116', '自定义']
      }
    ],
    outlineOptions: [
      { label: '关闭', value: 'none' },
      { label: '轻微', value: 'light' },
      { label: '明显', value: 'strong' }
    ]
  },
  onShow() {
    this.checkAnnouncement()
  },
  async checkAnnouncement() {
    const announcement = await getActiveAnnouncement('create')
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
  chooseImage() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['original', 'compressed'],
      sourceType: ['album', 'camera'],
      success: async (res) => {
        const file = res.tempFiles && res.tempFiles[0]
        if (!file || !file.tempFilePath) {
          wx.showToast({ title: '图片读取失败', icon: 'none' })
          return
        }

        const maxSize = 10 * 1024 * 1024
        if (file.size && file.size > maxSize) {
          wx.showToast({ title: '图片不能超过 10MB', icon: 'none' })
          return
        }

        const sizeMB = file.size ? (file.size / 1024 / 1024).toFixed(1) : ''
        const imageInfo = await this.getLocalImageInfo(file.tempFilePath)
        const imageWidth = imageInfo.width || file.width || 0
        const imageHeight = imageInfo.height || file.height || 0
        const inputImageMeta = this.buildInputImageMeta(file, imageInfo)
        if (inputImageMeta.possibleTransparent) {
          wx.showModal({
            title: '检测到透明素材',
            content: '这张图片可能带透明背景，系统会尽量保留透明区域，并在生成图纸时把透明像素作为空格处理。',
            showCancel: false
          })
        }
        trackEvent('image_upload_selected', {
          detail: {
            size: file.size || 0,
            width: imageWidth,
            height: imageHeight,
            infoSource: imageInfo.source,
            possibleTransparent: inputImageMeta.possibleTransparent
          }
        })
        this.setData({
          editorSourceImagePath: file.tempFilePath,
          originalImagePath: file.tempFilePath,
          showImageEditor: true,
          imageSize: file.size || 0,
          imageWidth,
          imageHeight,
          rotation: 0,
          editorX: 0,
          editorY: 0,
          editorScale: 1,
          inputImageMeta,
          imageMetaText: this.buildImageMetaText(sizeMB, inputImageMeta)
        })
      }
    })
  },
  getLocalImageInfo(tempFilePath) {
    return new Promise((resolve) => {
      wx.getImageInfo({
        src: tempFilePath,
        success: (res) => {
          const width = Number(res.width) || 0
          const height = Number(res.height) || 0
          resolve({
            width,
            height,
            type: res.type || '',
            path: tempFilePath,
            source: width && height ? 'getImageInfo' : 'empty'
          })
        },
        fail: () => {
          resolve({ width: 0, height: 0, type: '', path: tempFilePath, source: 'fallback' })
        }
      })
    })
  },
  buildInputImageMeta(file, imageInfo) {
    const path = String((file && file.tempFilePath) || (imageInfo && imageInfo.path) || '').toLowerCase()
    const type = String((imageInfo && imageInfo.type) || '').toLowerCase()
    const format = type || (path.match(/\.([a-z0-9]+)(?:\?|$)/) || [])[1] || 'unknown'
    const possibleTransparent = ['png', 'webp', 'gif'].includes(format) || path.includes('.png') || path.includes('.webp') || path.includes('.gif')
    return {
      format,
      possibleTransparent,
      preserveStrategy: possibleTransparent ? 'preserve_alpha_empty_cells' : 'compressed_photo',
      originalSize: file && file.size ? file.size : 0,
      originalWidth: imageInfo && imageInfo.width ? imageInfo.width : 0,
      originalHeight: imageInfo && imageInfo.height ? imageInfo.height : 0
    }
  },
  buildImageMetaText(sizeMB, inputImageMeta) {
    const sizeText = sizeMB ? `${sizeMB}MB` : '图片'
    if (inputImageMeta && inputImageMeta.possibleTransparent) {
      return `已选择 · ${sizeText} · 透明素材`
    }
    return `已选择 · ${sizeText}`
  },
  clearImage() {
    this.setData({
      imageSelected: false,
      imagePath: '',
      originalImagePath: '',
      editedImagePath: '',
      editorSourceImagePath: '',
      showImageEditor: false,
      confirmedEditState: null,
      inputImageMeta: null,
      imageSize: 0,
      imageWidth: 0,
      imageHeight: 0,
      rotation: 0,
      editorX: 0,
      editorY: 0,
      editorScale: 1,
      editorFrameSize: 0,
      baseImageWidth: 300,
      baseImageHeight: 300,
      touchMode: '',
      imageMetaText: ''
    })
  },
  openImageEditor() {
    if (!this.data.originalImagePath) {
      wx.showToast({ title: '请先选择图片', icon: 'none' })
      return
    }
    this.setData({
      editorSourceImagePath: this.data.originalImagePath,
      showImageEditor: true
    })
  },
  closeImageEditor() {
    this.setData({ showImageEditor: false })
  },
  rechooseFromEditor() {
    this.setData({ showImageEditor: false })
    setTimeout(() => this.chooseImage(), 120)
  },
  onImageEditConfirm(e) {
    const detail = e.detail || {}
    if (!detail.imagePath) {
      wx.showToast({ title: '图片编辑失败', icon: 'none' })
      return
    }

    this.setData({
      imageSelected: true,
      imagePath: detail.imagePath,
      editedImagePath: detail.imagePath,
      confirmedEditState: detail.editState || null,
      showImageEditor: false,
      imageWidth: 800,
      imageHeight: 800,
      imageMetaText: this.data.inputImageMeta && this.data.inputImageMeta.possibleTransparent ? '已确认取景 · 保留透明' : '已确认取景'
    })
    trackEvent('image_edit_confirmed', {
      detail: {
        editState: detail.editState || null
      }
    })
  },
  onImageEditError(e) {
    console.error('image edit failed:', e.detail)
  },
  initEditor(imageWidth, imageHeight) {
    wx.createSelectorQuery()
      .in(this)
      .select('.crop-frame')
      .boundingClientRect((rect) => {
        const frameSize = rect && rect.width ? rect.width : 300
        const scale = Math.max(frameSize / imageWidth, frameSize / imageHeight)
        const baseImageWidth = imageWidth * scale
        const baseImageHeight = imageHeight * scale
        this.setData({
          editorFrameSize: frameSize,
          baseImageWidth,
          baseImageHeight,
          editorX: (frameSize - baseImageWidth) / 2,
          editorY: (frameSize - baseImageHeight) / 2,
          editorScale: 1
        })
      })
      .exec()
  },
  rotateImage() {
    const nextRotation = (this.data.rotation + 90) % 360
    this.setData({
      rotation: nextRotation,
      imageMetaText: `已旋转 ${nextRotation}°`
    })
  },
  onCropTouchStart(e) {
    const touches = e.touches || []
    if (touches.length >= 2) {
      this.setData({
        touchMode: 'scale',
        touchStartDistance: this.getTouchDistance(touches[0], touches[1]),
        touchStartScale: this.data.editorScale
      })
      return
    }

    if (touches.length === 1) {
      this.setData({
        touchMode: 'move',
        touchStartX: touches[0].clientX,
        touchStartY: touches[0].clientY,
        touchStartEditorX: this.data.editorX,
        touchStartEditorY: this.data.editorY
      })
    }
  },
  onCropTouchMove(e) {
    const touches = e.touches || []
    if (this.data.touchMode === 'scale' && touches.length >= 2) {
      const distance = this.getTouchDistance(touches[0], touches[1])
      const ratio = this.data.touchStartDistance ? distance / this.data.touchStartDistance : 1
      this.setData({
        editorScale: this.clamp(this.data.touchStartScale * ratio, 0.6, 4)
      })
      return
    }

    if (this.data.touchMode === 'move' && touches.length === 1) {
      const nextX = this.data.touchStartEditorX + touches[0].clientX - this.data.touchStartX
      const nextY = this.data.touchStartEditorY + touches[0].clientY - this.data.touchStartY
      this.setData({
        editorX: nextX,
        editorY: nextY
      })
    }
  },
  onCropTouchEnd() {
    this.setData({
      touchMode: ''
    })
  },
  getTouchDistance(touchA, touchB) {
    const dx = touchA.clientX - touchB.clientX
    const dy = touchA.clientY - touchB.clientY
    return Math.sqrt(dx * dx + dy * dy)
  },
  clamp(value, min, max) {
    return Math.max(min, Math.min(max, value))
  },
  setDataAsync(data) {
    return new Promise((resolve) => {
      this.setData(data, resolve)
    })
  },
  openSizeSheet() {
    this.setData({ showSizeSheet: true })
  },
  closeSizeSheet() {
    this.setData({ showSizeSheet: false })
  },
  openPaletteSheet() {
    this.setData({ showPaletteSheet: true })
  },
  closePaletteSheet() {
    this.setData({ showPaletteSheet: false })
  },
  openOutlineSheet() {
    this.setData({ showOutlineSheet: true })
  },
  closeOutlineSheet() {
    this.setData({ showOutlineSheet: false })
  },
  selectOption(e) {
    const type = e.currentTarget.dataset.type
    const value = e.currentTarget.dataset.value

    if (type === 'size') {
      const group = e.currentTarget.dataset.group
      const nextSize = value === 'custom' ? `${this.data.customSize}×${this.data.customSize}` : value
      this.setData({
        selectedSize: nextSize,
        selectedSizeGroup: group || this.data.selectedSizeGroup,
        customSizeActive: value === 'custom',
        showSizeSheet: value === 'custom'
      })
      if (this.data.imageSelected && value !== 'custom') {
        wx.showToast({ title: '尺寸已变，请重新确认取景', icon: 'none' })
        setTimeout(() => this.openImageEditor(), 300)
      }
      this.promptLargeSizeColorLimit(nextSize)
      return
    }

    if (type === 'outline') {
      const option = this.data.outlineOptions.find((item) => item.value === value)
      this.setData({
        selectedOutline: value,
        selectedOutlineLabel: option ? option.label : '轻微',
        showOutlineSheet: false
      })
      return
    }

    if (type === 'colorLimit') {
      const colorLimit = Number(value) || 24
      const option = this.data.colorLimitOptions.find((item) => item.value === colorLimit)
      const label = option ? option.label.replace(/^.*?(\d+ 色)$/, '$1') : `${colorLimit} 色`
      this.setData({
        selectedColorLimit: colorLimit,
        selectedColorLimitLabel: label,
        paletteLabel: `${defaultPalette.displayName} · ${label}`,
        showPaletteSheet: false
      })
      if (colorLimit >= 36) {
        wx.showToast({ title: '颜色更多，细节更好，材料复杂度更高', icon: 'none' })
      }
      return
    }

    if (type === 'photoMode') {
      const isPhotoMode = value === 'photo'
      const option = this.data.photoModeOptions.find((item) => item.value === value)
      this.setData({
        photoMode: isPhotoMode,
        photoModeLabel: option ? option.label : '普通图片'
      })
    }
  },
  updateCustomSize(e) {
    const value = Number(e.detail.value)
    const customSize = this.clamp(Number.isFinite(value) ? Math.round(value) : 100, 16, 116)
    this.setData({
      customSize,
      selectedSize: `${customSize}×${customSize}`,
      selectedSizeGroup: 'pro',
      customSizeActive: true
    })
    this.promptLargeSizeColorLimit(`${customSize}×${customSize}`)
  },
  promptLargeSizeColorLimit(sizeText) {
    const edge = Number(String(sizeText || '').split('×')[0])
    if (!Number.isFinite(edge) || edge < 80 || this.data.selectedColorLimit >= 36) return

    setTimeout(() => {
      wx.showToast({ title: '大尺寸可考虑 36/48/64 色', icon: 'none' })
    }, 650)
  },
  async startGenerate() {
    if (!this.data.imageSelected) {
      wx.showToast({ title: '请先选择图片', icon: 'none' })
      return
    }

    const userCheck = await assertUserCanGenerate()
    if (!userCheck.ok) {
      wx.showModal({
        title: '暂不可生成',
        content: userCheck.message,
        showCancel: false
      })
      return
    }

    this.setData({
      generating: true,
      generateText: '准备图片中',
      samplingCanvasVisible: false
    })
    trackEvent('pattern_generate_started', {
      detail: {
        size: this.data.selectedSize,
        colorLimit: this.data.selectedColorLimit,
        photoMode: this.data.photoMode ? 'photo' : 'normal'
      }
    })

    let task
    try {
      const workingImagePath = this.data.editedImagePath || this.data.imagePath

      this.setData({ generateText: '上传图片中' })
      const uploadResult = await uploadImage(workingImagePath, {
        size: this.data.imageSize,
        width: this.data.imageWidth,
        height: this.data.imageHeight
      })

      this.setData({ generateText: '内容安全检测中' })
      await assertSafeImage(uploadResult, {
        source: 'pattern_generate',
        message: '图片可能包含不适宜内容，请更换图片后再生成'
      })

      await this.setDataAsync({
        generateText: '准备生成中',
        samplingCanvasVisible: true
      })

      const draft = {
        imagePath: workingImagePath,
        originalImagePath: this.data.originalImagePath,
        editedImagePath: workingImagePath,
        generationInputImagePath: workingImagePath,
        imageSize: this.data.imageSize,
        imageId: uploadResult.imageId,
        imageUrl: uploadResult.url,
        uploadMode: uploadResult.mode,
        palette: this.data.paletteLabel,
        paletteId: defaultPalette.id,
        size: this.data.selectedSize,
        colorLimit: this.data.selectedColorLimit,
        colorLimitLabel: this.data.selectedColorLimitLabel,
        photoMode: this.data.photoMode,
        photoModeLabel: this.data.photoModeLabel,
        outline: this.data.selectedOutline,
        editState: this.data.confirmedEditState,
        inputImageMeta: this.data.inputImageMeta
      }
      const app = getApp()
      app.globalData.currentDraft = draft

      this.setData({ generateText: '匹配色卡中' })
      task = await generatePatternFromImage(this, {
        ...draft,
        canvasSelector: '#patternSourceCanvas',
        editState: null
      })
      saveGenerationTask(task)
      recordGenerationUsage(task)
      saveCloudGenerationTask(task)
      trackEvent('pattern_generate_success', {
        taskId: task.taskId,
        detail: {
          size: task.patternSize,
          colorCount: task.colorCount
        }
      })
    } catch (error) {
      const message = this.formatErrorMessage(error)
      console.error('startGenerate failed:', message, error)
      trackError('pattern_generate_failed', error, {
        detail: {
          message,
          size: this.data.selectedSize,
          imageWidth: this.data.imageWidth,
          imageHeight: this.data.imageHeight
        }
      })
      this.setData({
        generating: false,
        generateText: '生成中',
        samplingCanvasVisible: false
      })
      wx.showModal({
        title: isContentSafetyRejected(error) ? '内容安全提醒' : (message.indexOf('canvas') >= 0 ? '图片采样失败' : '图纸生成失败'),
        content: message,
        confirmText: '重新生成',
        cancelText: '反馈问题',
        success: (res) => {
          if (res.cancel) {
            wx.showModal({
              title: '反馈问题',
              content: '请在“我的”-“帮助与反馈”查看反馈说明，也可以在成功生成后的结果页提交详细反馈。',
              showCancel: false
            })
          }
        }
      })
      return
    }
    this.setData({
      generating: false,
      generateText: '生成中',
      samplingCanvasVisible: false
    })
    wx.navigateTo({ url: `/pages/result/result?taskId=${task.taskId}` })
  },
  buildEditState() {
    return {
      frameSize: this.data.editorFrameSize || 300,
      baseImageWidth: this.data.baseImageWidth,
      baseImageHeight: this.data.baseImageHeight,
      editorX: this.data.editorX,
      editorY: this.data.editorY,
      editorScale: this.data.editorScale,
      rotation: this.data.rotation
    }
  },
  formatErrorMessage(error) {
    if (!error) return '未知错误'
    if (error.errMsg) return error.errMsg
    if (error.message) return error.message
    try {
      return JSON.stringify(error)
    } catch (stringifyError) {
      return String(error)
    }
  }
})
