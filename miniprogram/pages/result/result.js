const { getPaletteById, markColors } = require('../../data/palettes')
const { getGenerationTask, saveGenerationTask } = require('../../services/generationStore')
const { generatePatternFromImage } = require('../../services/localPatternGenerator')
const { saveCloudGenerationTask, saveCloudPattern } = require('../../services/cloudTaskStore')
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
    paletteId: '',
    brandId: '',
    brandName: '',
    photoMode: false,
    photoModeLabel: '',
    contentPreset: 'normal',
    contentPresetLabel: '普通',
    dithering: false,
    noiseFilter: false,
    noiseFilterLabel: '',
    backgroundCleanupMode: 'off',
    backgroundCleanupLabel: '关闭',
    ditheringLabel: '未开启',
    useInventoryOnly: false,
    excludedColorCodes: [],
    gridSize: 0,
    resultSizeOptions: ['16脳16', '26脳26', '29脳29', '32脳32', '50脳50', '52脳52', '58脳58', '64脳64', '80脳80', '87脳87', '100脳100', '116脳116'],
    showResultSizeSheet: false,
    resizeGenerating: false,
    samplingCanvasVisible: false,
    saved: false,
    pngExported: false,
    pngTempPath: '',
    showExportSheet: false,
    exportQuality: 'high',
    exportMode: 'full_and_pages',
    exportProgressText: '',
    exporting: false,
    exportGridColor: '#000000',
    exportMirrorX: false,
    exportMirrorY: false,
    exportWatermarkEnabled: false,
    exportWatermarkText: '',
    exportWatermarkBrand: true,
    previewTempPath: '',
    patternPreviewTempPath: '',
    previewReady: false,
    previewShowGrid: true,
    previewShowCodes: true,
    previewShowRuler: false,
    editMode: false,
    editDirty: false,
    editTool: 'brush',
    currentColorCode: '',
    currentColorHex: '',
    currentTextColor: '#1F2328',
    paletteColors: [],
    undoStack: [],
    redoStack: [],
    viewScale: 1,
    viewX: 0,
    viewY: 0,
    editCanvasSize: 620,
    editRulerSize: 34,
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
    materials: []
  },
  onLoad(options) {
    const task = this.resolveTask(options && options.taskId)
    if (!task) {
      wx.showToast({ title: '任务不存在', icon: 'none' })
      return
    }
    this.currentTask = task

    const materials = task.materials || []
    const paletteColors = this.buildPaletteColors(materials)
    const currentColor = paletteColors[0] || { code: '', hex: '#FFFFFF' }
    this.currentGrid = task.grid || []
    this.data.grid = this.currentGrid
    this.setData({
      taskReady: true,
      taskId: task.taskId,
      originImage: task.originImage,
      statusText: this.buildStatusText(task),
      patternSize: task.patternSize,
      beadCount: task.beadCount,
      colorCount: task.colorCount,
      colorLimit: task.colorLimit || task.colorCount,
      paletteId: task.paletteId || task.brandId || '',
      brandId: task.brandId || task.paletteId || '',
      brandName: task.brandName || task.palette || '',
      photoMode: task.photoMode === true,
      photoModeLabel: task.photoModeLabel || '普通图片',
      contentPreset: task.contentPreset || (task.photoMode ? 'portrait' : 'normal'),
      contentPresetLabel: task.contentPresetLabel || task.photoModeLabel || '普通',
      dithering: task.dithering === true,
      ditheringLabel: task.dithering ? '已开启' : '未开启',
      noiseFilter: task.noiseFilter === true,
      noiseFilterLabel: task.noiseFilterLabel || (task.noiseFilter ? '已开启' : '已关闭'),
      backgroundCleanupMode: task.backgroundCleanupMode || 'off',
      backgroundCleanupLabel: task.backgroundCleanupLabel || (task.backgroundCleanupMode === 'light' ? '浅色背景' : '关闭'),
      useInventoryOnly: task.useInventoryOnly === true,
      excludedColorCodes: task.excludedColorCodes || [],
      gridSize: task.gridSize,
      materials,
      paletteColors,
      currentColorCode: currentColor.code,
      currentColorHex: currentColor.hex,
      currentTextColor: this.getReadableTextColor(currentColor.hex),
      editCanvasSize: this.calculateEditCanvasSize(task.gridSize)
    }, () => {
      this.preparePreviewImages()
    })
    trackEvent('result_page_loaded', {
      taskId: task.taskId,
      detail: { size: task.patternSize }
    })
  },
  onShow() {
    if (!this.data.taskReady || !this.data.taskId) return
    const task = this.resolveTask(this.data.taskId)
    if (!task) return
    this.currentTask = task
    this.currentGrid = task.grid || []
    this.data.grid = this.currentGrid
    this.setData({
      statusText: this.buildStatusText(task),
      beadCount: task.beadCount,
      colorCount: task.colorCount,
      colorLimit: task.colorLimit || task.colorCount,
      paletteId: task.paletteId || task.brandId || '',
      brandId: task.brandId || task.paletteId || '',
      brandName: task.brandName || task.palette || '',
      photoMode: task.photoMode === true,
      photoModeLabel: task.photoModeLabel || '普通图片',
      contentPreset: task.contentPreset || (task.photoMode ? 'portrait' : 'normal'),
      contentPresetLabel: task.contentPresetLabel || task.photoModeLabel || '普通',
      dithering: task.dithering === true,
      ditheringLabel: task.dithering ? '已开启' : '未开启',
      noiseFilter: task.noiseFilter === true,
      noiseFilterLabel: task.noiseFilterLabel || (task.noiseFilter ? '已开启' : '已关闭'),
      backgroundCleanupMode: task.backgroundCleanupMode || 'off',
      backgroundCleanupLabel: task.backgroundCleanupLabel || (task.backgroundCleanupMode === 'light' ? '浅色背景' : '关闭'),
      useInventoryOnly: task.useInventoryOnly === true,
      excludedColorCodes: task.excludedColorCodes || [],
      materials: task.materials || [],
      editDirty: task.edited === true,
      previewReady: false
    }, () => {
      this.preparePreviewImages()
    })
  },
  onUnload() {
    clearTimeout(this.editSummaryTimer)
    clearTimeout(this.localPersistTimer)
    if (this.data.editDirty) {
      this.refreshEditSummary()
      this.persistCurrentTask()
    }
  },
  onShareAppMessage() {
    trackEvent('share_started', {
      taskId: this.data.taskId,
      detail: { source: 'result' }
    })
    return {
      title: `${this.data.patternSize} 拼豆图纸 · ${this.data.colorCount} 色 · ${this.data.beadCount} 颗`,
      path: `/pages/index/index?sharedTaskId=${encodeURIComponent(this.data.taskId || '')}`,
      imageUrl: this.data.previewTempPath || this.data.patternPreviewTempPath || ''
    }
  },
  resolveTask(taskId) {
    if (taskId) return getGenerationTask(taskId)
    return null
  },
  buildStatusText(task) {
    const flags = []
    if (task.contentPresetLabel) flags.push(task.contentPresetLabel)
    if (task.dithering) flags.push('抖动')
    if (task.noiseFilter) flags.push('杂色过滤')
    if (task.backgroundCleanupMode === 'light') flags.push('背景清理')
    if (task.useInventoryOnly) flags.push('库存筛选')
    const flagText = flags.length ? ` · ${flags.join(' · ')}` : ''
    return `${task.palette || task.brandName || 'Mard 参考色卡'} · ${task.patternSize}${flagText} · 实际 ${task.colorCount} 色 / 上限 ${task.colorLimit || task.colorCount} 色 · ${task.beadCount} 颗`
  },
  switchTab(e) {
    this.setData({ activeTab: e.currentTarget.dataset.tab })
  },
  openResultSizeSheet() {
    if (this.currentTask && this.currentTask.sourceType === 'template') {
      wx.showToast({ title: '模板图暂不支持重算尺寸', icon: 'none' })
      return
    }
    this.setData({ showResultSizeSheet: true })
  },
  closeResultSizeSheet() {
    if (this.data.resizeGenerating) return
    this.setData({ showResultSizeSheet: false })
  },
  selectResultSize(e) {
    const size = e.currentTarget.dataset.size
    if (!size || size === this.data.patternSize || this.data.resizeGenerating) return

    if (this.data.editDirty) {
      wx.showModal({
        title: '重新生成尺寸？',
        content: '切换尺寸会基于原裁剪图重新生成，当前手动编辑不会自动迁移。',
        confirmText: '重新生成',
        cancelText: '取消',
        success: (res) => {
          if (res.confirm) this.regenerateResultWithSize(size)
        }
      })
      return
    }

    this.regenerateResultWithSize(size)
  },
  async regenerateResultWithSize(size) {
    const baseTask = this.currentTask || {}
    const imagePath = baseTask.originImage || baseTask.imageUrl || ''
    if (!imagePath) {
      wx.showToast({ title: '缺少原图，无法重算', icon: 'none' })
      return
    }

    this.setData({
      resizeGenerating: true,
      samplingCanvasVisible: true,
      previewReady: false
    })
    wx.showLoading({ title: '重新生成中' })

    try {
      const generated = await generatePatternFromImage(this, {
        ...baseTask,
        imagePath,
        size,
        canvasSelector: '#resultPatternSourceCanvas',
        noiseFilter: baseTask.noiseFilter === true,
        backgroundCleanupMode: baseTask.backgroundCleanupMode || 'off',
        backgroundCleanupLabel: baseTask.backgroundCleanupLabel || (baseTask.backgroundCleanupMode === 'light' ? '浅色背景' : '关闭')
      })
      const nextTask = {
        ...baseTask,
        ...generated,
        taskId: baseTask.taskId || generated.taskId,
        createdAt: baseTask.createdAt || generated.createdAt,
        updatedAt: Date.now(),
        edited: false,
        editVersion: baseTask.editVersion || 0
      }
      saveGenerationTask(nextTask)
      saveCloudGenerationTask(nextTask)
      this.applyTaskToPage(nextTask, {
        showResultSizeSheet: false,
        resizeGenerating: false,
        samplingCanvasVisible: false,
        saved: false,
        pngExported: false,
        pngTempPath: ''
      })
      trackEvent('pattern_resized_regenerated', {
        taskId: nextTask.taskId,
        detail: { size }
      })
      wx.hideLoading()
      wx.showToast({ title: '已重新生成', icon: 'success' })
    } catch (error) {
      this.setData({
        resizeGenerating: false,
        samplingCanvasVisible: false
      })
      wx.hideLoading()
      trackError('pattern_resize_regenerate_failed', error, {
        taskId: baseTask.taskId,
        detail: { size }
      })
      wx.showToast({ title: error && error.message ? error.message : '重新生成失败', icon: 'none' })
    }
  },
  applyTaskToPage(task, extraData = {}) {
    const materials = task.materials || []
    const paletteColors = this.buildPaletteColors(materials)
    const currentColor = paletteColors[0] || { code: '', hex: '#FFFFFF' }
    this.currentTask = task
    this.currentGrid = task.grid || []
    this.data.grid = this.currentGrid
    this.setData({
      statusText: this.buildStatusText(task),
      patternSize: task.patternSize,
      beadCount: task.beadCount,
      colorCount: task.colorCount,
      colorLimit: task.colorLimit || task.colorCount,
      paletteId: task.paletteId || task.brandId || '',
      brandId: task.brandId || task.paletteId || '',
      brandName: task.brandName || task.palette || '',
      photoMode: task.photoMode === true,
      photoModeLabel: task.photoModeLabel || '普通图片',
      contentPreset: task.contentPreset || (task.photoMode ? 'portrait' : 'normal'),
      contentPresetLabel: task.contentPresetLabel || task.photoModeLabel || '普通',
      dithering: task.dithering === true,
      ditheringLabel: task.dithering ? '已开启' : '未开启',
      noiseFilter: task.noiseFilter === true,
      noiseFilterLabel: task.noiseFilterLabel || (task.noiseFilter ? '已开启' : '已关闭'),
      backgroundCleanupMode: task.backgroundCleanupMode || 'off',
      backgroundCleanupLabel: task.backgroundCleanupLabel || (task.backgroundCleanupMode === 'light' ? '浅色背景' : '关闭'),
      useInventoryOnly: task.useInventoryOnly === true,
      excludedColorCodes: task.excludedColorCodes || [],
      gridSize: task.gridSize,
      materials,
      paletteColors,
      currentColorCode: currentColor.code,
      currentColorHex: currentColor.hex,
      currentTextColor: this.getReadableTextColor(currentColor.hex),
      editDirty: task.edited === true,
      editCanvasSize: this.calculateEditCanvasSize(task.gridSize),
      previewReady: false,
      ...extraData
    }, () => {
      this.preparePreviewImages()
    })
  },
  togglePreviewOption(e) {
    const key = e.currentTarget.dataset.key
    if (!key) return

    this.setData({
      [key]: !this.data[key],
      previewReady: false
    }, () => {
      if (this.data.editMode) {
        this.renderEditCanvas()
      } else {
        this.preparePreviewImages()
      }
    })
  },
  toggleEditMode() {
    if (!this.data.taskId) return
    wx.navigateTo({ url: `/pages/pattern-editor/editor?taskId=${this.data.taskId}` })
  },
  selectEditTool(e) {
    const tool = e.currentTarget.dataset.tool
    if (!tool) return
    if (tool === this.data.editTool) return
    this.setData({ editTool: tool })
  },
  selectColor(e) {
    const code = e.currentTarget.dataset.code
    const color = this.findColorByCode(code)
    if (!color) return
    if (color.code === this.data.currentColorCode && this.data.editTool !== 'eraser') return
    this.setData({
      currentColorCode: color.code,
      currentColorHex: color.hex,
      currentTextColor: this.getReadableTextColor(color.hex),
      editTool: this.data.editTool === 'eraser' ? 'brush' : this.data.editTool
    })
  },
  onEditCanvasTap(e) {
    if (Date.now() - (this.lastTouchPaintAt || 0) < 320) return
    this.resolveEditIndexFromEvent(e, (index) => {
      if (!Number.isFinite(index) || index < 0) return
      this.handleEditIndex(index)
    })
  },
  handleEditIndex(index) {
    const cell = this.getGrid()[index] || { code: '', color: 'transparent', empty: true }
    if (this.data.editTool === 'picker') {
      if (!cell.code) return
      const color = this.findColorByCode(cell.code)
      if (color) {
        this.setData({
          currentColorCode: color.code,
          currentColorHex: color.hex,
          currentTextColor: this.getReadableTextColor(color.hex),
          editTool: 'brush'
        })
      }
      return
    }

    if (this.data.editTool === 'replace') {
      if (!cell.code || !this.data.currentColorCode || cell.code === this.data.currentColorCode) return
      this.replaceColor(cell.code, this.data.currentColorCode)
      return
    }

    this.paintCellByTool(index)
  },
  onEditBoardTouchStart(e) {
    if (this.data.editTool !== 'brush' && this.data.editTool !== 'eraser') return
    const touch = e.touches && e.touches[0]
    if (!touch) return

    this.beginPaintStroke()
    this.resolveEditIndexFromTouch(touch, (index) => {
      if (!Number.isFinite(index) || index < 0) return
      this.lastPaintIndex = index
      this.paintCellByTool(index, { deferUndo: true })
    })
  },
  onEditBoardTouchMove(e) {
    if (this.data.editTool !== 'brush' && this.data.editTool !== 'eraser') return
    const touch = e.touches && e.touches[0]
    if (!touch) return

    if (!this.paintStrokeActive) {
      this.beginPaintStroke()
    }
    this.resolveEditIndexFromTouch(touch, (index) => {
      if (!Number.isFinite(index) || index < 0) return
      if (index === this.lastPaintIndex) return
      this.lastPaintIndex = index
      this.paintCellByTool(index, { deferUndo: true })
    })
  },
  paintCellByTool(index, options = {}) {
    const cell = this.getGrid()[index] || { code: '', color: 'transparent', empty: true }
    const nextCell = this.data.editTool === 'eraser'
      ? { code: '', color: 'transparent', empty: true }
      : this.createCellByCode(this.data.currentColorCode)
    if (!nextCell || (cell.code || '') === (nextCell.code || '')) return
    this.updateCell(index, nextCell, options)
  },
  onEditBoardTouchEnd() {
    this.lastTouchPaintAt = Date.now()
    this.lastPaintIndex = -1
    this.paintingMoveLock = false
    this.editCanvasRect = null
    this.commitPaintStroke()
  },
  beginPaintStroke() {
    this.paintStrokeActive = true
    this.paintStrokeChanges = []
    this.paintStrokeChangeMap = {}
  },
  commitPaintStroke() {
    if (!this.paintStrokeActive) return
    const changes = (this.paintStrokeChanges || [])
      .map((item) => this.paintStrokeChangeMap[item.index] || item)
      .filter((item) => (item.before && item.before.code) !== (item.after && item.after.code))

    this.paintStrokeActive = false
    this.paintStrokeChanges = []
    this.paintStrokeChangeMap = {}

    if (!changes.length) return
    this.pushUndoOperation(changes)
    this.markEditChanged({ skipRender: true })
  },
  updateCell(index, nextCell, options = {}) {
    const grid = this.getGrid()
    const before = grid[index] || { code: '', color: 'transparent', empty: true }
    const change = { index, before: { ...before }, after: { ...nextCell } }

    if (options.deferUndo) {
      if (!this.paintStrokeChangeMap) {
        this.beginPaintStroke()
      }
      if (this.paintStrokeChangeMap[index]) {
        this.paintStrokeChangeMap[index].after = { ...nextCell }
      } else {
        this.paintStrokeChangeMap[index] = change
        this.paintStrokeChanges.push(change)
      }
      this.applyCellChanges([{ index, cell: nextCell }], { partial: true, deferCommit: true })
      return
    }

    this.pushUndoOperation([change])
    this.applyCellChanges([{ index, cell: nextCell }], { partial: true })
  },
  replaceColor(sourceCode, targetCode) {
    const targetCell = this.createCellByCode(targetCode)
    if (!targetCell) return

    const changes = []
    this.getGrid().forEach((cell, index) => {
      if (cell && cell.code === sourceCode) {
        changes.push({ index, before: { ...cell }, after: { ...targetCell } })
      }
    })
    if (!changes.length) return

    this.pushUndoOperation(changes)
    this.applyCellChanges(changes.map((item) => ({ index: item.index, cell: item.after })))
  },
  pushUndoOperation(changes) {
    if (!changes || !changes.length) return
    this.setData({
      undoStack: this.data.undoStack.concat([{ changes }]).slice(-60),
      redoStack: []
    })
  },
  undoEdit() {
    const undoStack = this.data.undoStack.slice()
    const operation = undoStack.pop()
    if (!operation || !operation.changes) return

    this.setData({
      undoStack,
      redoStack: this.data.redoStack.concat([operation]).slice(-60)
    })
    this.applyCellChanges(operation.changes.map((item) => ({ index: item.index, cell: item.before })), {
      partial: operation.changes.length < 240
    })
  },
  redoEdit() {
    const redoStack = this.data.redoStack.slice()
    const operation = redoStack.pop()
    if (!operation || !operation.changes) return

    this.setData({
      undoStack: this.data.undoStack.concat([operation]).slice(-60),
      redoStack
    })
    this.applyCellChanges(operation.changes.map((item) => ({ index: item.index, cell: item.after })), {
      partial: operation.changes.length < 240
    })
  },
  applyCellChanges(changes, options = {}) {
    const grid = this.getGrid()
    changes.forEach((change) => {
      grid[change.index] = change.cell
    })
    this.currentGrid = grid
    this.data.grid = grid

    if (this.data.editMode) {
      if (options.partial) {
        this.renderEditCells(changes)
      } else {
        this.renderEditCanvas()
      }
    }

    if (options.deferCommit) return
    this.markEditChanged({ skipRender: true })
  },
  markEditChanged(options = {}) {
    const patch = {}
    if (!this.data.editDirty) patch.editDirty = true
    if (this.data.previewReady) patch.previewReady = false
    this.data.editDirty = true
    this.data.previewReady = false

    const afterUpdate = () => {
      if (!options.skipRender) {
        this.renderEditCanvas()
      }
      this.scheduleEditSummaryRefresh()
      this.scheduleLocalPersist()
    }

    if (Object.keys(patch).length) {
      this.setData(patch, afterUpdate)
    } else {
      afterUpdate()
    }
  },
  persistCurrentTask(options = {}) {
    const task = this.buildCurrentTask()
    saveGenerationTask(task)
    if (options.syncCloud) {
      saveCloudGenerationTask(task)
    }
  },
  buildCurrentTask() {
    const baseTask = this.currentTask || {}
    const draft = getApp().globalData.currentDraft || {}
    const grid = this.getGrid()
    const materials = this.buildMaterialStats(grid)
    const beadCount = grid.filter((cell) => cell && cell.code).length
    this.currentTask = {
      ...baseTask,
      taskId: this.data.taskId,
      status: 'success',
      originImage: this.data.originImage,
      imageId: baseTask.imageId || '',
      imageUrl: baseTask.imageUrl || this.data.originImage,
      uploadMode: baseTask.uploadMode || 'local',
      sourceType: baseTask.sourceType || baseTask.source || (baseTask.uploadMode === 'template' ? 'template' : 'upload'),
      editable: true,
      edited: this.data.editDirty || baseTask.edited === true,
      editVersion: baseTask.editVersion || (this.data.editDirty ? 1 : 0),
      previewOptions: {
        showGrid: this.data.previewShowGrid,
        showCodes: this.data.previewShowCodes,
        showRuler: this.data.previewShowRuler
      },
      palette: baseTask.palette || draft.palette || 'Mard 244 色',
      paletteId: baseTask.paletteId || draft.paletteId || 'mard',
      brandId: baseTask.brandId || draft.brandId || this.data.brandId || baseTask.paletteId || 'mard',
      brandName: baseTask.brandName || draft.brandName || this.data.brandName || baseTask.palette || 'Mard',
      patternSize: this.data.patternSize,
      colorLimit: this.data.colorLimit || this.data.colorCount,
      photoMode: this.data.photoMode,
      photoModeLabel: this.data.photoModeLabel,
      contentPreset: baseTask.contentPreset || draft.contentPreset || this.data.contentPreset || 'normal',
      contentPresetLabel: baseTask.contentPresetLabel || draft.contentPresetLabel || this.data.contentPresetLabel || '普通',
      dithering: baseTask.dithering === true || draft.dithering === true || this.data.dithering === true,
      ditheringLabel: baseTask.ditheringLabel || draft.ditheringLabel || this.data.ditheringLabel || '未开启',
      noiseFilter: baseTask.noiseFilter === true || draft.noiseFilter === true || this.data.noiseFilter === true,
      noiseFilterLabel: baseTask.noiseFilterLabel || draft.noiseFilterLabel || this.data.noiseFilterLabel || '已关闭',
      backgroundCleanupMode: baseTask.backgroundCleanupMode || draft.backgroundCleanupMode || this.data.backgroundCleanupMode || 'off',
      backgroundCleanupLabel: baseTask.backgroundCleanupLabel || draft.backgroundCleanupLabel || this.data.backgroundCleanupLabel || '关闭',
      useInventoryOnly: baseTask.useInventoryOnly === true || draft.useInventoryOnly === true || this.data.useInventoryOnly === true,
      availableColorCodes: baseTask.availableColorCodes || draft.availableColorCodes || [],
      excludedColorCodes: baseTask.excludedColorCodes || draft.excludedColorCodes || this.data.excludedColorCodes || [],
      qualityWarnings: baseTask.qualityWarnings || draft.qualityWarnings || [],
      exportConfig: baseTask.exportConfig || null,
      gridSize: this.data.gridSize,
      grid,
      materials,
      beadCount,
      colorCount: materials.length,
      updatedAt: Date.now(),
      createdAt: baseTask.createdAt || Date.now()
    }
    return { ...this.currentTask }
  },
  getGrid() {
    if (!this.currentGrid) {
      this.currentGrid = this.data.grid || []
    }
    return this.currentGrid
  },
  buildPaletteColors(materials) {
    const task = this.currentTask || {}
    const palette = getPaletteById(task.paletteId || task.brandId || this.data.paletteId || this.data.brandId)
    const seen = {}
    const fromMaterials = (materials || []).map((item) => ({
      code: item.code,
      hex: item.hex,
      name: item.name
    }))
    return fromMaterials
      .concat((palette.colors || markColors).slice(0, 32).map((item) => ({ code: item.code, hex: item.hex, name: item.name })))
      .filter((item) => {
        if (!item || !item.code || seen[item.code]) return false
        seen[item.code] = true
        return true
      })
  },
  buildMaterialStats(grid) {
    const countMap = {}
    ;(grid || []).forEach((cell) => {
      if (!cell || !cell.code) return
      countMap[cell.code] = (countMap[cell.code] || 0) + 1
    })

    return Object.keys(countMap).map((code) => {
      const color = this.findColorByCode(code) || { code, name: code, hex: '#000000' }
      return {
        code,
        name: color.name || code,
        hex: color.hex,
        count: countMap[code]
      }
    }).sort((a, b) => b.count - a.count)
  },
  createCellByCode(code) {
    const color = this.findColorByCode(code)
    if (!color) return null
    return {
      code: color.code,
      color: color.hex
    }
  },
  findColorByCode(code, colors) {
    const target = String(code || '')
    if (!target) return null
    const task = this.currentTask || {}
    const palette = getPaletteById(task.paletteId || task.brandId || this.data.paletteId || this.data.brandId)
    return (colors || this.data.paletteColors || markColors).find((item) => item.code === target) ||
      (palette.colors || []).find((item) => item.code === target) ||
      markColors.find((item) => item.code === target) ||
      null
  },
  calculateEditCanvasSize(gridSize) {
    const size = Number(gridSize) || 0
    if (!size) return 620
    const cellSize = size >= 100 ? 14 : size >= 80 ? 16 : size >= 64 ? 18 : 20
    return Math.max(620, Math.min(1680, size * cellSize + this.data.editRulerSize))
  },
  renderEditCanvas() {
    if (!this.data.editMode) return

    const grid = this.getGrid()
    const gridSize = Number(this.data.gridSize) || 0
    const canvasSize = Number(this.data.editCanvasSize) || 620
    if (!gridSize || !grid.length) return

    const ctx = wx.createCanvasContext('editCanvas', this)
    const showRuler = this.data.previewShowRuler
    const rulerSize = showRuler ? Number(this.data.editRulerSize) || 34 : 0
    const gridPixels = canvasSize - rulerSize
    const cellSize = gridPixels / gridSize

    ctx.setFillStyle('#FFFFFF')
    ctx.fillRect(0, 0, canvasSize, canvasSize)

    if (showRuler) {
      this.drawEditRuler(ctx, gridSize, rulerSize, 0, gridPixels, rulerSize, 'top')
      this.drawEditRuler(ctx, gridSize, 0, rulerSize, gridPixels, rulerSize, 'left')
    }

    grid.forEach((cell, index) => {
      this.drawEditCell(ctx, cell, index, { gridSize, rulerSize, cellSize })
    })

    ctx.draw(false)
  },
  renderEditCells(changes) {
    if (!this.data.editMode || !changes || !changes.length) return
    const grid = this.getGrid()
    const gridSize = Number(this.data.gridSize) || 0
    const canvasSize = Number(this.data.editCanvasSize) || 620
    if (!gridSize || !grid.length) return

    const rulerSize = this.data.previewShowRuler ? Number(this.data.editRulerSize) || 34 : 0
    const cellSize = (canvasSize - rulerSize) / gridSize
    const ctx = wx.createCanvasContext('editCanvas', this)
    changes.forEach((change) => {
      this.drawEditCell(ctx, grid[change.index], change.index, { gridSize, rulerSize, cellSize })
    })
    ctx.draw(true)
  },
  drawEditCell(ctx, cell, index, metrics) {
    const x = metrics.rulerSize + (index % metrics.gridSize) * metrics.cellSize
    const y = metrics.rulerSize + Math.floor(index / metrics.gridSize) * metrics.cellSize
    ctx.setFillStyle(cell && cell.code ? cell.color : '#FFFFFF')
    ctx.fillRect(x, y, metrics.cellSize, metrics.cellSize)

    if (this.data.previewShowGrid) {
      ctx.setStrokeStyle('#D5D5D5')
      ctx.setLineWidth(1)
      ctx.strokeRect(x, y, metrics.cellSize, metrics.cellSize)
    }

    if (this.data.previewShowCodes && cell && cell.code && metrics.cellSize >= 12) {
      ctx.setFillStyle(this.getReadableTextColor(cell.color))
      ctx.setTextAlign('center')
      ctx.setTextBaseline('middle')
      ctx.setFontSize(Math.max(7, Math.floor(metrics.cellSize * 0.34)))
      ctx.fillText(cell.code, x + metrics.cellSize / 2, y + metrics.cellSize / 2)
    }
  },
  drawEditRuler(ctx, gridSize, x, y, gridPixels, rulerSize, position) {
    const cellSize = gridPixels / gridSize
    ctx.setFillStyle('#F8D84A')
    if (position === 'top') {
      ctx.fillRect(x, y, gridPixels, rulerSize)
      for (let i = 0; i < gridSize; i += 1) {
        const left = x + i * cellSize
        ctx.setStrokeStyle('#C99A00')
        ctx.strokeRect(left, y, cellSize, rulerSize)
        if (i === 0 || (i + 1) % 5 === 0 || i === gridSize - 1) {
          ctx.setFillStyle('#2E3138')
          ctx.setTextAlign('center')
          ctx.setTextBaseline('middle')
          ctx.setFontSize(9)
          ctx.fillText(String(i + 1), left + cellSize / 2, y + rulerSize / 2)
        }
      }
      return
    }

    ctx.fillRect(x, y, rulerSize, gridPixels)
    for (let i = 0; i < gridSize; i += 1) {
      const top = y + i * cellSize
      ctx.setStrokeStyle('#C99A00')
      ctx.strokeRect(x, top, rulerSize, cellSize)
      if (i === 0 || (i + 1) % 5 === 0 || i === gridSize - 1) {
        ctx.setFillStyle('#2E3138')
        ctx.setTextAlign('center')
        ctx.setTextBaseline('middle')
        ctx.setFontSize(9)
        ctx.fillText(String(i + 1), x + rulerSize / 2, top + cellSize / 2)
      }
    }
  },
  resolveEditIndexFromEvent(e, callback) {
    const touch = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0])
    if (touch) {
      this.resolveEditIndexFromTouch(touch, callback)
      return
    }
    if (e.detail && Number.isFinite(e.detail.x) && Number.isFinite(e.detail.y)) {
      callback(this.resolveEditIndexFromCanvasPoint(e.detail.x, e.detail.y))
    }
  },
  resolveEditIndexFromTouch(touch, callback) {
    if (!touch || typeof callback !== 'function') return
    if (this.editCanvasRect) {
      callback(this.resolveEditIndexFromClientPoint(touch.clientX, touch.clientY, this.editCanvasRect))
      return
    }

    wx.createSelectorQuery()
      .in(this)
      .select('.edit-canvas')
      .boundingClientRect((rect) => {
        if (!rect) return
        this.editCanvasRect = rect
        callback(this.resolveEditIndexFromClientPoint(touch.clientX, touch.clientY, rect))
      })
      .exec()
  },
  resolveEditIndexFromClientPoint(clientX, clientY, rect) {
    if (!rect || !rect.width || !rect.height) return -1
    const canvasSize = Number(this.data.editCanvasSize) || 620
    const x = ((clientX - rect.left) / rect.width) * canvasSize
    const y = ((clientY - rect.top) / rect.height) * canvasSize
    return this.resolveEditIndexFromCanvasPoint(x, y)
  },
  resolveEditIndexFromCanvasPoint(x, y) {
    const gridSize = Number(this.data.gridSize) || 0
    const canvasSize = Number(this.data.editCanvasSize) || 620
    const rulerSize = this.data.previewShowRuler ? Number(this.data.editRulerSize) || 34 : 0
    const gridPixels = canvasSize - rulerSize
    if (!gridSize || x < rulerSize || y < rulerSize || x >= canvasSize || y >= canvasSize) return -1
    const col = Math.floor((x - rulerSize) / (gridPixels / gridSize))
    const row = Math.floor((y - rulerSize) / (gridPixels / gridSize))
    if (col < 0 || row < 0 || col >= gridSize || row >= gridSize) return -1
    return row * gridSize + col
  },
  scheduleEditSummaryRefresh() {
    clearTimeout(this.editSummaryTimer)
    this.editSummaryTimer = setTimeout(() => {
      this.refreshEditSummary()
    }, 260)
  },
  refreshEditSummary() {
    const grid = this.getGrid()
    const materials = this.buildMaterialStats(grid)
    const beadCount = grid.filter((cell) => cell && cell.code).length
    this.setData({
      materials,
      beadCount,
      colorCount: materials.length
    })
  },
  scheduleLocalPersist() {
    clearTimeout(this.localPersistTimer)
    this.localPersistTimer = setTimeout(() => {
      this.refreshEditSummary()
      this.persistCurrentTask()
    }, 1200)
  },
  resetView() {
    this.viewScale = 1
    this.viewX = 0
    this.viewY = 0
    this.setData({
      viewScale: 1,
      viewX: 0,
      viewY: 0
    })
  },
  onViewChange(e) {
    const detail = e.detail || {}
    this.viewX = detail.x || 0
    this.viewY = detail.y || 0
    this.data.viewX = this.viewX
    this.data.viewY = this.viewY
  },
  onViewScale(e) {
    const detail = e.detail || {}
    this.viewScale = detail.scale || this.data.viewScale
    this.data.viewScale = this.viewScale
  },
  regenerate() {
    wx.navigateBack()
  },
  async exportPNG() {
    this.setData({ showExportSheet: true })
  },
  exportPatternDataFile() {
    try {
      const filePath = this.writePatternDataFile()
      this.recordExport('data_file', filePath, {
        exportMode: 'data_file',
        pageCount: 1,
        cellSize: 0,
        gridSize: this.data.gridSize,
        estimatedPixels: 0,
        fileSizeLimitMB: 0
      })
      trackEvent('pattern_data_exported', {
        taskId: this.data.taskId,
        detail: { gridSize: this.data.gridSize, filePath }
      })
      wx.showModal({
        title: '图纸数据已导出',
        content: '数据已保存到小程序本地文件，可用于后续版本继续编辑或备份。',
        showCancel: false
      })
    } catch (error) {
      trackError('pattern_data_export_failed', error, { taskId: this.data.taskId })
      wx.showToast({ title: error && error.message ? error.message : '数据导出失败', icon: 'none' })
    }
  },
  writePatternDataFile() {
    if (!wx.getFileSystemManager || !wx.env || !wx.env.USER_DATA_PATH) {
      throw new Error('当前环境不支持文件导出')
    }

    this.refreshEditSummary()
    const data = this.buildPatternDataFile()
    const safeTaskId = String(this.data.taskId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_')
    const filePath = `${wx.env.USER_DATA_PATH}/magic-bead-pattern-${safeTaskId}.json`
    wx.getFileSystemManager().writeFileSync(filePath, JSON.stringify(data))
    return filePath
  },
  buildPatternDataFile() {
    const currentTask = this.buildCurrentTask()
    return {
      format: 'magic-bead-pattern',
      version: '1.6.0',
      name: currentTask.title || '神奇拼豆图纸',
      createdAt: currentTask.createdAt || Date.now(),
      exportedAt: Date.now(),
      sourceType: currentTask.sourceType || currentTask.source || 'upload',
      grid: {
        width: this.data.gridSize,
        height: this.data.gridSize
      },
      palette: {
        brandId: currentTask.brandId,
        brandName: currentTask.brandName,
        paletteId: currentTask.paletteId,
        colors: this.data.paletteColors || []
      },
      cells: {
        encoding: 'code-csv',
        data: this.getGrid().map((cell) => (cell && cell.code ? cell.code : '')).join(',')
      },
      materials: currentTask.materials || [],
      beadCount: currentTask.beadCount,
      colorCount: currentTask.colorCount,
      options: {
        patternSize: currentTask.patternSize,
        colorLimit: currentTask.colorLimit,
        contentPreset: currentTask.contentPreset,
        dithering: currentTask.dithering === true,
        noiseFilter: currentTask.noiseFilter === true,
        backgroundCleanupMode: currentTask.backgroundCleanupMode || 'off',
        useInventoryOnly: currentTask.useInventoryOnly === true,
        excludedColorCodes: currentTask.excludedColorCodes || [],
        exportConfig: currentTask.exportConfig || null
      }
    }
  },
  closeExportSheet() {
    this.setData({ showExportSheet: false })
  },
  selectExportQuality(e) {
    this.setData({ exportQuality: e.currentTarget.dataset.value })
  },
  selectExportMode(e) {
    this.setData({ exportMode: e.currentTarget.dataset.value || 'full_and_pages' })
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
  toggleExportWatermark(e) {
    this.setData({ exportWatermarkEnabled: e.detail.value === true })
  },
  toggleExportWatermarkBrand(e) {
    this.setData({ exportWatermarkBrand: e.detail.value === true })
  },
  onExportWatermarkInput(e) {
    this.setData({ exportWatermarkText: String(e.detail.value || '').slice(0, 16) })
  },
  async confirmExportPNG() {
    wx.showLoading({ title: '准备导出' })
    this.setData({ exporting: true, exportProgressText: '' })
    try {
      this.refreshEditSummary()
      const exportPlan = this.buildExportPlan()
      const tempFilePaths = []
      let savedCount = 0

      if (this.data.exportMode === 'materials') {
        wx.showLoading({ title: '导出材料清单' })
        const materialPath = await this.generateMaterialListPng()
        tempFilePaths.push(materialPath)
        if (await this.savePngToAlbum(materialPath)) savedCount += 1
      }

      if (this.data.exportMode === 'full' || this.data.exportMode === 'full_and_pages') {
        wx.showLoading({ title: '导出完整图' })
        const tempFilePath = await this.generatePatternPng()
        tempFilePaths.push(tempFilePath)
        if (await this.savePngToAlbum(tempFilePath)) savedCount += 1
      }

      if (this.data.exportMode === 'pages' || this.data.exportMode === 'full_and_pages') {
        const pages = this.buildExportPages()
        for (let index = 0; index < pages.length; index += 1) {
          const progress = `正在导出 ${index + 1}/${pages.length}`
          this.setData({ exportProgressText: progress })
          wx.showLoading({ title: progress })
          const pagePath = await this.generatePatternPagePng(pages[index])
          tempFilePaths.push(pagePath)
          if (await this.savePngToAlbum(pagePath)) savedCount += 1
        }
      }

      const firstPath = tempFilePaths[0] || ''
      this.recordExport(this.data.exportMode === 'materials' ? 'materials' : 'png', firstPath, exportPlan)
      this.persistExportConfig(exportPlan)
      this.setData({
        showExportSheet: false,
        pngExported: true,
        pngTempPath: firstPath,
        exporting: false,
        exportProgressText: ''
      })
      trackEvent('png_export_success', {
        taskId: this.data.taskId,
        detail: {
          savedToAlbum: savedCount > 0,
          savedCount,
          exportMode: exportPlan.exportMode,
          pageCount: exportPlan.pageCount
        }
      })
      wx.hideLoading()
      wx.showToast({
        title: savedCount > 0 ? `已保存 ${savedCount} 张` : 'PNG 已生成',
        icon: 'success'
      })
    } catch (error) {
      this.setData({ showExportSheet: false, exporting: false, exportProgressText: '' })
      wx.hideLoading()
      trackError('png_export_failed', error, {
        taskId: this.data.taskId,
        detail: {
          exportMode: this.data.exportMode,
          progress: this.data.exportProgressText
        }
      })
      wx.showToast({ title: error && error.message ? error.message : 'PNG 生成失败', icon: 'none' })
    }
  },
  recordExport(type, filePath, exportPlan = {}) {
    const logs = wx.getStorageSync('generation_export_logs') || []
    logs.unshift({
      id: `${type}_${Date.now()}`,
      taskId: this.data.taskId,
      type,
      filePath: filePath || '',
      patternSize: this.data.patternSize,
      beadCount: this.data.beadCount,
      exportMode: exportPlan.exportMode || this.data.exportMode,
      pageCount: exportPlan.pageCount || 1,
      cellSize: exportPlan.cellSize || 0,
      gridSize: exportPlan.gridSize || this.data.gridSize,
      estimatedPixels: exportPlan.estimatedPixels || 0,
      fileSizeLimitMB: exportPlan.fileSizeLimitMB || 20,
      watermarkEnabled: this.data.exportWatermarkEnabled === true,
      watermarkBrand: this.data.exportWatermarkBrand === true,
      watermarkText: this.data.exportWatermarkEnabled ? this.data.exportWatermarkText : '',
      createdAt: Date.now()
    })
    wx.setStorageSync('generation_export_logs', logs.slice(0, 100))
  },
  persistExportConfig(exportPlan) {
    const task = this.buildCurrentTask()
    task.exportConfig = {
      exportMode: exportPlan.exportMode,
      pageCount: exportPlan.pageCount,
      cellSize: exportPlan.cellSize,
      gridSize: exportPlan.gridSize,
      estimatedPixels: exportPlan.estimatedPixels,
      fileSizeLimitMB: exportPlan.fileSizeLimitMB,
      watermarkEnabled: this.data.exportWatermarkEnabled === true,
      watermarkBrand: this.data.exportWatermarkBrand === true,
      watermarkText: this.data.exportWatermarkEnabled ? this.data.exportWatermarkText : ''
    }
    this.currentTask = task
    saveGenerationTask(task)
  },
  buildExportPlan() {
    const fullMetrics = this.getFullExportMetrics()
    const pages = this.buildExportPages()
    const pageCount = this.data.exportMode === 'full' || this.data.exportMode === 'materials'
      ? 1
      : (this.data.exportMode === 'pages' ? pages.length : pages.length + 1)
    return {
      exportMode: this.data.exportMode,
      pageCount,
      cellSize: fullMetrics.cellSize,
      gridSize: this.data.gridSize,
      estimatedPixels: fullMetrics.canvasWidth * fullMetrics.canvasHeight,
      fileSizeLimitMB: 20
    }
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
      const cells = this.getGrid()

      if (!gridSize || !cells.length) {
        reject(new Error('empty grid'))
        return
      }

      const ctx = wx.createCanvasContext(canvasId, this)
      ctx.setFillStyle(type === 'beads' ? '#FFFDF7' : '#FFFFFF')
      ctx.fillRect(0, 0, canvasSize, canvasSize)

      const showRuler = type === 'pattern' && this.data.previewShowRuler
      const rulerSize = showRuler ? 34 : 0
      const padding = type === 'beads' ? 36 : 54
      const gridPixels = canvasSize - padding * 2 - rulerSize
      const cellSize = gridPixels / gridSize
      const gridStartX = padding + rulerSize
      const gridStartY = padding + rulerSize

      if (showRuler) {
        this.drawPreviewRuler(ctx, gridSize, gridStartX, padding, gridPixels, rulerSize, 'top')
        this.drawPreviewRuler(ctx, gridSize, padding, gridStartY, gridPixels, rulerSize, 'left')
      }

      cells.forEach((cell, index) => {
        const x = (type === 'beads' ? padding : gridStartX) + (index % gridSize) * cellSize
        const y = (type === 'beads' ? padding : gridStartY) + Math.floor(index / gridSize) * cellSize

        if (type === 'beads') {
          if (!cell || !cell.code) return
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

        ctx.setFillStyle(cell && cell.code ? cell.color : '#FFFFFF')
        ctx.fillRect(x, y, cellSize, cellSize)
        if (this.data.previewShowGrid) {
          ctx.setStrokeStyle('#D2D2D2')
          ctx.setLineWidth(1)
          ctx.strokeRect(x, y, cellSize, cellSize)
        }
        if (this.data.previewShowCodes && cell && cell.code && cellSize >= 13) {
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
      const cells = this.getGrid()

      if (!gridSize || !cells.length) {
        reject(new Error('empty grid'))
        return
      }

      const materials = this.buildMaterialStats(cells)
      const metrics = this.getFullExportMetrics()
      const cellSize = metrics.cellSize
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
      const footerRows = Math.ceil(materials.length / footerColumns)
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
      if (this.data.exportWatermarkBrand) {
        ctx.fillText('神奇拼豆工厂', canvasWidth / 2, 35)
      }
      ctx.setFillStyle('#6F7482')
      ctx.setFontSize(16)
      ctx.fillText(`${this.data.statusText}`, canvasWidth / 2, this.data.exportWatermarkBrand ? 61 : 42)

      this.drawAxis(ctx, gridSize, gridStartX, titleHeight, gridPixels, axisSize, 'top')
      this.drawAxis(ctx, gridSize, gridStartX, gridStartY + gridPixels, gridPixels, axisSize, 'bottom')
      this.drawAxis(ctx, gridSize, 0, gridStartY, gridPixels, axisSize, 'left')
      this.drawAxis(ctx, gridSize, gridStartX + gridPixels, gridStartY, gridPixels, axisSize, 'right')

      for (let index = 0; index < cells.length; index += 1) {
        const cell = this.getExportCell(index)
        const x = gridStartX + (index % gridSize) * cellSize
        const y = gridStartY + Math.floor(index / gridSize) * cellSize
        ctx.setFillStyle(cell && cell.code ? cell.color : '#FFFFFF')
        ctx.fillRect(x, y, cellSize, cellSize)
        ctx.setStrokeStyle(this.data.exportGridColor)
        ctx.setLineWidth(1)
        ctx.strokeRect(x, y, cellSize, cellSize)

        if (!cell || !cell.code) continue
        ctx.setFillStyle(this.getReadableTextColor(cell.color))
        ctx.setFontSize(this.getExportCodeFontSize(cellSize))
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
        columns: footerColumns,
        materials
      })
      this.drawExportWatermark(ctx, canvasWidth, canvasHeight)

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
  generateMaterialListPng() {
    return new Promise((resolve, reject) => {
      const materials = this.buildMaterialStats(this.getGrid())
      if (!materials.length) {
        reject(new Error('材料清单为空'))
        return
      }

      const canvasWidth = 1200
      const padding = 48
      const titleHeight = 150
      const columnCount = 3
      const columnGap = 24
      const rowHeight = 78
      const itemWidth = Math.floor((canvasWidth - padding * 2 - columnGap * (columnCount - 1)) / columnCount)
      const rowCount = Math.ceil(materials.length / columnCount)
      const canvasHeight = titleHeight + rowCount * rowHeight + 72
      const ctx = wx.createCanvasContext('patternExportCanvas', this)

      ctx.setFillStyle('#FFFDF7')
      ctx.fillRect(0, 0, canvasWidth, canvasHeight)
      ctx.setFillStyle('#2E3138')
      ctx.setTextAlign('left')
      ctx.setTextBaseline('middle')
      ctx.setFontSize(36)
      ctx.fillText('材料清单', padding, 48)
      ctx.setFontSize(20)
      ctx.setFillStyle('#6F7482')
      ctx.fillText(`${this.data.patternSize} · ${this.data.brandName || this.data.paletteId || '参考色卡'} · ${materials.length} 色 · ${this.data.beadCount} 颗`, padding, 92)
      if (this.data.exportWatermarkBrand) {
        ctx.fillText('神奇拼豆工厂', padding, 124)
      }

      materials.forEach((item, index) => {
        const col = index % columnCount
        const row = Math.floor(index / columnCount)
        const x = padding + col * (itemWidth + columnGap)
        const y = titleHeight + row * rowHeight

        ctx.setFillStyle('#FFFFFF')
        ctx.fillRect(x, y, itemWidth, rowHeight - 14)
        ctx.setStrokeStyle('#EDE8D8')
        ctx.setLineWidth(2)
        ctx.strokeRect(x, y, itemWidth, rowHeight - 14)
        ctx.setFillStyle(item.hex)
        ctx.fillRect(x + 14, y + 13, 42, 42)
        ctx.setStrokeStyle('rgba(46,49,56,.18)')
        ctx.strokeRect(x + 14, y + 13, 42, 42)
        ctx.setFillStyle('#2E3138')
        ctx.setTextAlign('left')
        ctx.setFontSize(18)
        ctx.fillText(item.code, x + 70, y + 23)
        ctx.setFillStyle('#6F7482')
        ctx.setFontSize(14)
        ctx.fillText(String(item.name || item.code).slice(0, 14), x + 70, y + 48)
        ctx.setFillStyle('#2E3138')
        ctx.setTextAlign('right')
        ctx.setFontSize(22)
        ctx.fillText(`${item.count} 颗`, x + itemWidth - 16, y + 33)
      })
      this.drawExportWatermark(ctx, canvasWidth, canvasHeight)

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
  getFullExportMetrics() {
    const gridSize = Number(this.data.gridSize) || 0
    const high = gridSize >= 116 ? 28 : (gridSize >= 100 ? 32 : (gridSize >= 80 ? 36 : (gridSize > 64 ? 32 : 28)))
    const medium = gridSize >= 116 ? 24 : (gridSize >= 100 ? 26 : (gridSize >= 80 ? 28 : 24))
    const low = gridSize >= 116 ? 18 : (gridSize >= 100 ? 20 : (gridSize >= 80 ? 22 : 18))
    const qualityCellSizeMap = { high, medium, low }
    const cellSize = qualityCellSizeMap[this.data.exportQuality] || high
    const axisSize = 28
    const titleHeight = 76
    const footerGap = 34
    const swatchWidth = 72
    const swatchGap = 10
    const swatchHeight = 58
    const footerLabelHeight = 34
    const gridPixels = gridSize * cellSize
    const canvasWidth = gridPixels + axisSize * 2
    const materials = this.buildMaterialStats(this.getGrid())
    const footerColumns = Math.max(1, Math.floor((canvasWidth - swatchGap) / (swatchWidth + swatchGap)))
    const footerRows = Math.ceil(materials.length / footerColumns)
    const footerHeight = footerLabelHeight + footerRows * (swatchHeight + swatchGap) + 24
    const canvasHeight = titleHeight + axisSize + gridPixels + axisSize + footerGap + footerHeight
    return { cellSize, canvasWidth, canvasHeight }
  },
  buildExportPages() {
    const gridSize = Number(this.data.gridSize) || 0
    const pageSize = gridSize >= 80 ? 40 : 32
    const pages = []
    let pageNumber = 1
    for (let row = 0; row < gridSize; row += pageSize) {
      for (let col = 0; col < gridSize; col += pageSize) {
        pages.push({
          pageNumber,
          rowStart: row,
          rowEnd: Math.min(gridSize - 1, row + pageSize - 1),
          colStart: col,
          colEnd: Math.min(gridSize - 1, col + pageSize - 1),
          pageSize
        })
        pageNumber += 1
      }
    }
    return pages
  },
  generatePatternPagePng(page) {
    return new Promise((resolve, reject) => {
      const gridSize = this.data.gridSize
      const colCount = page.colEnd - page.colStart + 1
      const rowCount = page.rowEnd - page.rowStart + 1
      const cellSize = 48
      const axisSize = 42
      const titleHeight = 92
      const footerHeight = 110
      const gridPixelsX = colCount * cellSize
      const gridPixelsY = rowCount * cellSize
      const canvasWidth = gridPixelsX + axisSize * 2
      const canvasHeight = titleHeight + axisSize + gridPixelsY + axisSize + footerHeight
      const gridStartX = axisSize
      const gridStartY = titleHeight + axisSize
      const ctx = wx.createCanvasContext('patternExportCanvas', this)

      ctx.setFillStyle('#FFFFFF')
      ctx.fillRect(0, 0, canvasWidth, canvasHeight)
      ctx.setFillStyle('#2E3138')
      ctx.setTextAlign('center')
      ctx.setTextBaseline('middle')
      ctx.setFontSize(28)
      ctx.fillText(`局部分页 ${page.pageNumber}`, canvasWidth / 2, 30)
      ctx.setFontSize(16)
      ctx.setFillStyle('#6F7482')
      ctx.fillText(`行 ${page.rowStart + 1}-${page.rowEnd + 1} · 列 ${page.colStart + 1}-${page.colEnd + 1} · ${this.data.patternSize}`, canvasWidth / 2, 62)

      this.drawPartialAxis(ctx, page, gridStartX, titleHeight, gridPixelsX, axisSize, 'top')
      this.drawPartialAxis(ctx, page, gridStartX, gridStartY + gridPixelsY, gridPixelsX, axisSize, 'bottom')
      this.drawPartialAxis(ctx, page, 0, gridStartY, gridPixelsY, axisSize, 'left')
      this.drawPartialAxis(ctx, page, gridStartX + gridPixelsX, gridStartY, gridPixelsY, axisSize, 'right')

      for (let row = page.rowStart; row <= page.rowEnd; row += 1) {
        for (let col = page.colStart; col <= page.colEnd; col += 1) {
          const cell = this.getExportCellByCoordinate(col, row)
          const x = gridStartX + (col - page.colStart) * cellSize
          const y = gridStartY + (row - page.rowStart) * cellSize
          ctx.setFillStyle(cell && cell.code ? cell.color : '#FFFFFF')
          ctx.fillRect(x, y, cellSize, cellSize)
          ctx.setStrokeStyle(this.data.exportGridColor)
          ctx.setLineWidth(1)
          ctx.strokeRect(x, y, cellSize, cellSize)
          if (cell && cell.code) {
            ctx.setFillStyle(this.getReadableTextColor(cell.color))
            ctx.setTextAlign('center')
            ctx.setTextBaseline('middle')
            ctx.setFontSize(this.getExportCodeFontSize(cellSize))
            ctx.fillText(cell.code, x + cellSize / 2, y + cellSize / 2)
          }
        }
      }

      this.drawPartialFooter(ctx, page, {
        x: 16,
        y: gridStartY + gridPixelsY + axisSize + 28,
        width: canvasWidth - 32
      })
      this.drawExportWatermark(ctx, canvasWidth, canvasHeight)

      ctx.draw(false, () => {
        wx.canvasToTempFilePath({
          canvasId: 'patternExportCanvas',
          width: canvasWidth,
          height: canvasHeight,
          destWidth: canvasWidth,
          destHeight: canvasHeight,
          fileType: 'png',
          success: (res) => resolve(res.tempFilePath),
          fail: (error) => reject(new Error(`局部分页 ${page.pageNumber} 保存失败：${error.errMsg || error.message || '未知原因'}`))
        }, this)
      })
    })
  },
  getExportCell(index) {
    const gridSize = this.data.gridSize
    const x = index % gridSize
    const y = Math.floor(index / gridSize)
    return this.getExportCellByCoordinate(x, y)
  },
  getExportCellByCoordinate(x, y) {
    const gridSize = this.data.gridSize
    const sourceX = this.data.exportMirrorX ? gridSize - 1 - x : x
    const sourceY = this.data.exportMirrorY ? gridSize - 1 - y : y
    return this.getGrid()[sourceY * gridSize + sourceX]
  },
  drawPartialAxis(ctx, page, x, y, gridPixels, axisSize, position) {
    const count = position === 'top' || position === 'bottom'
      ? page.colEnd - page.colStart + 1
      : page.rowEnd - page.rowStart + 1
    const start = position === 'top' || position === 'bottom' ? page.colStart : page.rowStart
    const cellSize = gridPixels / count
    ctx.setFillStyle('#FFD41F')
    if (position === 'top' || position === 'bottom') {
      ctx.fillRect(x, y, gridPixels, axisSize)
      for (let i = 0; i < count; i += 1) {
        const left = x + i * cellSize
        ctx.setStrokeStyle('#C99A00')
        ctx.strokeRect(left, y, cellSize, axisSize)
        if (i === 0 || (start + i + 1) % 5 === 0 || i === count - 1) {
          ctx.setFillStyle('#2E3138')
          ctx.setTextAlign('center')
          ctx.setTextBaseline('middle')
          ctx.setFontSize(11)
          ctx.fillText(String(start + i + 1), left + cellSize / 2, y + axisSize / 2)
        }
      }
      return
    }

    ctx.fillRect(x, y, axisSize, gridPixels)
    for (let i = 0; i < count; i += 1) {
      const top = y + i * cellSize
      ctx.setStrokeStyle('#C99A00')
      ctx.strokeRect(x, top, axisSize, cellSize)
      if (i === 0 || (start + i + 1) % 5 === 0 || i === count - 1) {
        ctx.setFillStyle('#2E3138')
        ctx.setTextAlign('center')
        ctx.setTextBaseline('middle')
        ctx.setFontSize(11)
        ctx.fillText(String(start + i + 1), x + axisSize / 2, top + cellSize / 2)
      }
    }
  },
  drawPartialFooter(ctx, page, layout) {
    const stats = {}
    for (let row = page.rowStart; row <= page.rowEnd; row += 1) {
      for (let col = page.colStart; col <= page.colEnd; col += 1) {
        const cell = this.getExportCellByCoordinate(col, row)
        if (!cell || !cell.code) continue
        stats[cell.code] = (stats[cell.code] || 0) + 1
      }
    }
    const materials = Object.keys(stats).map((code) => {
      const color = this.findColorByCode(code) || { code, name: code, hex: '#000000' }
      return { code, name: color.name, hex: color.hex, count: stats[code] }
    }).sort((a, b) => b.count - a.count).slice(0, 12)

    ctx.setFillStyle('#2E3138')
    ctx.setFontSize(14)
    ctx.setTextAlign('left')
    ctx.setTextBaseline('middle')
    ctx.fillText(`本页材料 ${materials.length} 色 · 第 ${page.pageNumber} 页`, layout.x, layout.y)
    materials.forEach((item, index) => {
      const x = layout.x + (index % 4) * Math.floor(layout.width / 4)
      const y = layout.y + 28 + Math.floor(index / 4) * 26
      ctx.setFillStyle(item.hex)
      ctx.fillRect(x, y - 9, 18, 18)
      ctx.setFillStyle('#2E3138')
      ctx.setFontSize(12)
      ctx.fillText(`${item.code} ${item.count}`, x + 24, y)
    })
  },
  drawPreviewRuler(ctx, gridSize, x, y, gridPixels, rulerSize, position) {
    const cellSize = gridPixels / gridSize
    ctx.setFillStyle('#F8D84A')
    if (position === 'top') {
      ctx.fillRect(x, y, gridPixels, rulerSize)
      for (let i = 0; i < gridSize; i += 1) {
        const left = x + i * cellSize
        ctx.setStrokeStyle('#C99A00')
        ctx.strokeRect(left, y, cellSize, rulerSize)
        if (i === 0 || (i + 1) % 5 === 0 || i === gridSize - 1) {
          ctx.setFillStyle('#2E3138')
          ctx.setTextAlign('center')
          ctx.setTextBaseline('middle')
          ctx.setFontSize(9)
          ctx.fillText(String(i + 1), left + cellSize / 2, y + rulerSize / 2)
        }
      }
      return
    }

    ctx.fillRect(x, y, rulerSize, gridPixels)
    for (let i = 0; i < gridSize; i += 1) {
      const top = y + i * cellSize
      ctx.setStrokeStyle('#C99A00')
      ctx.strokeRect(x, top, rulerSize, cellSize)
      if (i === 0 || (i + 1) % 5 === 0 || i === gridSize - 1) {
        ctx.setFillStyle('#2E3138')
        ctx.setTextAlign('center')
        ctx.setTextBaseline('middle')
        ctx.setFontSize(9)
        ctx.fillText(String(i + 1), x + rulerSize / 2, top + cellSize / 2)
      }
    }
  },
  drawAxis(ctx, gridSize, x, y, gridPixels, axisSize, position) {
    const cellSize = gridPixels / gridSize
    const fontSize = Math.max(8, Math.min(13, Math.floor(cellSize * 0.34)))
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
        ctx.setFontSize(fontSize)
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
      ctx.setFontSize(fontSize)
      ctx.fillText(String(i + 1), x + axisSize / 2, top + cellSize / 2)
    }
  },
  getExportCodeFontSize(cellSize) {
    const size = Number(cellSize) || 0
    return Math.max(11, Math.min(18, Math.floor(size * 0.38)))
  },
  drawMaterialFooter(ctx, layout) {
    const materials = layout.materials || this.data.materials || []
    const beadCount = this.getGrid().filter((cell) => cell && cell.code).length
    ctx.setFillStyle('#2E3138')
    ctx.setFontSize(14)
    ctx.setTextAlign('left')
    ctx.setTextBaseline('middle')
    ctx.fillText(`颜色对照表 ${this.data.patternSize}｜实际 ${materials.length} 色 / 上限 ${this.data.colorLimit || materials.length} 色｜${beadCount} 颗`, layout.x, layout.y)

    materials.forEach((item, index) => {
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
  drawExportWatermark(ctx, canvasWidth, canvasHeight) {
    const text = String(this.data.exportWatermarkText || '').trim()
    if (!this.data.exportWatermarkEnabled || !text) return

    const content = text.slice(0, 16)
    const padding = 18
    ctx.setTextAlign('right')
    ctx.setTextBaseline('bottom')
    ctx.setFontSize(15)
    ctx.setFillStyle('rgba(46, 49, 56, .56)')
    ctx.fillText(content, canvasWidth - padding, canvasHeight - padding)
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

    this.refreshEditSummary()
    this.persistCurrentTask({ syncCloud: true })
    const draft = getApp().globalData.currentDraft || {}
    const currentTask = this.buildCurrentTask()
    const pattern = {
      id: Date.now(),
      icon: '🧩',
      title: currentTask.title || '神奇拼豆图纸',
      taskId: this.data.taskId,
      imagePath: this.data.originImage || draft.imagePath || '',
      pngTempPath: this.data.pngTempPath,
      size: this.data.patternSize,
      colors: currentTask.colorCount,
      colorLimit: currentTask.colorLimit || currentTask.colorCount,
      paletteId: currentTask.paletteId,
      brandId: currentTask.brandId,
      brandName: currentTask.brandName,
      photoMode: this.data.photoMode,
      photoModeLabel: this.data.photoModeLabel,
      contentPreset: currentTask.contentPreset,
      contentPresetLabel: currentTask.contentPresetLabel,
      dithering: currentTask.dithering === true,
      noiseFilter: currentTask.noiseFilter === true,
      noiseFilterLabel: currentTask.noiseFilterLabel,
      backgroundCleanupMode: currentTask.backgroundCleanupMode || 'off',
      backgroundCleanupLabel: currentTask.backgroundCleanupLabel || (currentTask.backgroundCleanupMode === 'light' ? '浅色背景' : '关闭'),
      useInventoryOnly: currentTask.useInventoryOnly === true,
      excludedColorCodes: currentTask.excludedColorCodes || [],
      beadCount: currentTask.beadCount,
      palette: currentTask.palette || draft.palette || 'Mard 244 色',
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
