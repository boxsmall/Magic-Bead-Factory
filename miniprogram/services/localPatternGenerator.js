const {
  defaultPalette,
  markColors
} = require('../data/palettes')

function generatePatternFromImage(page, options) {
  const size = parseSize(options.size)
  const canvasId = options.canvasId || 'patternSourceCanvas'

  return validateImagePath(options.imagePath)
    .then((imageInfo) => drawImageToGridCanvas(page, canvasId, options.imagePath, size, imageInfo))
    .then(() => readCanvasPixels(page, canvasId, size))
    .then((pixels) => {
      if (!pixels.length) {
        throw new Error('empty pixel data')
      }
      return pixels
    })
    .then((pixels) => buildPatternTask(options, size, pixels))
}

function validateImagePath(imagePath) {
  return new Promise((resolve, reject) => {
    if (!imagePath) {
      reject(new Error('imagePath is empty'))
      return
    }

    wx.getImageInfo({
      src: imagePath,
      success: resolve,
      fail: (error) => reject(wrapError('getImageInfo failed', error))
    })
  })
}

function drawImageToGridCanvas(page, canvasId, imagePath, size, imageInfo) {
  return new Promise((resolve, reject) => {
    try {
      const ctx = wx.createCanvasContext(canvasId, page)
      const drawRect = calculateAspectFitRect(imageInfo, size)
      ctx.setFillStyle('#FFFFFF')
      ctx.fillRect(0, 0, size.width, size.height)
      ctx.drawImage(imagePath, drawRect.x, drawRect.y, drawRect.width, drawRect.height)

      ctx.draw(false, () => {
        setTimeout(resolve, 180)
      })
    } catch (error) {
      reject(wrapError('drawImageToGridCanvas exception', error))
    }
  })
}

function calculateAspectFitRect(imageInfo, size) {
  const sourceWidth = Number(imageInfo && imageInfo.width) || size.width
  const sourceHeight = Number(imageInfo && imageInfo.height) || size.height
  const scale = Math.min(size.width / sourceWidth, size.height / sourceHeight)
  const width = sourceWidth * scale
  const height = sourceHeight * scale

  return {
    x: (size.width - width) / 2,
    y: (size.height - height) / 2,
    width,
    height
  }
}

function readCanvasPixels(page, canvasId, size) {
  return new Promise((resolve, reject) => {
    wx.canvasGetImageData({
      canvasId,
      x: 0,
      y: 0,
      width: size.width,
      height: size.height,
      success: (res) => {
        const pixels = []
        for (let i = 0; i < res.data.length; i += 4) {
          const alpha = res.data[i + 3] / 255
          const r = Math.round(res.data[i] * alpha + 255 * (1 - alpha))
          const g = Math.round(res.data[i + 1] * alpha + 255 * (1 - alpha))
          const b = Math.round(res.data[i + 2] * alpha + 255 * (1 - alpha))
          pixels.push([r, g, b])
        }
        resolve(pixels)
      },
      fail: (error) => reject(wrapError('canvasGetImageData failed', error))
    }, page)
  })
}

function wrapError(stage, error) {
  const message = error && error.errMsg
    ? error.errMsg
    : (error && error.message ? error.message : String(error || 'unknown error'))
  return new Error(`${stage}: ${message}`)
}

function buildPatternTask(options, size, pixels) {
  const colorLimit = Number(options.colorLimit) || 24
  const initialGrid = pixels.map((pixel) => {
    const color = findNearestColor(pixel, markColors)
    return {
      code: color.code,
      color: color.hex
    }
  })
  const selectedColors = pickDominantColors(initialGrid, colorLimit)
  const grid = pixels.map((pixel) => {
    const color = findNearestColor(pixel, selectedColors)
    return {
      code: color.code,
      color: color.hex
    }
  })
  const materials = buildMaterialStats(grid, selectedColors)

  return {
    taskId: `local_real_${Date.now()}`,
    status: 'success',
    originImage: options.imagePath,
    imageId: options.imageId || '',
    imageUrl: options.imageUrl || options.imagePath,
    cutoutImageUrl: options.cutoutImageUrl || options.imagePath,
    backgroundRemovalStatus: options.backgroundRemovalStatus || 'skipped',
    backgroundRemovalReason: options.backgroundRemovalReason || '',
    uploadMode: options.uploadMode || 'local',
    palette: options.palette || defaultPalette.displayName,
    paletteId: options.paletteId || defaultPalette.id,
    patternSize: `${size.width}×${size.height}`,
    beadCount: size.width * size.height,
    colorCount: materials.length,
    useBackgroundRemoval: !!options.useBackgroundRemoval,
    outline: options.outline || 'light',
    gridSize: size.width,
    grid,
    materials,
    createdAt: Date.now()
  }
}

function pickDominantColors(grid, limit) {
  const countMap = {}
  grid.forEach((cell) => {
    countMap[cell.code] = (countMap[cell.code] || 0) + 1
  })

  const dominantCodes = Object.keys(countMap)
    .sort((a, b) => countMap[b] - countMap[a])
    .slice(0, limit)

  return dominantCodes
    .map((code) => markColors.find((color) => color.code === code))
    .filter(Boolean)
}

function findNearestColor(rgb, palette) {
  const lab = rgbToLab(rgb)
  let best = palette[0]
  let bestDistance = Infinity

  palette.forEach((color) => {
    const distance = deltaE(lab, color.lab)
    if (distance < bestDistance) {
      best = color
      bestDistance = distance
    }
  })

  return best
}

function buildMaterialStats(grid, palette) {
  const countMap = {}
  grid.forEach((cell) => {
    countMap[cell.code] = (countMap[cell.code] || 0) + 1
  })

  return Object.keys(countMap).map((code) => {
    const color = palette.find((item) => item.code === code) || { code, name: code, hex: '#000000' }
    return {
      code,
      name: color.name,
      hex: color.hex,
      count: countMap[code]
    }
  }).sort((a, b) => b.count - a.count)
}

function parseSize(sizeText) {
  const match = String(sizeText || '50×50').match(/^(\d+)×(\d+)$/)
  if (!match) return { width: 50, height: 50 }
  return {
    width: Number(match[1]),
    height: Number(match[2])
  }
}

function rgbToLab(rgb) {
  const xyz = rgbToXyz(rgb)
  return xyzToLab(xyz)
}

function rgbToXyz(rgb) {
  let r = pivotRgb(rgb[0] / 255)
  let g = pivotRgb(rgb[1] / 255)
  let b = pivotRgb(rgb[2] / 255)

  r *= 100
  g *= 100
  b *= 100

  return [
    r * 0.4124 + g * 0.3576 + b * 0.1805,
    r * 0.2126 + g * 0.7152 + b * 0.0722,
    r * 0.0193 + g * 0.1192 + b * 0.9505
  ]
}

function pivotRgb(value) {
  return value > 0.04045
    ? Math.pow((value + 0.055) / 1.055, 2.4)
    : value / 12.92
}

function xyzToLab(xyz) {
  const x = pivotXyz(xyz[0] / 95.047)
  const y = pivotXyz(xyz[1] / 100)
  const z = pivotXyz(xyz[2] / 108.883)

  return [
    116 * y - 16,
    500 * (x - y),
    200 * (y - z)
  ]
}

function pivotXyz(value) {
  return value > 0.008856
    ? Math.pow(value, 1 / 3)
    : (7.787 * value) + (16 / 116)
}

function deltaE(labA, labB) {
  const dl = labA[0] - labB[0]
  const da = labA[1] - labB[1]
  const db = labA[2] - labB[2]
  return Math.sqrt(dl * dl + da * da + db * db)
}

module.exports = {
  generatePatternFromImage,
  calculateAspectFitRect
}
