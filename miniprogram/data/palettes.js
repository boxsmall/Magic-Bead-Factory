const { brandPalettes } = require('./brandPalettes')

const DEFAULT_PALETTE_ID = 'mard'
const DEFAULT_COLOR_LIMITS = [24, 36, 48, 64]

const defaultPalette = normalizePalette(getPaletteById(DEFAULT_PALETTE_ID))
const markColors = defaultPalette.colors

function listPalettes() {
  return brandPalettes.map((palette) => normalizePalette(palette))
}

function getPaletteById(id) {
  const targetId = String(id || DEFAULT_PALETTE_ID)
  const palette = brandPalettes.find((item) => item.id === targetId || item.brandId === targetId) ||
    brandPalettes.find((palette) => palette.id === DEFAULT_PALETTE_ID) ||
    brandPalettes[0]
  return normalizePalette(palette)
}

function getRecommendedColorLimits(id) {
  const palette = getPaletteById(id)
  const limits = palette && palette.recommendedColorLimits
  return limits && limits.length ? limits.slice() : DEFAULT_COLOR_LIMITS.slice()
}

function buildEffectivePalette(options = {}) {
  const palette = getPaletteById(options.paletteId || options.brandId)
  const availableCodes = toCodeSet(options.availableColorCodes)
  const excludedCodes = toCodeSet(options.excludedColorCodes)
  const useInventoryOnly = options.useInventoryOnly === true

  let colors = palette.colors.filter((color) => color && color.enabled !== false)
  if (useInventoryOnly) {
    colors = colors.filter((color) => availableCodes[color.code])
  }
  colors = colors.filter((color) => !excludedCodes[color.code])

  return {
    ...palette,
    colors,
    sourceColorCount: palette.colors.length,
    effectiveColorCount: colors.length,
    useInventoryOnly,
    availableColorCodes: Object.keys(availableCodes),
    excludedColorCodes: Object.keys(excludedCodes)
  }
}

function findPaletteColor(paletteId, code) {
  const palette = getPaletteById(paletteId)
  const target = String(code || '')
  if (!target) return null
  return (palette.colors || []).find((color) => color.code === target) ||
    markColors.find((color) => color.code === target) ||
    null
}

function buildColorCodeMap(paletteId) {
  const palette = getPaletteById(paletteId)
  return (palette.colors || []).reduce((map, color) => {
    if (color && color.code) map[color.code] = color
    return map
  }, {})
}

function normalizePalette(palette) {
  const source = palette || brandPalettes[0]
  return {
    ...source,
    paletteId: source.id,
    brandId: source.brandId || source.id,
    brandName: source.brandName || source.displayName,
    paletteName: source.displayName,
    colorCount: (source.colors || []).length,
    colors: (source.colors || []).slice()
  }
}

function toCodeSet(codes) {
  return (codes || []).reduce((set, code) => {
    const value = String(code || '')
    if (value) set[value] = true
    return set
  }, {})
}

module.exports = {
  DEFAULT_PALETTE_ID,
  defaultPalette,
  markColors,
  listPalettes,
  getPaletteById,
  getRecommendedColorLimits,
  buildEffectivePalette,
  findPaletteColor,
  buildColorCodeMap
}
