const { defaultPalette, markColors } = require('../../data/palettes')
const { saveGenerationTask } = require('../../services/generationStore')
const { saveCloudGenerationTask } = require('../../services/cloudTaskStore')
const { getReadableTextColor } = require('../../services/colorMatch')
const { assertUserCanGenerate, recordGenerationUsage } = require('../../services/userAccount')

const BLANK_CODE = 'P1'
const COMMON_CODES = [
  'P1', 'H7', 'H6', 'H16', 'M5', 'M7',
  'G3', 'G16', 'G10', 'G21', 'F17', 'A5',
  'B11', 'B32', 'B17', 'B23', 'M2', 'M15',
  'P15', 'A3', 'A4', 'C3', 'D4', 'E5'
]

Page({
  data: {
    gridSize: 16,
    boardSize: 300,
    sizeOptions: [
      { label: '16×16', value: 16 },
      { label: '26×26', value: 26 },
      { label: '29×29', value: 29 }
    ],
    paletteColors: [],
    currentColor: {
      code: 'H7',
      name: 'H7',
      hex: '#010101'
    },
    currentTextColor: '#1F2328',
    toolMode: 'brush',
    grid: [],
    touching: false,
    lastPaintIndex: -1
  },
  onLoad() {
    const paletteColors = this.buildPaletteColors()
    const currentColor = paletteColors.find((item) => item.code === 'H7') || paletteColors[0]
    this.setData({
      paletteColors,
      currentColor,
      currentTextColor: getReadableTextColor(currentColor.hex)
    }, () => {
      this.resetBoard(16)
    })
  },
  onReady() {
    this.updateBoardSize()
  },
  buildPaletteColors() {
    const colors = COMMON_CODES
      .map((code) => markColors.find((item) => item.code === code))
      .filter(Boolean)

    return colors.length ? colors : markColors.filter((item) => item.recommended).slice(0, 24)
  },
  updateBoardSize() {
    wx.createSelectorQuery()
      .in(this)
      .select('.container')
      .boundingClientRect((rect) => {
        const width = rect && rect.width ? rect.width : 375
        const boardSize = Math.max(260, Math.min(420, width - 64))
        this.setData({ boardSize })
      })
      .exec()
  },
  selectSize(e) {
    const size = Number(e.currentTarget.dataset.size)
    if (!size || size === this.data.gridSize) return

    wx.showModal({
      title: '切换尺寸',
      content: '切换尺寸会清空当前画布。',
      confirmText: '切换',
      success: (res) => {
        if (res.confirm) {
          this.resetBoard(size)
        }
      }
    })
  },
  resetBoard(size) {
    const blank = this.getColorByCode(BLANK_CODE)
    const grid = Array.from({ length: size * size }, () => ({
      code: blank.code,
      color: blank.hex
    }))

    this.setData({
      gridSize: size,
      grid,
      lastPaintIndex: -1
    })
  },
  selectColor(e) {
    const color = this.getColorByCode(e.currentTarget.dataset.code)
    this.setData({
      currentColor: color,
      currentTextColor: getReadableTextColor(color.hex)
    })
  },
  selectTool(e) {
    this.setData({
      toolMode: e.currentTarget.dataset.tool,
      touching: false,
      lastPaintIndex: -1
    })
  },
  onBoardTap(e) {
    this.paintByTouch(e)
  },
  onBoardTouchStart(e) {
    if (this.data.toolMode === 'fill') {
      this.setData({
        touching: false,
        lastPaintIndex: -1
      })
      this.paintByTouch(e)
      return
    }

    this.setData({
      touching: true,
      lastPaintIndex: -1
    })
    this.paintByTouch(e)
  },
  onBoardTouchMove(e) {
    if (this.data.toolMode !== 'brush' || !this.data.touching) return
    this.paintByTouch(e)
  },
  onBoardTouchEnd() {
    this.setData({
      touching: false,
      lastPaintIndex: -1
    })
  },
  paintByTouch(e) {
    const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e.detail
    if (!touch) return

    wx.createSelectorQuery()
      .in(this)
      .select('.draw-board')
      .boundingClientRect((rect) => {
        if (!rect || !rect.width || !rect.height) return
        const clientX = Number.isFinite(touch.clientX) ? touch.clientX : touch.x
        const clientY = Number.isFinite(touch.clientY) ? touch.clientY : touch.y
        const x = this.clamp(clientX - rect.left, 0, rect.width - 1)
        const y = this.clamp(clientY - rect.top, 0, rect.height - 1)
        const col = Math.floor(x / rect.width * this.data.gridSize)
        const row = Math.floor(y / rect.height * this.data.gridSize)
        this.applyTool(row * this.data.gridSize + col)
      })
      .exec()
  },
  applyTool(index) {
    if (this.data.toolMode === 'fill') {
      this.fillRegion(index)
      return
    }

    this.paintCell(index)
  },
  paintCell(index) {
    if (index < 0 || index >= this.data.grid.length || index === this.data.lastPaintIndex) return

    const color = this.data.currentColor
    const keyCode = `grid[${index}].code`
    const keyColor = `grid[${index}].color`
    this.setData({
      [keyCode]: color.code,
      [keyColor]: color.hex,
      lastPaintIndex: index
    })
  },
  fillRegion(startIndex) {
    const grid = this.data.grid
    const size = this.data.gridSize
    if (startIndex < 0 || startIndex >= grid.length) return

    const targetCode = grid[startIndex].code
    const color = this.data.currentColor
    if (targetCode === color.code) return

    const visited = {}
    const stack = [startIndex]
    const patch = {
      lastPaintIndex: startIndex
    }

    while (stack.length) {
      const index = stack.pop()
      if (visited[index] || !grid[index] || grid[index].code !== targetCode) continue
      visited[index] = true

      patch[`grid[${index}].code`] = color.code
      patch[`grid[${index}].color`] = color.hex

      const row = Math.floor(index / size)
      const col = index % size
      if (row > 0) stack.push(index - size)
      if (row < size - 1) stack.push(index + size)
      if (col > 0) stack.push(index - 1)
      if (col < size - 1) stack.push(index + 1)
    }

    this.setData(patch)
  },
  clearBoard() {
    wx.showModal({
      title: '清空画布',
      content: '确认清空当前画布？',
      confirmText: '清空',
      success: (res) => {
        if (res.confirm) {
          this.resetBoard(this.data.gridSize)
        }
      }
    })
  },
  async generatePattern() {
    const userCheck = await assertUserCanGenerate()
    if (!userCheck.ok) {
      wx.showModal({
        title: '暂不可生成',
        content: userCheck.message,
        showCancel: false
      })
      return
    }

    const task = this.buildTask()
    saveGenerationTask(task)
    recordGenerationUsage(task)
    saveCloudGenerationTask(task)
    getApp().globalData.currentDraft = {
      imagePath: '',
      palette: defaultPalette.displayName,
      size: task.patternSize,
      colorLimit: task.colorCount
    }
    wx.navigateTo({ url: `/pages/result/result?taskId=${task.taskId}` })
  },
  buildTask() {
    const grid = this.data.grid.map((cell) => ({
      code: cell.code,
      color: cell.color
    }))
    const materials = this.buildMaterialStats(grid)
    const gridSize = this.data.gridSize

    return {
      taskId: `manual_real_${Date.now()}`,
      status: 'success',
      originImage: '',
      imageId: '',
      imageUrl: '',
      cutoutImageUrl: '',
      backgroundRemovalStatus: 'manual',
      backgroundRemovalReason: '',
      uploadMode: 'manual',
      palette: defaultPalette.displayName,
      paletteId: defaultPalette.id,
      patternSize: `${gridSize}×${gridSize}`,
      beadCount: gridSize * gridSize,
      colorCount: materials.length,
      useBackgroundRemoval: false,
      outline: 'none',
      gridSize,
      grid,
      materials,
      createdAt: Date.now()
    }
  },
  buildMaterialStats(grid) {
    const countMap = {}
    grid.forEach((cell) => {
      countMap[cell.code] = (countMap[cell.code] || 0) + 1
    })

    return Object.keys(countMap)
      .map((code) => {
        const color = this.getColorByCode(code)
        return {
          code,
          name: color.name,
          hex: color.hex,
          count: countMap[code]
        }
      })
      .sort((a, b) => b.count - a.count)
  },
  getColorByCode(code) {
    return markColors.find((item) => item.code === code) || markColors[0]
  },
  clamp(value, min, max) {
    return Math.max(min, Math.min(max, value))
  }
})
