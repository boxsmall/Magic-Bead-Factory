const {
  defaultPalette,
  markColors,
  buildEffectivePalette,
  getPaletteById
} = require('../data/palettes')
const {
  analyzeImageQualityFromPixels,
  mergeQualityWarnings
} = require('./imageQuality')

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
  const contentPreset = options.contentPreset || (options.photoMode === true || options.photoMode === 'photo' ? 'portrait' : 'normal')
  const photoMode = contentPreset === 'portrait' || options.photoMode === true || options.photoMode === 'photo'
  const backgroundCleanupMode = normalizeBackgroundCleanupMode(options.backgroundCleanupMode)
  const backgroundCleanupLabel = getBackgroundCleanupLabel(backgroundCleanupMode)
  const sourcePixels = applyBackgroundCleanupToPixels(pixels, size, backgroundCleanupMode)
  const paletteInfo = buildEffectivePalette(options)
  const sourcePalette = getPaletteById(paletteInfo.paletteId)
  const sourceColors = paletteInfo.colors || []

  if (!sourceColors.length) {
    throw new Error('可用色号为空，请关闭库存筛选或清空排除色后再生成')
  }

  const initialGrid = sourcePixels.map((pixel) => {
    if (!pixel) return { code: '', color: 'transparent', empty: true }
    const color = findNearestColor(pixel, sourceColors)
    return {
      code: color.code,
      color: color.hex
    }
  })
  const selectedColors = pickDominantColors(initialGrid, colorLimit, sourcePixels, contentPreset, sourceColors)
  const targetColors = selectedColors.length ? selectedColors : sourceColors.slice(0, Math.max(1, colorLimit))
  const matchedGrid = options.dithering === true
    ? mapPixelsToGridWithDithering(sourcePixels, size, targetColors)
    : mapPixelsToGrid(sourcePixels, targetColors)
  const noiseFilter = options.noiseFilter !== false
  const grid = noiseFilter ? applyNoiseFilterToGrid(matchedGrid, size, targetColors) : matchedGrid
  const outlinedGrid = applyOutlineToGrid(grid, size, options.outline, targetColors)
  const materialPalette = mergePalettes(targetColors, sourceColors)
  const materials = buildMaterialStats(outlinedGrid, materialPalette)
  const qualityWarnings = mergeQualityWarnings(
    options.qualityWarnings || [],
    analyzeImageQualityFromPixels(sourcePixels, size)
  )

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
    palette: paletteInfo.displayName || options.palette || defaultPalette.displayName,
    paletteId: paletteInfo.paletteId || options.paletteId || defaultPalette.id,
    brandId: paletteInfo.brandId || paletteInfo.paletteId || defaultPalette.brandId,
    brandName: paletteInfo.brandName || paletteInfo.displayName || defaultPalette.brandName,
    useInventoryOnly: paletteInfo.useInventoryOnly === true,
    availableColorCodes: paletteInfo.availableColorCodes || [],
    excludedColorCodes: paletteInfo.excludedColorCodes || [],
    patternSize: `${size.width}×${size.height}`,
    beadCount: size.width * size.height,
    colorCount: materials.length,
    colorLimit,
    colorLimitLabel: options.colorLimitLabel || `${colorLimit} 色`,
    photoMode,
    photoModeLabel: options.photoModeLabel || (photoMode ? '人像/照片' : '普通图片'),
    contentPreset,
    contentPresetLabel: options.contentPresetLabel || getContentPresetLabel(contentPreset),
    dithering: options.dithering === true,
    ditheringLabel: options.dithering === true ? '已开启' : '未开启',
    noiseFilter,
    noiseFilterLabel: noiseFilter ? '已开启' : '已关闭',
    backgroundCleanupMode,
    backgroundCleanupLabel,
    outline: options.outline || 'light',
    inputImageMeta: options.inputImageMeta || null,
    qualityWarnings,
    paletteSource: sourcePalette ? sourcePalette.source : '',
    gridSize: size.width,
    grid: outlinedGrid,
    materials,
    createdAt: Date.now()
  }
}

function normalizeBackgroundCleanupMode(mode) {
  return mode === 'light' ? 'light' : 'off'
}

function getBackgroundCleanupLabel(mode) {
  return mode === 'light' ? '浅色背景' : '关闭'
}

function applyBackgroundCleanupToPixels(pixels, size, mode) {
  const backgroundCleanupMode = normalizeBackgroundCleanupMode(mode)
  const width = Number(size && size.width) || 0
  const height = Number(size && size.height) || 0
  if (backgroundCleanupMode === 'off' || !width || !height || !pixels || !pixels.length) return pixels

  const backgroundColor = detectLightBackgroundColor(pixels, width, height)
  if (!backgroundColor) return pixels

  const nextPixels = pixels.slice()
  const visited = new Array(pixels.length).fill(false)
  const stack = []

  getEdgeIndexes(width, height).forEach((index) => {
    if (visited[index]) return
    const pixel = pixels[index]
    if (!isLightBackgroundCandidate(pixel)) return
    if (colorDistance(pixel, backgroundColor) > 42) return
    visited[index] = true
    stack.push(index)
  })

  while (stack.length) {
    const index = stack.pop()
    nextPixels[index] = null

    getOrthogonalNeighborIndexes(index, width, height).forEach((neighborIndex) => {
      if (visited[neighborIndex]) return
      const neighbor = pixels[neighborIndex]
      if (!isLightBackgroundCandidate(neighbor)) return
      if (colorDistance(neighbor, backgroundColor) > 42) return
      visited[neighborIndex] = true
      stack.push(neighborIndex)
    })
  }

  return nextPixels
}

function detectLightBackgroundColor(pixels, width, height) {
  const samples = []
  getEdgeIndexes(width, height).forEach((index) => {
    const pixel = pixels[index]
    if (isLightBackgroundCandidate(pixel)) samples.push(pixel)
  })
  if (samples.length < Math.max(3, Math.floor((width + height) * 0.08))) return null

  const sum = samples.reduce((acc, pixel) => {
    acc[0] += pixel[0]
    acc[1] += pixel[1]
    acc[2] += pixel[2]
    return acc
  }, [0, 0, 0])

  return [
    Math.round(sum[0] / samples.length),
    Math.round(sum[1] / samples.length),
    Math.round(sum[2] / samples.length)
  ]
}

function isLightBackgroundCandidate(pixel) {
  if (!pixel) return false
  const hsl = rgbToHsl(pixel)
  const max = Math.max(pixel[0], pixel[1], pixel[2])
  const min = Math.min(pixel[0], pixel[1], pixel[2])
  return (hsl.l >= 0.78 && hsl.s <= 0.22) || (min >= 190 && max - min <= 48)
}

function getEdgeIndexes(width, height) {
  const indexes = []
  const seen = {}
  for (let x = 0; x < width; x += 1) {
    addEdgeIndex(indexes, seen, x)
    addEdgeIndex(indexes, seen, (height - 1) * width + x)
  }
  for (let y = 1; y < height - 1; y += 1) {
    addEdgeIndex(indexes, seen, y * width)
    addEdgeIndex(indexes, seen, y * width + width - 1)
  }
  return indexes
}

function addEdgeIndex(indexes, seen, index) {
  if (seen[index]) return
  seen[index] = true
  indexes.push(index)
}

function mapPixelsToGrid(pixels, targetColors) {
  return pixels.map((pixel) => {
    if (!pixel) return { code: '', color: 'transparent', empty: true }
    const color = findNearestColor(pixel, targetColors)
    return {
      code: color.code,
      color: color.hex
    }
  })
}

function mapPixelsToGridWithDithering(pixels, size, targetColors) {
  const width = Number(size && size.width) || 0
  const height = Number(size && size.height) || 0
  const working = pixels.map((pixel) => pixel ? pixel.slice() : null)
  const grid = []

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x
      const pixel = working[index]
      if (!pixel) {
        grid[index] = { code: '', color: 'transparent', empty: true }
        continue
      }

      const color = findNearestColor(clampRgb(pixel), targetColors)
      grid[index] = {
        code: color.code,
        color: color.hex
      }
      const error = [
        pixel[0] - color.rgb[0],
        pixel[1] - color.rgb[1],
        pixel[2] - color.rgb[2]
      ]
      diffuseError(working, width, height, x + 1, y, error, 7 / 16)
      diffuseError(working, width, height, x - 1, y + 1, error, 3 / 16)
      diffuseError(working, width, height, x, y + 1, error, 5 / 16)
      diffuseError(working, width, height, x + 1, y + 1, error, 1 / 16)
    }
  }

  return grid
}

function diffuseError(pixels, width, height, x, y, error, ratio) {
  if (x < 0 || y < 0 || x >= width || y >= height) return
  const index = y * width + x
  const pixel = pixels[index]
  if (!pixel) return
  pixel[0] += error[0] * ratio
  pixel[1] += error[1] * ratio
  pixel[2] += error[2] * ratio
}

function applyNoiseFilterToGrid(grid, size, palette) {
  const width = Number(size && size.width) || 0
  const height = Number(size && size.height) || 0
  if (!width || !height || !grid || !grid.length) return grid

  const colorMap = buildPaletteMap(palette)
  const nextGrid = grid.map((cell) => cell ? { ...cell } : cell)
  const visited = new Array(grid.length).fill(false)

  for (let index = 0; index < grid.length; index += 1) {
    const cell = grid[index]
    if (!cell || !cell.code || visited[index]) continue

    const component = collectColorComponent(grid, width, height, index, visited)
    if (component.length > 2) continue

    const replacement = findDominantNeighborColor(grid, width, height, component, cell.code, colorMap)
    if (!replacement) continue

    component.forEach((cellIndex) => {
      nextGrid[cellIndex] = {
        code: replacement.code,
        color: replacement.hex
      }
    })
  }

  return nextGrid
}

function buildPaletteMap(palette) {
  const map = {}
  ;(palette || markColors).forEach((color) => {
    if (color && color.code) map[color.code] = color
  })
  return map
}

function collectColorComponent(grid, width, height, startIndex, visited) {
  const targetCode = grid[startIndex] && grid[startIndex].code
  const stack = [startIndex]
  const component = []
  visited[startIndex] = true

  while (stack.length) {
    const index = stack.pop()
    component.push(index)
    getOrthogonalNeighborIndexes(index, width, height).forEach((neighborIndex) => {
      if (visited[neighborIndex]) return
      const neighbor = grid[neighborIndex]
      if (!neighbor || neighbor.code !== targetCode) return
      visited[neighborIndex] = true
      stack.push(neighborIndex)
    })
  }

  return component
}

function findDominantNeighborColor(grid, width, height, component, sourceCode, colorMap) {
  const counts = {}
  component.forEach((index) => {
    getNeighborIndexes(index, width, height).forEach((neighborIndex) => {
      const neighbor = grid[neighborIndex]
      if (!neighbor || !neighbor.code || neighbor.code === sourceCode) return
      counts[neighbor.code] = (counts[neighbor.code] || 0) + 1
    })
  })

  let bestCode = ''
  let bestCount = 0
  Object.keys(counts).forEach((code) => {
    if (counts[code] > bestCount) {
      bestCode = code
      bestCount = counts[code]
    }
  })

  if (!bestCode || bestCount < 2) return null
  const color = colorMap[bestCode] || markColors.find((item) => item.code === bestCode)
  return color ? { code: color.code, hex: color.hex } : null
}

function getOrthogonalNeighborIndexes(index, width, height) {
  const x = index % width
  const y = Math.floor(index / width)
  const indexes = []
  if (x > 0) indexes.push(index - 1)
  if (x < width - 1) indexes.push(index + 1)
  if (y > 0) indexes.push(index - width)
  if (y < height - 1) indexes.push(index + width)
  return indexes
}

function getNeighborIndexes(index, width, height) {
  const x = index % width
  const y = Math.floor(index / width)
  const indexes = []
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (!dx && !dy) continue
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
      indexes.push(ny * width + nx)
    }
  }
  return indexes
}

function clampRgb(rgb) {
  return [
    Math.max(0, Math.min(255, Math.round(rgb[0]))),
    Math.max(0, Math.min(255, Math.round(rgb[1]))),
    Math.max(0, Math.min(255, Math.round(rgb[2])))
  ]
}

function colorDistance(a, b) {
  const dr = a[0] - b[0]
  const dg = a[1] - b[1]
  const db = a[2] - b[2]
  return Math.sqrt(dr * dr + dg * dg + db * db)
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
  const current = (palette || []).find((color) => color.code === code) || markColors.find((color) => color.code === code)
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

function pickDominantColors(grid, limit, pixels, contentPreset, palette) {
  const countMap = {}
  grid.forEach((cell, index) => {
    if (!cell || !cell.code) return
    const weight = getContentPresetWeight(pixels[index], contentPreset)
    countMap[cell.code] = (countMap[cell.code] || 0) + weight
  })

  const dominantCodes = Object.keys(countMap)
    .sort((a, b) => countMap[b] - countMap[a])
    .slice(0, limit)

  return dominantCodes
    .map((code) => (palette || markColors).find((color) => color.code === code))
    .filter(Boolean)
}

function getContentPresetWeight(rgb, contentPreset) {
  const hsl = rgbToHsl(rgb)
  let weight = 1

  if (contentPreset === 'portrait' && isSkinToneHsl(hsl)) {
    weight += 1.4
  }
  if ((contentPreset === 'portrait' || contentPreset === 'pet') && isHairOrShadowHsl(hsl)) {
    weight += 0.8
  }
  if (contentPreset === 'anime' && hsl.s > 0.42) {
    weight += 0.8
  }
  if (contentPreset === 'landscape' && hsl.h >= 70 && hsl.h <= 180 && hsl.s > 0.12) {
    weight += 0.65
  }
  if (contentPreset !== 'pixel' && hsl.l > 0.28 && hsl.l < 0.72 && hsl.s > 0.08) {
    weight += 0.25
  }

  return weight
}

function getContentPresetLabel(contentPreset) {
  const labels = {
    normal: '普通',
    portrait: '人像',
    pet: '宠物 / 动物',
    anime: '动漫 / 卡通',
    pixel: '像素图',
    landscape: '风景 / 植物'
  }
  return labels[contentPreset] || labels.normal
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
  applyOutlineToGrid,
  applyNoiseFilterToGrid,
  applyBackgroundCleanupToPixels,
  buildPatternTask,
  mapPixelsToGridWithDithering
}
