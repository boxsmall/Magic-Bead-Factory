const { markColors } = require('../data/palettes')

function findNearestMarkColor(rgb) {
  const lab = rgbToLab(rgb)
  let best = markColors[0]
  let bestDistance = Infinity

  markColors.forEach((color) => {
    const distance = deltaE(lab, color.lab)
    if (distance < bestDistance) {
      best = color
      bestDistance = distance
    }
  })

  return {
    color: best,
    distance: bestDistance
  }
}

function getReadableTextColor(hex) {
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

function rgbToHex(rgb) {
  return `#${rgb.map((value) => {
    const hex = Math.max(0, Math.min(255, value)).toString(16).toUpperCase()
    return hex.padStart(2, '0')
  }).join('')}`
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
  findNearestMarkColor,
  getReadableTextColor,
  rgbToHex
}
