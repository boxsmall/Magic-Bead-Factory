const { markColors } = require('../../data/palettes')
const { getGenerationTask, saveGenerationTask } = require('../../services/generationStore')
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
      statusText: `${task.palette} · ${task.patternSize} · ${task.photoModeLabel || '普通图片'} · 实际 ${task.colorCount} 色 / 上限 ${task.colorLimit || task.colorCount} 色 · ${task.beadCount} 颗`,
      patternSize: task.patternSize,
      beadCount: task.beadCount,
      colorCount: task.colorCount,
      colorLimit: task.colorLimit || task.colorCount,
      photoMode: task.photoMode === true,
      photoModeLabel: task.photoModeLabel || '普通图片',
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
      statusText: `${task.palette} · ${task.patternSize} · ${task.photoModeLabel || '普通图片'} · 实际 ${task.colorCount} 色 / 上限 ${task.colorLimit || task.colorCount} 色 · ${task.beadCount} 颗`,
      beadCount: task.beadCount,
      colorCount: task.colorCount,
      colorLimit: task.colorLimit || task.colorCount,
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
  resolveTask(taskId) {
    if (taskId) return getGenerationTask(taskId)
    return null
  },
  switchTab(e) {
    this.setData({ activeTab: e.currentTarget.dataset.tab })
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
      patternSize: this.data.patternSize,
      colorLimit: this.data.colorLimit || this.data.colorCount,
      photoMode: this.data.photoMode,
      photoModeLabel: this.data.photoModeLabel,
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
    const seen = {}
    const fromMaterials = (materials || []).map((item) => ({
      code: item.code,
      hex: item.hex,
      name: item.name
    }))
    return fromMaterials
      .concat(markColors.slice(0, 24).map((item) => ({ code: item.code, hex: item.hex, name: item.name })))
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
    return (colors || this.data.paletteColors || markColors).find((item) => item.code === target) ||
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
      this.refreshEditSummary()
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

      const qualityCellSizeMap = {
        high: gridSize > 64 ? 20 : 24,
        medium: gridSize > 64 ? 16 : 20,
        low: gridSize > 64 ? 12 : 16
      }
      const materials = this.buildMaterialStats(cells)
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
        ctx.setFillStyle(cell && cell.code ? cell.color : '#FFFFFF')
        ctx.fillRect(x, y, cellSize, cellSize)
        ctx.setStrokeStyle(this.data.exportGridColor)
        ctx.setLineWidth(1)
        ctx.strokeRect(x, y, cellSize, cellSize)

        if (!cell || !cell.code) continue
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
        columns: footerColumns,
        materials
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
    return this.getGrid()[sourceY * gridSize + sourceX]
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
      photoMode: this.data.photoMode,
      photoModeLabel: this.data.photoModeLabel,
      beadCount: currentTask.beadCount,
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
