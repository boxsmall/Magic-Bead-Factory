const {
  findNearestMarkColor,
  getReadableTextColor,
  rgbToHex
} = require('../../services/colorMatch')

const CANVAS_ID = 'colorSampleCanvas'
const MAX_SAMPLE_SIZE = 420

Page({
  data: {
    imageSelected: false,
    imagePath: '',
    imageWidth: 0,
    imageHeight: 0,
    imageDisplayHeight: 300,
    viewportWidth: 300,
    viewportHeight: 300,
    baseImageWidth: 300,
    baseImageHeight: 300,
    baseImageLeft: 0,
    baseImageTop: 0,
    imageX: 0,
    imageY: 0,
    zoom: 1,
    zoomLabel: '1.0',
    sampleWidth: 0,
    sampleHeight: 0,
    touchMode: '',
    touchStartX: 0,
    touchStartY: 0,
    touchStartImageX: 0,
    touchStartImageY: 0,
    touchStartDistance: 0,
    touchStartZoom: 1,
    picked: false,
    sourceHex: '',
    matchedCode: '',
    matchedName: '',
    matchedHex: '',
    matchedTextColor: '#1F2328',
    matchNote: ''
  },
  chooseImage() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const file = res.tempFiles && res.tempFiles[0]
        if (!file || !file.tempFilePath) {
          wx.showToast({ title: '图片读取失败', icon: 'none' })
          return
        }

        wx.getImageInfo({
          src: file.tempFilePath,
          success: (info) => this.prepareImage(file.tempFilePath, info.width, info.height),
          fail: () => wx.showToast({ title: '图片读取失败', icon: 'none' })
        })
      }
    })
  },
  prepareImage(imagePath, imageWidth, imageHeight) {
    wx.createSelectorQuery()
      .in(this)
      .select('.container')
      .boundingClientRect((rect) => {
        const viewportWidth = Math.max(260, Math.min(420, (rect && rect.width ? rect.width : 375) - 64))
        const viewportHeight = viewportWidth
        const imageRatio = imageWidth / imageHeight
        const viewportRatio = viewportWidth / viewportHeight
        const baseImageWidth = imageRatio >= viewportRatio ? viewportWidth : viewportHeight * imageRatio
        const baseImageHeight = imageRatio >= viewportRatio ? viewportWidth / imageRatio : viewportHeight
        const sampleScale = Math.min(1, MAX_SAMPLE_SIZE / imageWidth, MAX_SAMPLE_SIZE / imageHeight)
        const sampleWidth = Math.max(1, Math.round(imageWidth * sampleScale))
        const sampleHeight = Math.max(1, Math.round(imageHeight * sampleScale))

        this.setData({
          imageSelected: true,
          imagePath,
          imageWidth,
          imageHeight,
          imageDisplayHeight: viewportHeight,
          viewportWidth,
          viewportHeight,
          baseImageWidth,
          baseImageHeight,
          baseImageLeft: (viewportWidth - baseImageWidth) / 2,
          baseImageTop: (viewportHeight - baseImageHeight) / 2,
          imageX: 0,
          imageY: 0,
          zoom: 1,
          zoomLabel: '1.0',
          sampleWidth,
          sampleHeight,
          touchMode: '',
          picked: false
        }, () => {
          this.drawSampleCanvas()
        })
      })
      .exec()
  },
  drawSampleCanvas() {
    const ctx = wx.createCanvasContext(CANVAS_ID, this)
    ctx.setFillStyle('#FFFFFF')
    ctx.fillRect(0, 0, this.data.sampleWidth, this.data.sampleHeight)
    ctx.drawImage(this.data.imagePath, 0, 0, this.data.sampleWidth, this.data.sampleHeight)
    ctx.draw(false, () => {
      setTimeout(() => this.sampleCrosshairColor(), 120)
    })
  },
  onViewerTouchStart(e) {
    const touches = e.touches || []
    if (touches.length >= 2) {
      this.setData({
        touchMode: 'scale',
        touchStartDistance: this.getTouchDistance(touches[0], touches[1]),
        touchStartZoom: this.data.zoom,
        touchStartImageX: this.data.imageX,
        touchStartImageY: this.data.imageY
      })
      return
    }

    if (touches.length === 1) {
      this.setData({
        touchMode: 'move',
        touchStartX: touches[0].clientX,
        touchStartY: touches[0].clientY,
        touchStartImageX: this.data.imageX,
        touchStartImageY: this.data.imageY
      })
    }
  },
  onViewerTouchMove(e) {
    const touches = e.touches || []
    if (this.data.touchMode === 'scale' && touches.length >= 2) {
      const distance = this.getTouchDistance(touches[0], touches[1])
      const ratio = this.data.touchStartDistance ? distance / this.data.touchStartDistance : 1
      const zoom = this.clamp(this.data.touchStartZoom * ratio, 1, 8)
      const next = this.constrainImage(this.data.touchStartImageX, this.data.touchStartImageY, zoom)
      this.setData(next, () => this.scheduleSampleCrosshair())
      return
    }

    if (this.data.touchMode === 'move' && touches.length === 1) {
      const imageX = this.data.touchStartImageX + touches[0].clientX - this.data.touchStartX
      const imageY = this.data.touchStartImageY + touches[0].clientY - this.data.touchStartY
      const next = this.constrainImage(imageX, imageY, this.data.zoom)
      this.setData(next, () => this.scheduleSampleCrosshair())
    }
  },
  onViewerTouchEnd() {
    this.setData({ touchMode: '' }, () => this.sampleCrosshairColor())
  },
  scheduleSampleCrosshair() {
    clearTimeout(this.sampleTimer)
    this.sampleTimer = setTimeout(() => this.sampleCrosshairColor(), 80)
  },
  sampleCrosshairColor() {
    if (!this.data.imageSelected || !this.data.sampleWidth || !this.data.sampleHeight) return

    const point = this.getCrosshairSamplePoint()
    this.readSamplePixel(point.sampleX, point.sampleY)
  },
  getCrosshairSamplePoint() {
    const centerX = this.data.viewportWidth / 2
    const centerY = this.data.viewportHeight / 2
    const imageCenterX = this.data.baseImageLeft + this.data.baseImageWidth / 2 + this.data.imageX
    const imageCenterY = this.data.baseImageTop + this.data.baseImageHeight / 2 + this.data.imageY
    const localX = (centerX - imageCenterX) / this.data.zoom + this.data.baseImageWidth / 2
    const localY = (centerY - imageCenterY) / this.data.zoom + this.data.baseImageHeight / 2
    const sampleX = Math.floor(localX / this.data.baseImageWidth * this.data.sampleWidth)
    const sampleY = Math.floor(localY / this.data.baseImageHeight * this.data.sampleHeight)

    return {
      sampleX: this.clamp(sampleX, 0, this.data.sampleWidth - 1),
      sampleY: this.clamp(sampleY, 0, this.data.sampleHeight - 1)
    }
  },
  readSamplePixel(sampleX, sampleY) {
    wx.canvasGetImageData({
      canvasId: CANVAS_ID,
      x: sampleX,
      y: sampleY,
      width: 1,
      height: 1,
      success: (res) => {
        const data = res.data || []
        const alpha = (data[3] || 255) / 255
        const rgb = [
          Math.round((data[0] || 0) * alpha + 255 * (1 - alpha)),
          Math.round((data[1] || 0) * alpha + 255 * (1 - alpha)),
          Math.round((data[2] || 0) * alpha + 255 * (1 - alpha))
        ]
        this.applyMatch(rgb)
      },
      fail: () => wx.showToast({ title: '取色失败', icon: 'none' })
    }, this)
  },
  applyMatch(rgb) {
    const sourceHex = rgbToHex(rgb)
    const match = findNearestMarkColor(rgb)
    const color = match.color
    const distance = match.distance

    this.setData({
      picked: true,
      sourceHex,
      matchedCode: color.code,
      matchedName: color.name,
      matchedHex: color.hex,
      matchedTextColor: getReadableTextColor(color.hex),
      matchNote: this.getMatchNote(distance)
    })
  },
  constrainImage(imageX, imageY, zoom) {
    const centerX = this.data.viewportWidth / 2
    const centerY = this.data.viewportHeight / 2
    const imageCenterX = this.data.baseImageLeft + this.data.baseImageWidth / 2 + imageX
    const imageCenterY = this.data.baseImageTop + this.data.baseImageHeight / 2 + imageY
    const halfWidth = this.data.baseImageWidth * zoom / 2
    const halfHeight = this.data.baseImageHeight * zoom / 2
    let nextX = imageX
    let nextY = imageY

    if (imageCenterX - halfWidth > centerX) {
      nextX -= imageCenterX - halfWidth - centerX
    }
    if (imageCenterX + halfWidth < centerX) {
      nextX += centerX - (imageCenterX + halfWidth)
    }
    if (imageCenterY - halfHeight > centerY) {
      nextY -= imageCenterY - halfHeight - centerY
    }
    if (imageCenterY + halfHeight < centerY) {
      nextY += centerY - (imageCenterY + halfHeight)
    }

    return {
      imageX: nextX,
      imageY: nextY,
      zoom,
      zoomLabel: zoom.toFixed(1)
    }
  },
  getTouchDistance(touchA, touchB) {
    const dx = touchA.clientX - touchB.clientX
    const dy = touchA.clientY - touchB.clientY
    return Math.sqrt(dx * dx + dy * dy)
  },
  getMatchNote(distance) {
    if (distance <= 6) return '颜色非常接近，可以直接作为参考。'
    if (distance <= 14) return '颜色接近，实际拼豆时建议结合周围颜色判断。'
    return '色差较明显，建议在材料中找相邻色再对比一次。'
  },
  clamp(value, min, max) {
    return Math.max(min, Math.min(max, value))
  }
})
