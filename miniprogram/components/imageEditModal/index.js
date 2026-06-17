Component({
  properties: {
    visible: {
      type: Boolean,
      value: false,
      observer(value) {
        if (value) this.initEditor()
      }
    },
    imagePath: {
      type: String,
      value: '',
      observer(value, oldValue) {
        if (value && value !== oldValue) {
          this.setData({
            sourceImageWidth: 0,
            sourceImageHeight: 0
          })
          if (this.properties.visible) this.initEditor()
        }
      }
    },
    imageWidth: {
      type: Number,
      value: 0
    },
    imageHeight: {
      type: Number,
      value: 0
    },
    preserveTransparent: {
      type: Boolean,
      value: false
    }
  },
  data: {
    outputSize: 1024,
    frameWidth: 300,
    frameHeight: 300,
    sourceImageWidth: 0,
    sourceImageHeight: 0,
    baseImageWidth: 300,
    baseImageHeight: 300,
    editorX: 0,
    editorY: 0,
    editorScale: 1,
    rotation: 0,
    touchMode: '',
    touchStartX: 0,
    touchStartY: 0,
    touchStartDistance: 0,
    touchStartEditorX: 0,
    touchStartEditorY: 0,
    touchStartScale: 1,
    exporting: false
  },
  methods: {
    noop() {},
    onImageLoad(e) {
      const detail = e.detail || {}
      const width = Number(detail.width)
      const height = Number(detail.height)
      if (!width || !height || width <= 0 || height <= 0) return
      if (width === this.data.sourceImageWidth && height === this.data.sourceImageHeight) return

      this.setData({
        sourceImageWidth: width,
        sourceImageHeight: height
      }, () => this.initEditor())
    },
    initEditor() {
      if (!this.properties.visible || !this.properties.imagePath) return

      wx.nextTick(() => {
        wx.createSelectorQuery()
          .in(this)
          .select('.edit-frame')
          .boundingClientRect((rect) => {
            const frameWidth = rect && rect.width ? rect.width : 300
            const frameHeight = rect && rect.height ? rect.height : frameWidth
            const imageWidth = this.data.sourceImageWidth || this.properties.imageWidth || frameWidth
            const imageHeight = this.data.sourceImageHeight || this.properties.imageHeight || frameHeight
            const baseImageWidth = frameWidth
            const baseImageHeight = imageHeight * frameWidth / imageWidth

            this.setData({
              frameWidth,
              frameHeight,
              baseImageWidth,
              baseImageHeight,
              editorX: 0,
              editorY: (frameHeight - baseImageHeight) / 2,
              editorScale: 1,
              rotation: 0,
              touchMode: ''
            })
          })
          .exec()
      })
    },
    onTouchStart(e) {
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
    onTouchMove(e) {
      const touches = e.touches || []
      if (this.data.touchMode === 'scale' && touches.length >= 2) {
        const distance = this.getTouchDistance(touches[0], touches[1])
        const ratio = this.data.touchStartDistance ? distance / this.data.touchStartDistance : 1
        this.setData({
          editorScale: this.clamp(this.data.touchStartScale * ratio, 0.35, 5)
        })
        return
      }

      if (this.data.touchMode === 'move' && touches.length === 1) {
        this.setData({
          editorX: this.data.touchStartEditorX + touches[0].clientX - this.data.touchStartX,
          editorY: this.data.touchStartEditorY + touches[0].clientY - this.data.touchStartY
        })
      }
    },
    onTouchEnd() {
      this.setData({ touchMode: '' })
    },
    zoomOut() {
      this.setData({
        editorScale: this.clamp(this.data.editorScale * 0.9, 0.35, 5)
      })
    },
    zoomIn() {
      this.setData({
        editorScale: this.clamp(this.data.editorScale * 1.1, 0.35, 5)
      })
    },
    rotate() {
      this.setData({
        rotation: (this.data.rotation + 90) % 360
      })
    },
    rechoose() {
      this.triggerEvent('rechoose')
    },
    cancel() {
      this.triggerEvent('cancel')
    },
    confirm() {
      if (this.data.exporting || !this.properties.imagePath) return
      this.setData({ exporting: true })
      this.renderEditedImage()
        .then((res) => {
          this.setData({ exporting: false })
          this.triggerEvent('confirm', {
            imagePath: res.tempFilePath,
            editState: this.buildEditState()
          })
        })
        .catch((error) => {
          this.setData({ exporting: false })
          wx.showToast({ title: '图片编辑失败', icon: 'none' })
          this.triggerEvent('error', { error })
        })
    },
    renderEditedImage() {
      return new Promise((resolve, reject) => {
        const outputSize = this.data.outputSize
        const scaleToOutput = outputSize / this.data.frameWidth
        const ctx = wx.createCanvasContext('imageEditOutputCanvas', this)

        if (!this.properties.preserveTransparent) {
          ctx.setFillStyle('#FFFFFF')
          ctx.fillRect(0, 0, outputSize, outputSize)
        } else {
          ctx.clearRect(0, 0, outputSize, outputSize)
        }
        ctx.save()
        ctx.translate(
          (this.data.editorX + this.data.baseImageWidth / 2) * scaleToOutput,
          (this.data.editorY + this.data.baseImageHeight / 2) * scaleToOutput
        )
        ctx.rotate((this.data.rotation * Math.PI) / 180)
        ctx.drawImage(
          this.properties.imagePath,
          -(this.data.baseImageWidth * this.data.editorScale * scaleToOutput) / 2,
          -(this.data.baseImageHeight * this.data.editorScale * scaleToOutput) / 2,
          this.data.baseImageWidth * this.data.editorScale * scaleToOutput,
          this.data.baseImageHeight * this.data.editorScale * scaleToOutput
        )
        ctx.restore()

        ctx.draw(false, () => {
          setTimeout(() => {
            wx.canvasToTempFilePath({
              canvasId: 'imageEditOutputCanvas',
              x: 0,
              y: 0,
              width: outputSize,
              height: outputSize,
              destWidth: outputSize,
              destHeight: outputSize,
              fileType: this.properties.preserveTransparent ? 'png' : 'jpg',
              quality: 0.95,
              success: resolve,
              fail: reject
            }, this)
          }, 120)
        })
      })
    },
    buildEditState() {
      return {
        frameWidth: this.data.frameWidth,
        frameHeight: this.data.frameHeight,
        baseImageWidth: this.data.baseImageWidth,
        baseImageHeight: this.data.baseImageHeight,
        editorX: this.data.editorX,
        editorY: this.data.editorY,
        editorScale: this.data.editorScale,
        rotation: this.data.rotation
      }
    },
    getTouchDistance(touchA, touchB) {
      const dx = touchA.clientX - touchB.clientX
      const dy = touchA.clientY - touchB.clientY
      return Math.sqrt(dx * dx + dy * dy)
    },
    clamp(value, min, max) {
      return Math.max(min, Math.min(max, value))
    }
  }
})
