const DEFAULT_COLORS = [
  { code: 'A1', name: 'A1', hex: '#FAF5CD', rgb: [250, 245, 205], lab: [96.0124, -4.7145, 19.8987] },
  { code: 'A4', name: 'A4', hex: '#F7EC5C', rgb: [247, 236, 92], lab: [91.9267, -13.0506, 68.7808] },
  { code: 'B1', name: 'B1', hex: '#F2B0B7', rgb: [242, 176, 183], lab: [78.0574, 24.4253, 7.8052] },
  { code: 'C1', name: 'C1', hex: '#C95F5A', rgb: [201, 95, 90], lab: [55.5612, 41.1849, 22.1901] },
  { code: 'G1', name: 'G1', hex: '#D5E4C4', rgb: [213, 228, 196], lab: [88.6885, -12.9783, 14.1323] },
  { code: 'G8', name: 'G8', hex: '#5B7F5A', rgb: [91, 127, 90], lab: [49.8467, -22.7007, 17.5592] },
  { code: 'M1', name: 'M1', hex: '#292522', rgb: [41, 37, 34], lab: [15.5401, 1.0978, 2.7713] },
  { code: 'W1', name: 'W1', hex: '#FFFFFF', rgb: [255, 255, 255], lab: [100, 0.0053, -0.0104] }
]

function processPixelMatrix(data) {
  const width = Number(data.width)
  const height = Number(data.height)
  const pixels = normalizePixels(data.pixels, width, height)
  const palette = normalizePalette(data.paletteColors)

  if (!width || !height) {
    throw new Error('width and height are required')
  }

  if (pixels.length !== width * height) {
    throw new Error('pixels length must equal width * height')
  }

  const grid = pixels.map((pixel) => {
    const matched = findNearestColor(pixel, palette)
    return {
      code: matched.code,
      color: matched.hex
    }
  })

  return {
    width,
    height,
    beadCount: width * height,
    colorCount: countUsedColors(grid),
    grid,
    materials: buildMaterialStats(grid, palette)
  }
}

function normalizePixels(pixels, width, height) {
  if (!Array.isArray(pixels)) return []

  if (Array.isArray(pixels[0]) && typeof pixels[0][0] === 'number') {
    return pixels.map(normalizeRgb)
  }

  if (Array.isArray(pixels[0]) && Array.isArray(pixels[0][0])) {
    return pixels.flat().map(normalizeRgb)
  }

  if (pixels.length === width * height * 3) {
    const normalized = []
    for (let i = 0; i < pixels.length; i += 3) {
      normalized.push(normalizeRgb([pixels[i], pixels[i + 1], pixels[i + 2]]))
    }
    return normalized
  }

  return []
}

function normalizeRgb(rgb) {
  return [
    clampByte(rgb[0]),
    clampByte(rgb[1]),
    clampByte(rgb[2])
  ]
}

function clampByte(value) {
  return Math.max(0, Math.min(255, Number(value) || 0))
}

function normalizePalette(colors) {
  const source = Array.isArray(colors) && colors.length ? colors : DEFAULT_COLORS
  return source.map((color) => ({
    code: color.code,
    name: color.name || color.code,
    hex: color.hex,
    lab: color.lab || rgbToLab(color.rgb || hexToRgb(color.hex))
  }))
}

function findNearestColor(rgb, palette) {
  const lab = rgbToLab(rgb)
  return palette.reduce((best, color) => {
    const distance = deltaE(lab, color.lab)
    if (!best || distance < best.distance) {
      return { ...color, distance }
    }
    return best
  }, null)
}

function buildMaterialStats(grid, palette) {
  const counts = {}
  grid.forEach((cell) => {
    counts[cell.code] = (counts[cell.code] || 0) + 1
  })

  return Object.keys(counts).map((code) => {
    const color = palette.find((item) => item.code === code) || { code, name: code, hex: '#000000' }
    return {
      code,
      name: color.name,
      hex: color.hex,
      count: counts[code]
    }
  }).sort((a, b) => b.count - a.count)
}

function countUsedColors(grid) {
  return new Set(grid.map((cell) => cell.code)).size
}

function hexToRgb(hex) {
  const value = String(hex || '#000000').replace('#', '')
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16)
  ]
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
  processPixelMatrix,
  rgbToLab,
  deltaE
}
