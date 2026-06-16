const {
  defaultPalette,
  listPalettes,
  getPaletteById,
  getRecommendedColorLimits,
  buildEffectivePalette
} = require('../../data/palettes')
const { uploadImage } = require('../../services/uploadImage')
const { assertSafeImage, isContentSafetyRejected } = require('../../services/contentSafety')
const { generatePatternFromImage } = require('../../services/localPatternGenerator')
const { saveGenerationTask } = require('../../services/generationStore')
const { saveCloudGenerationTask } = require('../../services/cloudTaskStore')
const { assertUserCanGenerate, recordGenerationUsage } = require('../../services/userAccount')
const { getActiveAnnouncement, markAnnouncementRead } = require('../../services/announcement')
const { trackError, trackEvent } = require('../../services/experience')
const {
  getAvailableColorCodes,
  toggleAvailableColor
} = require('../../services/userAvailableColors')

const CONTENT_PRESET_OPTIONS = [
  { label: '普通', value: 'normal', desc: '保持当前默认策略，适合多数图片。' },
  { label: '人像', value: 'portrait', desc: '优先保留肤色、头发和阴影。' },
  { label: '宠物 / 动物', value: 'pet', desc: '保留毛发层次和主体轮廓。' },
  { label: '动漫 / 卡通', value: 'anime', desc: '偏向边界清楚和纯色块。' },
  { label: '像素图', value: 'pixel', desc: '减少平滑，尽量按格采样。' },
  { label: '风景 / 植物', value: 'landscape', desc: '保留绿色和层次变化。' }
]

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
    paletteOptions: [],
    selectedPaletteId: defaultPalette.paletteId,
    selectedBrandId: defaultPalette.brandId,
    selectedBrandName: defaultPalette.brandName,
    paletteLabel: `${defaultPalette.displayName} · 24 色`,
    selectedPaletteSetTitle: `${defaultPalette.brandName} 24色基础套装`,
    paletteSetOptions: [],
    showPaletteColorPreview: false,
    paletteColorPreviewTitle: '',
    paletteColorPreviewCount: 0,
    paletteColorPreviewColors: [],
    selectedSize: '50×50',
    selectedSizeGroup: 'standard',
    customSize: 100,
    customSizeActive: false,
    selectedColorLimit: 24,
    selectedColorLimitLabel: '24 色',
    selectedOutline: 'light',
    selectedOutlineLabel: '轻微',
    useInventoryOnly: false,
    availableColorCodes: [],
    availableColorCount: 0,
    excludedColorCodes: [],
    excludedColorCount: 0,
    inventorySearchKeyword: '',
    inventoryColorList: [],
    dithering: false,
    ditheringLabel: '未开启',
    contentPreset: 'normal',
    contentPresetLabel: '普通',
    contentPresetOptions: CONTENT_PRESET_OPTIONS,
    qualityWarnings: [],
    qualityWarningText: '',
    showSizeSheet: false,
    showPaletteSheet: false,
    showPresetSheet: false,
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
    this.refreshPaletteOptions()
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
        const qualityWarnings = this.buildQualityWarnings({
          width: imageWidth,
          height: imageHeight,
          size: file.size || 0,
          possibleTransparent: inputImageMeta.possibleTransparent
        })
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
            possibleTransparent: inputImageMeta.possibleTransparent,
            qualityWarnings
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
          qualityWarnings,
          qualityWarningText: this.buildQualityWarningText(qualityWarnings),
          imageMetaText: this.buildImageMetaText(sizeMB, inputImageMeta)
        })
        if (qualityWarnings.length) {
          wx.showToast({ title: qualityWarnings[0].message, icon: 'none' })
        }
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
  buildQualityWarnings(meta) {
    const width = Number(meta && meta.width) || 0
    const height = Number(meta && meta.height) || 0
    const size = Number(meta && meta.size) || 0
    const warnings = []
    const shortest = Math.min(width, height)
    const longest = Math.max(width, height)
    const ratio = shortest ? longest / shortest : 1

    if (shortest && shortest < 480) {
      warnings.push({ type: 'small_image', level: 'warning', message: '图片尺寸偏小，建议换更清晰的原图。' })
    }
    if (ratio >= 2.6) {
      warnings.push({ type: 'extreme_ratio', level: 'warning', message: '图片比例较长，建议先裁剪主体区域。' })
    }
    if (size && width && height && size / (width * height) < 0.08 && !meta.possibleTransparent) {
      warnings.push({ type: 'low_file_density', level: 'info', message: '图片可能压缩较重，细节会变少。' })
    }
    if (width && height && width * height < 360000) {
      warnings.push({ type: 'low_pixels', level: 'info', message: '像素量偏低，大尺寸图纸可能不够细。' })
    }

    return warnings
  },
  buildQualityWarningText(warnings) {
    if (!warnings || !warnings.length) return ''
    return warnings.map((item) => item.message).join(' ')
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
      imageMetaText: '',
      qualityWarnings: [],
      qualityWarningText: ''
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
      qualityWarnings: this.data.qualityWarnings,
      qualityWarningText: this.buildQualityWarningText(this.data.qualityWarnings),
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
    this.refreshPaletteOptions()
    this.refreshPaletteSheetData()
    this.setData({ showPaletteSheet: true })
  },
  closePaletteSheet() {
    this.setData({
      showPaletteSheet: false,
      showPaletteColorPreview: false
    })
  },
  openPresetSheet() {
    this.setData({ showPresetSheet: true })
  },
  closePresetSheet() {
    this.setData({ showPresetSheet: false })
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
        paletteLabel: this.buildPaletteLabel(this.data.selectedPaletteId, label)
      })
      if (colorLimit >= 36) {
        wx.showToast({ title: '颜色更多，细节更好，材料复杂度更高', icon: 'none' })
      }
      return
    }

    if (type === 'contentPreset' || type === 'photoMode') {
      const preset = type === 'photoMode' && value === 'photo' ? 'portrait' : value
      const option = this.data.contentPresetOptions.find((item) => item.value === preset)
      this.setData({
        contentPreset: preset,
        contentPresetLabel: option ? option.label : '普通',
        photoMode: preset === 'portrait',
        photoModeLabel: preset === 'portrait' ? '人像/照片' : '普通图片',
        showPresetSheet: false
      })
    }
  },
  selectPalette(e) {
    const dataset = (e.currentTarget && e.currentTarget.dataset) || (e.target && e.target.dataset) || {}
    const paletteId = dataset.id || dataset.paletteId || dataset.value
    if (!paletteId) {
      wx.showToast({ title: '品牌读取失败', icon: 'none' })
      return
    }
    const palette = getPaletteById(paletteId)
    const selectedColorLimit = palette.colorCount
    const selectedColorLimitLabel = `${selectedColorLimit} 色`
    const colorLimitOptions = this.buildColorLimitOptions(paletteId)
    const availableColorCodes = getAvailableColorCodes(palette.brandId)
    const excludedColorCodes = this.getExcludedColorCodes(palette.brandId)
    this.setData({
      selectedPaletteId: palette.paletteId,
      selectedBrandId: palette.brandId,
      selectedBrandName: palette.brandName,
      selectedColorLimit,
      selectedColorLimitLabel,
      colorLimitOptions,
      paletteLabel: this.buildPaletteLabel(palette.paletteId, selectedColorLimitLabel),
      selectedPaletteSetTitle: `${palette.brandName} 全色`,
      availableColorCodes,
      availableColorCount: availableColorCodes.length,
      excludedColorCodes,
      excludedColorCount: excludedColorCodes.length
    }, () => {
      this.refreshPaletteOptions()
      this.refreshPaletteSheetData()
    })
  },
  toggleDithering(e) {
    const enabled = e.detail ? e.detail.value === true : !this.data.dithering
    this.setData({
      dithering: enabled,
      ditheringLabel: enabled ? '已开启' : '未开启'
    })
  },
  toggleInventoryOnly(e) {
    const enabled = e.detail ? e.detail.value === true : !this.data.useInventoryOnly
    this.setData({ useInventoryOnly: enabled })
    if (enabled && this.data.availableColorCount < 6) {
      wx.showToast({ title: '可用色过少，效果可能下降', icon: 'none' })
    }
  },
  selectPaletteSet(e) {
    const paletteId = e.currentTarget.dataset.paletteId || this.data.selectedPaletteId
    const colorLimit = Number(e.currentTarget.dataset.colorLimit) || getPaletteById(paletteId).colorCount
    const title = e.currentTarget.dataset.title || `${getPaletteById(paletteId).brandName} ${colorLimit} 色`
    const selectedColorLimitLabel = `${colorLimit} 色`
    this.setData({
      selectedColorLimit: colorLimit,
      selectedColorLimitLabel,
      selectedPaletteSetTitle: title,
      paletteLabel: this.buildPaletteLabel(paletteId, selectedColorLimitLabel)
    }, () => this.refreshPaletteSheetData())
  },
  confirmPaletteSelection() {
    this.closePaletteSheet()
  },
  openPaletteColorPreview(e) {
    const paletteId = e.currentTarget.dataset.paletteId || this.data.selectedPaletteId
    const colorLimit = Number(e.currentTarget.dataset.colorLimit) || getPaletteById(paletteId).colorCount
    const title = e.currentTarget.dataset.title || this.data.selectedPaletteSetTitle
    const colors = getPaletteById(paletteId).colors.slice(0, colorLimit)
    this.setData({
      showPaletteColorPreview: true,
      paletteColorPreviewTitle: title,
      paletteColorPreviewCount: colors.length,
      paletteColorPreviewColors: colors.map((color) => ({
        code: color.code,
        hex: color.hex,
        textColor: this.getReadableTextColor(color.hex)
      }))
    })
  },
  closePaletteColorPreview() {
    this.setData({ showPaletteColorPreview: false })
  },
  onInventorySearchInput(e) {
    this.setData({
      inventorySearchKeyword: e.detail.value || ''
    }, () => this.refreshPaletteSheetData())
  },
  toggleInventoryColor(e) {
    const code = e.currentTarget.dataset.code
    toggleAvailableColor(this.data.selectedBrandId, code)
    this.setData({
      availableColorCodes: getAvailableColorCodes(this.data.selectedBrandId)
    }, () => this.refreshPaletteSheetData())
  },
  toggleExcludedColor(e) {
    const code = e.currentTarget.dataset.code
    const brandId = this.data.selectedBrandId
    const current = this.getExcludedColorCodes(brandId)
    const next = current.includes(code) ? current.filter((item) => item !== code) : current.concat(code)
    this.saveExcludedColorCodes(brandId, next)
    this.setData({
      excludedColorCodes: next,
      excludedColorCount: next.length
    }, () => this.refreshPaletteSheetData())
  },
  clearExcludedColors() {
    this.saveExcludedColorCodes(this.data.selectedBrandId, [])
    this.setData({
      excludedColorCodes: [],
      excludedColorCount: 0
    }, () => this.refreshPaletteSheetData())
  },
  buildPaletteLabel(paletteId, colorLimitLabel) {
    const palette = getPaletteById(paletteId)
    return `${palette.displayName} · ${colorLimitLabel || this.data.selectedColorLimitLabel}`
  },
  refreshPaletteSheetData() {
    const palette = getPaletteById(this.data.selectedPaletteId)
    const paletteSetOptions = this.buildPaletteSetOptions(palette)
    this.setData({
      paletteSetOptions,
      availableColorCount: this.data.availableColorCodes.length,
      excludedColorCount: this.data.excludedColorCodes.length
    })
  },
  refreshPaletteOptions() {
    this.setData({
      paletteOptions: listPalettes().map((palette) => ({
        id: palette.paletteId,
        name: palette.displayName,
        count: palette.colorCount,
        active: palette.paletteId === this.data.selectedPaletteId
      }))
    })
  },
  buildColorLimitOptions(paletteId) {
    return this.buildPaletteSetOptions(getPaletteById(paletteId))
      .filter((item) => item.colorLimit < item.totalCount)
      .map((item) => ({
        label: `${item.colorLimit} 色`,
        value: item.colorLimit,
        desc: item.colorLimit <= 24 ? '材料更少，适合简单图案。' : (item.colorLimit <= 48 ? '细节和制作难度平衡。' : '细节更丰富，材料复杂度更高。')
      }))
  },
  buildPaletteSetOptions(palette) {
    const brandName = palette.brandName || palette.displayName
    const colors = palette.colors || []
    const totalCount = colors.length
    const candidates = [
      { colorLimit: totalCount, title: `${brandName} 全色`, tag: '默认' },
      { colorLimit: 24, title: `${brandName} 24色基础套装`, tag: '' },
      { colorLimit: 48, title: `${brandName} 48色入门套装`, tag: '' },
      { colorLimit: 72, title: `${brandName} 72色升级套装`, tag: '' }
    ].filter((item, index, list) => item.colorLimit <= totalCount && list.findIndex((candidate) => candidate.colorLimit === item.colorLimit) === index)

    return candidates.map((item) => ({
      ...item,
      key: `${palette.paletteId}_${item.colorLimit}`,
      paletteId: palette.paletteId,
      totalCount,
      selected: this.data.selectedPaletteId === palette.paletteId && Number(this.data.selectedColorLimit) === Number(item.colorLimit),
      swatches: this.buildPaletteSetSwatches(colors, item.colorLimit)
    }))
  },
  buildPaletteSetSwatches(colors, colorLimit) {
    const target = colors.slice(0, colorLimit)
    const max = Math.min(48, target.length)
    const step = Math.max(1, Math.floor(target.length / max))
    const swatches = []
    for (let index = 0; index < target.length && swatches.length < max; index += step) {
      swatches.push(target[index].hex)
    }
    return swatches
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
  getExcludedColorCodes(brandId) {
    const all = wx.getStorageSync('excluded_color_codes_by_brand') || {}
    return all[brandId] || []
  },
  saveExcludedColorCodes(brandId, codes) {
    const all = wx.getStorageSync('excluded_color_codes_by_brand') || {}
    all[brandId] = (codes || []).filter(Boolean)
    wx.setStorageSync('excluded_color_codes_by_brand', all)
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
        palette: this.buildPaletteLabel(this.data.selectedPaletteId, this.data.selectedColorLimitLabel),
        paletteId: this.data.selectedPaletteId,
        brandId: this.data.selectedBrandId,
        brandName: this.data.selectedBrandName,
        size: this.data.selectedSize,
        colorLimit: this.data.selectedColorLimit,
        colorLimitLabel: this.data.selectedColorLimitLabel,
        photoMode: this.data.photoMode,
        photoModeLabel: this.data.photoModeLabel,
        contentPreset: this.data.contentPreset,
        contentPresetLabel: this.data.contentPresetLabel,
        dithering: this.data.dithering,
        ditheringLabel: this.data.ditheringLabel,
        useInventoryOnly: this.data.useInventoryOnly,
        availableColorCodes: this.data.availableColorCodes,
        excludedColorCodes: this.data.excludedColorCodes,
        qualityWarnings: this.data.qualityWarnings,
        outline: this.data.selectedOutline,
        editState: this.data.confirmedEditState,
        inputImageMeta: this.data.inputImageMeta
      }
      const effectivePalette = buildEffectivePalette(draft)
      if (!effectivePalette.effectiveColorCount) {
        throw new Error('可用色号为空，请关闭库存筛选或清空排除色后再生成')
      }
      if (this.data.useInventoryOnly && effectivePalette.effectiveColorCount < 6) {
        wx.showToast({ title: '可用色过少，效果可能下降', icon: 'none' })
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
          colorCount: task.colorCount,
          paletteId: task.paletteId,
          dithering: task.dithering,
          contentPreset: task.contentPreset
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
