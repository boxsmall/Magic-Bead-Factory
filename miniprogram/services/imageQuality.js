function analyzeImageQualityFromPixels(pixels, size) {
  const width = Number(size && size.width) || 0
  const height = Number(size && size.height) || 0
  const warnings = []
  const visible = (pixels || []).filter(Boolean)
  if (!width || !height || !visible.length) return warnings

  const luminanceValues = visible.map((rgb) => getLuminance(rgb))
  const avgLum = average(luminanceValues)
  const contrast = standardDeviation(luminanceValues, avgLum)
  const edgeComplexity = estimateEdgeComplexity(pixels, width, height)
  const visibleRatio = visible.length / (width * height)

  if (avgLum < 42) {
    warnings.push({ type: 'too_dark', level: 'warning', message: '图片整体偏暗，建议先提亮或换图。' })
  }
  if (contrast < 18) {
    warnings.push({ type: 'low_contrast', level: 'info', message: '图片对比度偏低，生成后可能显得发糊。' })
  }
  if (edgeComplexity > 0.42) {
    warnings.push({ type: 'complex_background', level: 'info', message: '画面细节较密，建议裁剪主体或减少背景。' })
  }
  if (visibleRatio < 0.28) {
    warnings.push({ type: 'small_subject', level: 'info', message: '主体区域可能偏小，建议放大主体后再生成。' })
  }

  return warnings
}

function mergeQualityWarnings(primary, secondary) {
  const seen = {}
  return []
    .concat(primary || [])
    .concat(secondary || [])
    .filter((item) => {
      if (!item || !item.type || seen[item.type]) return false
      seen[item.type] = true
      return true
    })
}

function estimateEdgeComplexity(pixels, width, height) {
  let edges = 0
  let comparisons = 0
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x
      const current = pixels[index]
      if (!current) continue
      const right = x < width - 1 ? pixels[index + 1] : null
      const bottom = y < height - 1 ? pixels[index + width] : null
      if (right) {
        comparisons += 1
        if (colorDistance(current, right) > 48) edges += 1
      }
      if (bottom) {
        comparisons += 1
        if (colorDistance(current, bottom) > 48) edges += 1
      }
    }
  }
  return comparisons ? edges / comparisons : 0
}

function getLuminance(rgb) {
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
}

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function standardDeviation(values, mean) {
  const variance = values.reduce((sum, value) => sum + Math.pow(value - mean, 2), 0) / values.length
  return Math.sqrt(variance)
}

function colorDistance(a, b) {
  const dr = a[0] - b[0]
  const dg = a[1] - b[1]
  const db = a[2] - b[2]
  return Math.sqrt(dr * dr + dg * dg + db * db)
}

module.exports = {
  analyzeImageQualityFromPixels,
  mergeQualityWarnings
}
