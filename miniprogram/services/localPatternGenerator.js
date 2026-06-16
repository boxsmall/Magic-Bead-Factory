const {
  defaultPalette,
  markColors
} = require('../data/palettes')

function generatePatternFromImage(page, options) {
  const size = parseSize(options.size)
  const canvasSelector = options.canvasSelector || '#patternSourceCanvas'

  return validateImagePath(options.imagePath)
    .then((imageInfo) => readCanvas2DPixels(page, canvasSelector, options.imagePath, size, imageInfo, options.inputImageMeta && options.inputImageMeta.possibleTransparent))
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

function readCanvas2DPixels(page, canvasSelector, imagePath, size, imageInfo, preserveTransparent) {
  return readCanvas2DPixelsWithRetry(page, canvasSelector, imagePath, size, imageInfo, preserveTransparent, 0)
}

function readCanvas2DPixelsWithRetry(page, canvasSelector, imagePath, size, imageInfo, preserveTransparent, attempt) {
  return getCanvas2DNode(page, canvasSelector)
    .then((canvas) => drawImageToCanvas2D(canvas, imagePath, size, imageInfo, preserveTransparent))
    .then((imageData) => convertImageDataToPixels(imageData))
    .catch((error) => {
      if (attempt >= 3) {
        throw wrapError('canvas2d getImageData failed', error)
      }

      return delay(120 + attempt * 120)
        .then(() => readCanvas2DPixelsWithRetry(page, canvasSelector, imagePath, size, imageInfo, preserveTransparent, attempt + 1))
    })
}

function getCanvas2DNode(page, canvasSelector) {
  return new Promise((resolve, reject) => {
    const query = wx.createSelectorQuery().in(page)
    query.select(canvasSelector).fields({ node: true, size: true }).exec((res) => {
      const canvas = res && res[0] && res[0].node
      if (!canvas) {
        reject(new Error(`canvas node not found: ${canvasSelector}`))
        return
      }
      resolve(canvas)
    })
  })
}

function drawImageToCanvas2D(canvas, imagePath, size, imageInfo, preserveTransparent) {
  return new Promise((resolve, reject) => {
    const ctx = canvas.getContext('2d')
    if (!ctx || !canvas.createImage) {
      reject(new Error('Canvas 2D is unavailable'))
      return
    }

    canvas.width = size.width
    canvas.height = size.height
    ctx.clearRect(0, 0, size.width, size.height)
    if (!preserveTransparent) {
      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(0, 0, size.width, size.height)
    }

    const image = canvas.createImage()
    image.onload = () => {
      try {
        const drawRect = calculateAspectFitRect(imageInfo, size)
        ctx.drawImage(image, drawRect.x, drawRect.y, drawRect.width, drawRect.height)
        const imageData = ctx.getImageData(0, 0, size.width, size.height)
        resolve(imageData)
      } catch (error) {
        reject(error)
      }
    }
    image.onerror = (error) => {
      reject(wrapError('canvas2d image load failed', error))
    }
    image.src = imagePath
  })
}

function convertImageDataToPixels(imageData) {
  const data = imageData && imageData.data
  if (!data || !data.length) {
    throw new Error('empty image data')
  }

  const pixels = []
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] / 255
    if (alpha <= 0.08) {
      pixels.push(null)
      continue
    }
    const r = Math.round(data[i] * alpha + 255 * (1 - alpha))
    const g = Math.round(data[i + 1] * alpha + 255 * (1 - alpha))
    const b = Math.round(data[i + 2] * alpha + 255 * (1 - alpha))
    pixels.push([r, g, b])
  }

  return pixels
}

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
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

function wrapError(stage, error) {
  const message = error && error.errMsg
    ? error.errMsg
    : (error && error.message ? error.message : String(error || 'unknown error'))
  return new Error(`${stage}: ${message}`)
}

function buildPatternTask(options, size, pixels) {
  const colorLimit = Number(options.colorLimit) || 24
  const photoMode = options.photoMode === true || options.photoMode === 'photo'
  const initialGrid = pixels.map((pixel) => {
    if (!pixel) return { code: '', color: 'transparent', empty: true }
    const color = findNearestColor(pixel, markColors)
    return {
      code: color.code,
      color: color.hex
    }
  })
  const selectedColors = pickDominantColors(initialGrid, colorLimit, pixels, photoMode)
  const targetColors = selectedColors.length ? selectedColors : markColors.slice(0, Math.max(1, colorLimit))
  const grid = pixels.map((pixel) => {
    if (!pixel) return { code: '', color: 'transparent', empty: true }
    const color = findNearestColor(pixel, targetColors)
    return {
      code: color.code,
      color: color.hex
    }
  })
  const outlinedGrid = applyOutlineToGrid(grid, size, options.outline, targetColors)
  const materialPalette = mergePalettes(targetColors, markColors)
  const materials = buildMaterialStats(outlinedGrid, materialPalette)

  return {
    taskId: `local_real_${Date.now()}`,
    status: 'success',
    originImage: options.imagePath,
    imageId: options.imageId || '',
    imageUrl: options.imageUrl || options.imagePath,
    uploadMode: options.uploadMode || 'local',
    sourceType: 'upload',
    editable: true,
    edited: false,
    editVersion: 0,
    previewOptions: {
      showGrid: true,
      showCodes: true,
      showRuler: true
    },
    palette: options.palette || defaultPalette.displayName,
    paletteId: options.paletteId || defaultPalette.id,
    patternSize: `${size.width}×${size.height}`,
    beadCount: size.width * size.height,
    colorCount: materials.length,
    colorLimit,
    colorLimitLabel: options.colorLimitLabel || `${colorLimit} 色`,
    photoMode,
    photoModeLabel: options.photoModeLabel || (photoMode ? '人像/照片' : '普通图片'),
    outline: options.outline || 'light',
    inputImageMeta: options.inputImageMeta || null,
    gridSize: size.width,
    grid: outlinedGrid,
    materials,
    createdAt: Date.now()
  }
}

function applyOutlineToGrid(grid, size, outline, selectedPalette) {
  if (!grid.length || outline === 'none') return grid

  const strength = outline === 'strong' ? 22 : 10
  const palette = selectedPalette && selectedPalette.length ? selectedPalette : markColors
  const width = Number(size && size.width) || 0
  const height = Number(size && size.height) || 0
  if (!width || !height) return grid

  return grid.map((cell, index) => {
    if (!cell || !cell.code) return cell
    if (!isBoundaryCell(grid, width, height, index)) return cell

    const outlineColor = findDarkerOutlineColor(cell.code, palette, strength) ||
      findDarkerOutlineColor(cell.code, markColors, strength)
    if (!outlineColor || outlineColor.code === cell.code) return cell

    return {
      code: outlineColor.code,
      color: outlineColor.hex
    }
  })
}

function isBoundaryCell(grid, width, height, index) {
  const x = index % width
  const y = Math.floor(index / width)
  const code = grid[index] && grid[index].code
  if (!code) return false
  const neighbors = [
    x > 0 ? index - 1 : -1,
    x < width - 1 ? index + 1 : -1,
    y > 0 ? index - width : -1,
    y < height - 1 ? index + width : -1
  ]

  return neighbors.some((neighborIndex) => {
    const neighbor = neighborIndex >= 0 ? grid[neighborIndex] : null
    return neighbor && neighbor.code !== code
  })
}

function findDarkerOutlineColor(code, palette, strength) {
  const current = markColors.find((color) => color.code === code)
  if (!current || !current.lab) return null

  const targetLightness = current.lab[0] - strength
  let best = null
  let bestScore = Infinity

  palette.forEach((color) => {
    if (!color || color.code === code || !color.lab || color.lab[0] >= current.lab[0] - 2) return

    const lightnessGap = color.lab[0] - targetLightness
    const lightnessScore = Math.abs(lightnessGap) * (lightnessGap > 0 ? 4 : 1.5)
    const colorScore = deltaE(current.lab, color.lab)
    const score = colorScore + lightnessScore
    if (score < bestScore) {
      best = color
      bestScore = score
    }
  })

  return best
}

function mergePalettes(primary, fallback) {
  const seen = {}
  return []
    .concat(primary || [])
    .concat(fallback || [])
    .filter((color) => {
      if (!color || !color.code || seen[color.code]) return false
      seen[color.code] = true
      return true
    })
}

function pickDominantColors(grid, limit, pixels, photoMode) {
  const countMap = {}
  grid.forEach((cell, index) => {
    if (!cell || !cell.code) return
    const weight = photoMode ? getPhotoModeWeight(pixels[index]) : 1
    countMap[cell.code] = (countMap[cell.code] || 0) + weight
  })

  const dominantCodes = Object.keys(countMap)
    .sort((a, b) => countMap[b] - countMap[a])
    .slice(0, limit)

  return dominantCodes
    .map((code) => markColors.find((color) => color.code === code))
    .filter(Boolean)
}

function getPhotoModeWeight(rgb) {
  const hsl = rgbToHsl(rgb)
  let weight = 1

  if (isSkinToneHsl(hsl)) {
    weight += 1.4
  }
  if (isHairOrShadowHsl(hsl)) {
    weight += 0.8
  }
  if (hsl.l > 0.28 && hsl.l < 0.72 && hsl.s > 0.08) {
    weight += 0.25
  }

  return weight
}

function isSkinToneHsl(hsl) {
  return (
    ((hsl.h >= 0 && hsl.h <= 55) || hsl.h >= 340) &&
    hsl.s >= 0.08 &&
    hsl.s <= 0.72 &&
    hsl.l >= 0.28 &&
    hsl.l <= 0.88
  )
}

function isHairOrShadowHsl(hsl) {
  return hsl.l >= 0.08 && hsl.l <= 0.38 && hsl.s >= 0.05
}

function rgbToHsl(rgb) {
  const r = (rgb && rgb[0] ? rgb[0] : 0) / 255
  const g = (rgb && rgb[1] ? rgb[1] : 0) / 255
  const b = (rgb && rgb[2] ? rgb[2] : 0) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2

  if (max === min) {
    return { h: 0, s: 0, l }
  }

  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h

  if (max === r) {
    h = (g - b) / d + (g < b ? 6 : 0)
  } else if (max === g) {
    h = (b - r) / d + 2
  } else {
    h = (r - g) / d + 4
  }

  return {
    h: h * 60,
    s,
    l
  }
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
    if (!cell || !cell.code) return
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
  calculateAspectFitRect,
  applyOutlineToGrid
}
