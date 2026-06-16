const { markColors } = require('../../data/palettes')
const { getGenerationTask, saveGenerationTask } = require('../../services/generationStore')
const { saveCloudGenerationTask } = require('../../services/cloudTaskStore')

Page({
  data: {
    taskReady: false,
    taskId: '',
    patternSize: '',
    beadCount: 0,
    colorCount: 0,
    colorLimit: 0,
    gridSize: 0,
    editDirty: false,
    editTool: 'brush',
    currentColorCode: '',
    currentColorHex: '#FFFFFF',
    currentTextColor: '#1F2328',
    modeHint: '',
    paletteColors: [],
    undoStack: [],
    redoStack: [],
    previewShowGrid: true,
    previewShowCodes: true,
    previewShowRuler: true,
    editCanvasSize: 620,
    canvasViewportWidth: 320,
    canvasViewportHeight: 420,
    editRulerSize: 34,
    viewScale: 1,
    viewX: 0,
    viewY: 0,
    debugTouchHit: false,
    canvasTransformStyle: 'transform: translate(0px, 0px) scale(1);'
  },

  onLoad(options) {
    const task = getGenerationTask(options && options.taskId)
    if (!task) {
      wx.showToast({ title: '图纸不存在', icon: 'none' })
      return
    }

    const materials = task.materials || []
    const paletteColors = this.buildPaletteColors(materials)
    const currentColor = paletteColors[0] || { code: '', hex: '#FFFFFF' }

    this.currentTask = task
    this.currentGrid = task.grid || []
    this.data.grid = this.currentGrid

    this.setData({
      taskReady: true,
      taskId: task.taskId,
      patternSize: task.patternSize,
      beadCount: task.beadCount,
      colorCount: task.colorCount,
      colorLimit: task.colorLimit || task.colorCount,
      gridSize: task.gridSize,
      editDirty: task.edited === true,
      paletteColors,
      currentColorCode: currentColor.code,
      currentColorHex: currentColor.hex,
      currentTextColor: this.getReadableTextColor(currentColor.hex),
      editCanvasSize: this.calculateEditCanvasSize(task.gridSize),
      modeHint: this.getModeHint('brush', currentColor.code)
    }, () => {
      this.initCanvasViewport()
      this.renderEditCanvas()
    })
  },

  onUnload() {
    clearTimeout(this.persistTimer)
    clearTimeout(this.viewportUpdateTimer)
    clearTimeout(this.viewportRenderTimer)
    if (this.data.editDirty) {
      this.persistCurrentTask()
    }
  },

  cancelEdit() {
    if (!this.data.editDirty) {
      wx.navigateBack()
      return
    }

    wx.showModal({
      title: '保存并返回？',
      content: '当前图纸已经修改，保存后返回结果页。',
      confirmText: '保存返回',
      cancelText: '继续编辑',
      success: (res) => {
        if (res.confirm) {
          this.finishEdit()
        }
      }
    })
  },

  finishEdit() {
    if (this.data.editDirty) {
      this.refreshEditSummary()
      this.persistCurrentTask({ syncCloud: true })
      this.data.editDirty = false
    }
    wx.navigateBack()
  },

  selectEditTool(e) {
    const tool = e.currentTarget.dataset.tool
    if (!tool) return
    if (tool === this.data.editTool) {
      if (tool === 'brush') {
        this.setData({
          editTool: 'none',
          modeHint: this.getModeHint('none', this.data.currentColorCode)
        })
      }
      return
    }
    this.setData({
      editTool: tool,
      modeHint: this.getModeHint(tool, this.data.currentColorCode)
    })
  },

  selectColor(e) {
    const color = this.findColorByCode(e.currentTarget.dataset.code)
    if (!color) return

    const nextTool = this.data.editTool === 'eraser' || this.data.editTool === 'picker' || this.data.editTool === 'none'
      ? 'brush'
      : this.data.editTool
    this.setData({
      editTool: nextTool,
      currentColorCode: color.code,
      currentColorHex: color.hex,
      currentTextColor: this.getReadableTextColor(color.hex),
      modeHint: this.getModeHint(nextTool, color.code)
    })
  },

  togglePreviewOption(e) {
    const key = e.currentTarget.dataset.key
    if (!key) return
    this.setData({
      [key]: !this.data[key]
    }, () => {
      this.renderEditCanvas()
    })
  },

  handleEditIndex(index) {
    const cell = this.getGrid()[index] || { code: '', color: 'transparent', empty: true }

    if (this.data.editTool === 'picker') {
      if (!cell.code) {
        wx.showToast({ title: '这里是空格', icon: 'none' })
        return
      }
      const color = this.findColorByCode(cell.code)
      if (color) {
        this.setData({
          editTool: 'brush',
          currentColorCode: color.code,
          currentColorHex: color.hex,
          currentTextColor: this.getReadableTextColor(color.hex),
          modeHint: this.getModeHint('brush', color.code)
        })
        wx.showToast({ title: `已取色 ${color.code}`, icon: 'none' })
      }
      return
    }

    if (this.data.editTool === 'replace') {
      if (!cell.code) {
        wx.showToast({ title: '请选择有色格子', icon: 'none' })
        return
      }
      if (!this.data.currentColorCode) return
      if (cell.code === this.data.currentColorCode) {
        wx.showToast({ title: '已经是目标色', icon: 'none' })
        return
      }
      this.replaceColor(cell.code, this.data.currentColorCode)
      return
    }

    this.paintCellByTool(index)
  },

  onCanvasTouchStart(e) {
    if (!this.canvasAreaRect) {
      this.refreshCanvasAreaRect()
      return
    }

    if (e.touches && e.touches.length > 1) {
      this.commitPaintStroke()
      this.startPinchGesture(e.touches)
      return
    }
    const touch = e.touches && e.touches[0]
    if (!touch) return

    if (this.shouldBlockEditTouch()) {
      this.flushViewportRender({ fast: false })
      return
    }

    if (this.data.editTool === 'picker' || this.data.editTool === 'replace') {
      const index = this.touchToGridIndex(touch)
      if (!Number.isFinite(index) || index < 0) return
      this.handleEditIndex(index)
      return
    }

    if (this.data.editTool === 'none') {
      this.startPanGesture(touch)
      return
    }

    if (this.data.editTool !== 'brush' && this.data.editTool !== 'eraser') return

    this.beginPaintStroke()
    const index = this.touchToGridIndex(touch)
    if (!Number.isFinite(index) || index < 0) return
    this.lastPaintIndex = index
    this.paintCellByTool(index, { deferUndo: true })
  },

  onCanvasTouchMove(e) {
    if (e.touches && e.touches.length > 1) {
      this.commitPaintStroke()
      this.updatePinchGesture(e.touches)
      return
    }

    if (this.activeGesture === 'pan') {
      const touch = e.touches && e.touches[0]
      if (!touch) return
      this.setViewport(
        this.panStartX + touch.clientX - this.panTouchStartX,
        this.panStartY + touch.clientY - this.panTouchStartY,
        this.viewScale
      )
      return
    }

    if (this.data.editTool !== 'brush' && this.data.editTool !== 'eraser') return
    if (this.shouldBlockEditTouch()) return
    const touch = e.touches && e.touches[0]
    if (!touch) return

    if (!this.paintStrokeActive) this.beginPaintStroke()
    const index = this.touchToGridIndex(touch)
    if (!Number.isFinite(index) || index < 0 || index === this.lastPaintIndex) return
    this.lastPaintIndex = index
    this.paintCellByTool(index, { deferUndo: true })
  },

  onCanvasTouchEnd(e) {
    if (e.touches && e.touches.length > 1) return
    const wasViewportGesture = this.activeGesture === 'pan' || this.activeGesture === 'pinch'
    const wasPainting = this.paintStrokeActive === true
    this.lastTouchPaintAt = Date.now()
    this.lastPaintIndex = -1
    this.activeGesture = ''
    this.commitPaintStroke()
    if (wasViewportGesture) {
      this.lockEditUntil = Date.now() + 120
    }
    if (wasViewportGesture || wasPainting) {
      this.flushViewportRender({ fast: false })
    }
  },

  paintCellByTool(index, options = {}) {
    const grid = this.getGrid()
    const before = grid[index] || { code: '', color: 'transparent', empty: true }
    const nextCell = this.data.editTool === 'eraser'
      ? { code: '', color: 'transparent', empty: true }
      : this.createCellByCode(this.data.currentColorCode)
    if (!nextCell || (before.code || '') === (nextCell.code || '')) return
    this.updateCell(index, nextCell, options)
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
    this.markEditChanged()
  },

  updateCell(index, nextCell, options = {}) {
    const grid = this.getGrid()
    const before = grid[index] || { code: '', color: 'transparent', empty: true }
    const change = { index, before: { ...before }, after: { ...nextCell } }

    if (options.deferUndo) {
      if (!this.paintStrokeChangeMap) this.beginPaintStroke()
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
    wx.showToast({ title: `已替换 ${changes.length} 格`, icon: 'none' })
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

    if (options.partial) {
      this.renderEditCells(changes)
    } else {
      this.scheduleViewportRender({ fast: options.deferCommit === true })
    }

    if (options.deferCommit) return
    this.markEditChanged()
  },

  markEditChanged() {
    const wasDirty = this.data.editDirty
    this.data.editDirty = true
    if (!wasDirty) {
      this.setData({ editDirty: true })
    }
    this.schedulePersist()
    this.scheduleSummaryRefresh()
  },

  scheduleSummaryRefresh() {
    clearTimeout(this.summaryTimer)
    this.summaryTimer = setTimeout(() => {
      this.refreshEditSummary()
    }, 260)
  },

  refreshEditSummary() {
    const grid = this.getGrid()
    const materials = this.buildMaterialStats(grid)
    const beadCount = grid.filter((cell) => cell && cell.code).length
    this.currentTask = {
      ...this.currentTask,
      materials,
      beadCount,
      colorCount: materials.length
    }
    this.setData({
      beadCount,
      colorCount: materials.length
    })
  },

  schedulePersist() {
    clearTimeout(this.persistTimer)
    this.persistTimer = setTimeout(() => {
      this.persistCurrentTask()
    }, 1600)
  },

  persistCurrentTask(options = {}) {
    const task = this.buildCurrentTask()
    saveGenerationTask(task)
    if (options.syncCloud) {
      saveCloudGenerationTask(task)
    }
  },

  buildCurrentTask() {
    const grid = this.getGrid()
    const materials = this.buildMaterialStats(grid)
    const beadCount = grid.filter((cell) => cell && cell.code).length
    this.currentTask = {
      ...this.currentTask,
      editable: true,
      edited: true,
      editVersion: (this.currentTask.editVersion || 0) + 1,
      previewOptions: {
        showGrid: this.data.previewShowGrid,
        showCodes: this.data.previewShowCodes,
        showRuler: this.data.previewShowRuler
      },
      grid,
      materials,
      beadCount,
      colorCount: materials.length,
      updatedAt: Date.now()
    }
    return { ...this.currentTask }
  },

  getGrid() {
    if (!this.currentGrid) this.currentGrid = this.data.grid || []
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

  getModeHint(tool, code) {
    if (tool === 'picker') return '取色：点图纸上的有色格子，自动切回画笔。'
    if (tool === 'replace') return `替换：先选目标色 ${code || '-'}，再点图纸上要被替换的旧色。`
    if (tool === 'eraser') return '橡皮：点按或拖动清空格子。'
    if (tool === 'none') return '浏览：画笔已取消，可双指缩放或拖动画布，避免误触上色。'
    return `画笔：当前颜色 ${code || '-'}，点按或拖动上色。`
  },

  calculateEditCanvasSize(gridSize) {
    const size = Number(gridSize) || 0
    if (!size) return 620
    const cellSize = size >= 100 ? 14 : size >= 80 ? 16 : size >= 64 ? 18 : 20
    return Math.max(620, Math.min(1680, size * cellSize + this.data.editRulerSize))
  },

  renderEditCanvas(options = {}) {
    const grid = this.getGrid()
    const gridSize = Number(this.data.gridSize) || 0
    const canvasSize = Number(this.data.editCanvasSize) || 620
    if (!gridSize || !grid.length) return

    const viewportWidth = Number(this.data.canvasViewportWidth) || 320
    const viewportHeight = Number(this.data.canvasViewportHeight) || 420
    const ctx = wx.createCanvasContext('editCanvas', this)
    const showRuler = this.data.previewShowRuler
    const rulerSize = showRuler ? Number(this.data.editRulerSize) || 34 : 0
    const gridPixels = canvasSize - rulerSize
    const cellSize = gridPixels / gridSize
    const viewScale = this.viewScale || 1
    const viewX = this.viewX || 0
    const viewY = this.viewY || 0
    const fast = options.fast === true
    const visibleLeft = (0 - viewX) / viewScale
    const visibleTop = (0 - viewY) / viewScale
    const visibleRight = (viewportWidth - viewX) / viewScale
    const visibleBottom = (viewportHeight - viewY) / viewScale
    const startCol = this.clamp(Math.floor((visibleLeft - rulerSize) / cellSize) - 1, 0, gridSize - 1)
    const endCol = this.clamp(Math.ceil((visibleRight - rulerSize) / cellSize) + 1, 0, gridSize - 1)
    const startRow = this.clamp(Math.floor((visibleTop - rulerSize) / cellSize) - 1, 0, gridSize - 1)
    const endRow = this.clamp(Math.ceil((visibleBottom - rulerSize) / cellSize) + 1, 0, gridSize - 1)

    ctx.setFillStyle('#111318')
    ctx.fillRect(0, 0, viewportWidth, viewportHeight)
    ctx.save()
    ctx.translate(viewX, viewY)
    ctx.scale(viewScale, viewScale)
    ctx.setFillStyle('#FFFFFF')
    ctx.fillRect(0, 0, canvasSize, canvasSize)

    if (showRuler) {
      this.drawEditRuler(ctx, gridSize, rulerSize, 0, gridPixels, rulerSize, 'top', { fast })
      this.drawEditRuler(ctx, gridSize, 0, rulerSize, gridPixels, rulerSize, 'left', { fast })
    }

    for (let row = startRow; row <= endRow; row += 1) {
      for (let col = startCol; col <= endCol; col += 1) {
        const index = row * gridSize + col
        this.drawEditCell(ctx, grid[index], index, { gridSize, rulerSize, cellSize, fast })
      }
    }
    if (this.data.debugTouchHit && this.lastTouchHitPoint) {
      this.drawTouchHitDebug(ctx, this.lastTouchHitPoint)
    }
    ctx.restore()
    const renderedViewport = {
      x: viewX,
      y: viewY,
      scale: viewScale,
      canvasWidth: viewportWidth,
      canvasHeight: viewportHeight,
      canvasSize,
      rulerSize,
      gridSize,
      cellSize
    }
    ctx.draw(false, () => {
      this.renderedViewport = renderedViewport
      this.lastRenderedViewport = renderedViewport
    })
  },

  renderEditCells(changes) {
    if (!changes || !changes.length) return
    if (!this.canPatchVisibleCells()) {
      this.scheduleViewportRender({ fast: true })
      return
    }

    const grid = this.getGrid()
    const gridSize = Number(this.data.gridSize) || 0
    const canvasSize = Number(this.data.editCanvasSize) || 620
    if (!gridSize || !grid.length) return

    const rulerSize = this.data.previewShowRuler ? Number(this.data.editRulerSize) || 34 : 0
    const cellSize = (canvasSize - rulerSize) / gridSize
    const ctx = wx.createCanvasContext('editCanvas', this)
    ctx.save()
    ctx.translate(this.viewX || 0, this.viewY || 0)
    ctx.scale(this.viewScale || 1, this.viewScale || 1)
    changes.forEach((change) => {
      this.drawEditCell(ctx, grid[change.index], change.index, { gridSize, rulerSize, cellSize, fast: true })
    })
    ctx.restore()
    ctx.draw(true)
  },

  canPatchVisibleCells() {
    if (this.viewportRenderTimer) return false
    const viewport = this.lastRenderedViewport
    if (!viewport) return false
    return Math.abs((this.viewX || 0) - viewport.x) < 0.5 &&
      Math.abs((this.viewY || 0) - viewport.y) < 0.5 &&
      Math.abs((this.viewScale || 1) - viewport.scale) < 0.001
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

    if (!metrics.fast && this.data.previewShowCodes && cell && cell.code && metrics.cellSize >= 12) {
      ctx.setFillStyle(this.getReadableTextColor(cell.color))
      ctx.setTextAlign('center')
      ctx.setTextBaseline('middle')
      ctx.setFontSize(Math.max(7, Math.floor(metrics.cellSize * 0.34)))
      ctx.fillText(cell.code, x + metrics.cellSize / 2, y + metrics.cellSize / 2)
    }
  },

  drawTouchHitDebug(ctx, point) {
    if (!point) return
    ctx.setFillStyle('#FF3B30')
    ctx.beginPath()
    ctx.arc(point.x, point.y, 5, 0, Math.PI * 2)
    ctx.fill()
    ctx.setFillStyle('#FF3B30')
    ctx.setFontSize(12)
    ctx.fillText(`${point.row + 1},${point.col + 1}`, point.x + 8, point.y - 8)
  },

  drawEditRuler(ctx, gridSize, x, y, gridPixels, rulerSize, position, options = {}) {
    const cellSize = gridPixels / gridSize
    ctx.setFillStyle('#F8D84A')
    if (position === 'top') {
      ctx.fillRect(x, y, gridPixels, rulerSize)
      for (let i = 0; i < gridSize; i += 1) {
        const left = x + i * cellSize
        ctx.setStrokeStyle('#C99A00')
        ctx.strokeRect(left, y, cellSize, rulerSize)
        if (!options.fast && (i === 0 || (i + 1) % 5 === 0 || i === gridSize - 1)) {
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
      if (!options.fast && (i === 0 || (i + 1) % 5 === 0 || i === gridSize - 1)) {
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
    callback(this.touchToGridIndex(touch))
  },

  touchToGridIndex(touch) {
    if (!touch || this.shouldBlockEditTouch()) return -1
    const rect = this.canvasAreaRect
    const viewport = this.renderedViewport || this.lastRenderedViewport
    if (!rect || !viewport || !viewport.scale) return -1

    const screenX = touch.clientX - rect.left
    const screenY = touch.clientY - rect.top
    if (screenX < 0 || screenY < 0 || screenX > viewport.canvasWidth || screenY > viewport.canvasHeight) return -1

    const worldX = (screenX - viewport.x) / viewport.scale
    const worldY = (screenY - viewport.y) / viewport.scale
    const rulerSize = this.data.previewShowRuler ? Number(this.data.editRulerSize) || 34 : 0
    const gridSize = Number(this.data.gridSize) || 0
    const canvasSize = Number(this.data.editCanvasSize) || 620
    const gridPixels = canvasSize - rulerSize
    if (!gridSize || worldX < rulerSize || worldY < rulerSize || worldX >= canvasSize || worldY >= canvasSize) return -1

    const cellSize = gridPixels / gridSize
    const col = Math.floor((worldX - rulerSize) / cellSize)
    const row = Math.floor((worldY - rulerSize) / cellSize)
    if (col < 0 || row < 0 || col >= gridSize || row >= gridSize) return -1

    if (this.data.debugTouchHit) {
      this.lastTouchHitPoint = {
        x: rulerSize + col * cellSize + cellSize / 2,
        y: rulerSize + row * cellSize + cellSize / 2,
        row,
        col
      }
      this.scheduleViewportRender({ fast: false })
    }
    return row * gridSize + col
  },

  shouldBlockEditTouch() {
    if (Date.now() < (this.lockEditUntil || 0)) return true
    if (this.activeGesture === 'pan' || this.activeGesture === 'pinch') return true
    if (this.viewportRenderTimer) return true
    const viewport = this.renderedViewport || this.lastRenderedViewport
    if (!viewport) return true
    return Math.abs((this.viewX || 0) - viewport.x) > 0.5 ||
      Math.abs((this.viewY || 0) - viewport.y) > 0.5 ||
      Math.abs((this.viewScale || 1) - viewport.scale) > 0.001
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

  initCanvasViewport() {
    this.refreshCanvasAreaRect((rect) => {
      const canvasSize = Number(this.data.editCanvasSize) || 620
      const fitScale = Math.min(rect.width / canvasSize, rect.height / canvasSize, 1)
      const scale = this.clamp(fitScale * 0.96, 0.25, 1)
      const x = (rect.width - canvasSize * scale) / 2
      const y = (rect.height - canvasSize * scale) / 2
      this.setViewport(x, y, scale, true)
    })
  },

  refreshCanvasAreaRect(callback) {
    wx.createSelectorQuery()
      .in(this)
      .select('.canvas-area')
      .boundingClientRect((rect) => {
        if (!rect) return
        const normalizedRect = {
          ...rect,
          width: Math.max(1, Math.floor(rect.width || 0)),
          height: Math.max(1, Math.floor(rect.height || 0))
        }
        this.canvasAreaRect = normalizedRect
        const needsResize = normalizedRect.width !== this.data.canvasViewportWidth ||
          normalizedRect.height !== this.data.canvasViewportHeight
        if (needsResize) {
          this.setData({
            canvasViewportWidth: normalizedRect.width,
            canvasViewportHeight: normalizedRect.height
          }, () => {
            if (typeof callback === 'function') callback(normalizedRect)
          })
          return
        }
        if (typeof callback === 'function') callback(normalizedRect)
      })
      .exec()
  },

  startPanGesture(touch) {
    this.activeGesture = 'pan'
    this.panTouchStartX = touch.clientX
    this.panTouchStartY = touch.clientY
    this.panStartX = this.viewX
    this.panStartY = this.viewY
  },

  startPinchGesture(touches) {
    const rect = this.canvasAreaRect
    if (!rect) return
    const center = this.getTouchesCenter(touches)
    this.activeGesture = 'pinch'
    this.pinchStartDistance = this.getTouchesDistance(touches)
    this.pinchStartScale = this.viewScale
    this.pinchContentX = (center.x - rect.left - this.viewX) / this.viewScale
    this.pinchContentY = (center.y - rect.top - this.viewY) / this.viewScale
  },

  updatePinchGesture(touches) {
    const rect = this.canvasAreaRect
    if (!rect || !this.pinchStartDistance) return
    if (this.activeGesture !== 'pinch') {
      this.startPinchGesture(touches)
      return
    }

    const center = this.getTouchesCenter(touches)
    const ratio = this.getTouchesDistance(touches) / this.pinchStartDistance
    const scale = this.clamp(this.pinchStartScale * ratio, 0.25, 6)
    const x = center.x - rect.left - this.pinchContentX * scale
    const y = center.y - rect.top - this.pinchContentY * scale
    this.setViewport(x, y, scale)
  },

  getTouchesCenter(touches) {
    return {
      x: (touches[0].clientX + touches[1].clientX) / 2,
      y: (touches[0].clientY + touches[1].clientY) / 2
    }
  },

  getTouchesDistance(touches) {
    const dx = touches[0].clientX - touches[1].clientX
    const dy = touches[0].clientY - touches[1].clientY
    return Math.sqrt(dx * dx + dy * dy)
  },

  setViewport(x, y, scale, immediate = false) {
    const viewport = this.normalizeViewport(x, y, scale)
    this.viewX = viewport.x
    this.viewY = viewport.y
    this.viewScale = viewport.scale
    this.data.viewX = viewport.x
    this.data.viewY = viewport.y
    this.data.viewScale = viewport.scale
    const style = `transform: translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale});`
    this.data.canvasTransformStyle = style

    if (immediate) {
      this.setData({
        viewX: viewport.x,
        viewY: viewport.y,
        viewScale: viewport.scale,
        canvasTransformStyle: style
      }, () => {
        this.renderEditCanvas()
      })
      return
    }

    if (this.viewportUpdateTimer) {
      this.scheduleViewportRender({ fast: this.activeGesture === 'pan' || this.activeGesture === 'pinch' })
      return
    }
    this.viewportUpdateTimer = setTimeout(() => {
      this.viewportUpdateTimer = null
      this.setData({
        viewX: this.viewX,
        viewY: this.viewY,
        viewScale: this.viewScale,
        canvasTransformStyle: this.data.canvasTransformStyle
      })
    }, 16)
    this.scheduleViewportRender({ fast: this.activeGesture === 'pan' || this.activeGesture === 'pinch' })
  },

  normalizeViewport(x, y, scale) {
    const rect = this.canvasAreaRect || {
      width: Number(this.data.canvasViewportWidth) || 320,
      height: Number(this.data.canvasViewportHeight) || 420
    }
    const canvasSize = Number(this.data.editCanvasSize) || 620
    const minScale = Math.min(rect.width / canvasSize, rect.height / canvasSize, 1) * 0.72
    const nextScale = this.clamp(scale || 1, Math.max(0.18, minScale), 5)
    const scaledSize = canvasSize * nextScale
    let nextX = Number.isFinite(x) ? x : 0
    let nextY = Number.isFinite(y) ? y : 0

    if (scaledSize <= rect.width) {
      nextX = (rect.width - scaledSize) / 2
    } else {
      nextX = this.clamp(nextX, rect.width - scaledSize, 0)
    }

    if (scaledSize <= rect.height) {
      nextY = (rect.height - scaledSize) / 2
    } else {
      nextY = this.clamp(nextY, rect.height - scaledSize, 0)
    }

    return { x: nextX, y: nextY, scale: nextScale }
  },

  scheduleViewportRender(options = {}) {
    this.pendingViewportRenderFast = this.pendingViewportRenderFast || options.fast === true
    if (this.viewportRenderTimer) return
    this.viewportRenderTimer = setTimeout(() => {
      this.viewportRenderTimer = null
      const fast = this.pendingViewportRenderFast === true
      this.pendingViewportRenderFast = false
      this.renderEditCanvas({ fast })
    }, 32)
  },

  flushViewportRender(options = {}) {
    if (this.viewportRenderTimer) {
      clearTimeout(this.viewportRenderTimer)
      this.viewportRenderTimer = null
    }
    this.pendingViewportRenderFast = false
    this.renderEditCanvas({ fast: options.fast === true })
  },

  clamp(value, min, max) {
    return Math.max(min, Math.min(max, value))
  },

  resetView() {
    this.initCanvasViewport()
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
  }
})
