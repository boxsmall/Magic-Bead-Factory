const assert = require('assert')
const {
  applyOutlineToGrid,
  applyNoiseFilterToGrid,
  applyBackgroundCleanupToPixels,
  calculateAspectFitRect,
  buildPatternTask,
  mapPixelsToGridWithDithering
} = require('../miniprogram/services/localPatternGenerator')
const {
  buildEffectivePalette,
  getPaletteById,
  listPalettes,
  markColors
} = require('../miniprogram/data/palettes')
const { analyzeImageQualityFromPixels } = require('../miniprogram/services/imageQuality')
const { packTask, unpackTask } = require('../miniprogram/services/generationStore')

function nearlyEqual(actual, expected) {
  assert(Math.abs(actual - expected) < 0.000001, `expected ${actual} to equal ${expected}`)
}

{
  const rect = calculateAspectFitRect({ width: 1600, height: 800 }, { width: 50, height: 50 })
  nearlyEqual(rect.x, 0)
  nearlyEqual(rect.y, 12.5)
  nearlyEqual(rect.width, 50)
  nearlyEqual(rect.height, 25)
}

{
  const rect = calculateAspectFitRect({ width: 800, height: 1600 }, { width: 50, height: 50 })
  nearlyEqual(rect.x, 12.5)
  nearlyEqual(rect.y, 0)
  nearlyEqual(rect.width, 25)
  nearlyEqual(rect.height, 50)
}

{
  const rect = calculateAspectFitRect({ width: 800, height: 800 }, { width: 50, height: 50 })
  nearlyEqual(rect.x, 0)
  nearlyEqual(rect.y, 0)
  nearlyEqual(rect.width, 50)
  nearlyEqual(rect.height, 50)
}

{
  const palette = ['A1', 'A5', 'A10'].map((code) => markColors.find((color) => color.code === code))
  const grid = [
    { code: 'A1', color: '#FAF5CD' },
    { code: 'A1', color: '#FAF5CD' },
    { code: 'A10', color: '#F47E38' },
    { code: 'A10', color: '#F47E38' }
  ]
  const outlined = applyOutlineToGrid(grid, { width: 2, height: 2 }, 'none', palette)
  assert.deepStrictEqual(outlined, grid)
}

{
  const palette = ['A1', 'A5', 'A10'].map((code) => markColors.find((color) => color.code === code))
  const grid = [
    { code: 'A1', color: '#FAF5CD' },
    { code: 'A1', color: '#FAF5CD' },
    { code: 'A10', color: '#F47E38' },
    { code: 'A10', color: '#F47E38' }
  ]
  const light = applyOutlineToGrid(grid, { width: 2, height: 2 }, 'light', palette)
  const strong = applyOutlineToGrid(grid, { width: 2, height: 2 }, 'strong', palette)
  assert.notStrictEqual(light[0].code, grid[0].code)
  assert.notStrictEqual(strong[0].code, grid[0].code)
  assert.notStrictEqual(strong[0].code, light[0].code)
}

{
  const palette = ['A1', 'A10'].map((code) => markColors.find((color) => color.code === code))
  const grid = [
    { code: 'A1', color: '#FAF5CD' },
    { code: 'A1', color: '#FAF5CD' },
    { code: 'A1', color: '#FAF5CD' },
    { code: 'A1', color: '#FAF5CD' },
    { code: 'A10', color: '#F47E38' },
    { code: 'A1', color: '#FAF5CD' },
    { code: '', color: 'transparent', empty: true },
    { code: 'A1', color: '#FAF5CD' },
    { code: 'A1', color: '#FAF5CD' }
  ]
  const filtered = applyNoiseFilterToGrid(grid, { width: 3, height: 3 }, palette)
  assert.strictEqual(filtered[4].code, 'A1')
  assert.strictEqual(filtered[6].empty, true)
  assert.strictEqual(filtered[6].code, '')
}

{
  const bg = [245, 245, 242]
  const dark = [70, 70, 70]
  const innerLight = [248, 248, 245]
  const pixels = [
    bg, bg, bg, bg, null,
    bg, dark, dark, dark, bg,
    bg, dark, innerLight, dark, bg,
    bg, dark, dark, dark, bg,
    bg, bg, bg, bg, bg
  ]
  const cleaned = applyBackgroundCleanupToPixels(pixels, { width: 5, height: 5 }, 'light')
  assert.strictEqual(cleaned[0], null)
  assert.strictEqual(cleaned[4], null)
  assert.deepStrictEqual(cleaned[6], dark)
  assert.deepStrictEqual(cleaned[12], innerLight)
}

{
  const pixels = [
    [245, 245, 245], [245, 245, 245], [245, 245, 245],
    [245, 245, 245], [90, 90, 90], [245, 245, 245],
    [245, 245, 245], [245, 245, 245], [245, 245, 245]
  ]
  const unchanged = applyBackgroundCleanupToPixels(pixels, { width: 3, height: 3 }, 'off')
  assert.strictEqual(unchanged, pixels)
}

{
  const palettes = listPalettes()
  assert(palettes.length >= 5)
  assert(getPaletteById('artkal').colors.length > 100)
  assert(getPaletteById('perler').colors.length > 80)
}

{
  const effective = buildEffectivePalette({
    paletteId: 'artkal',
    useInventoryOnly: true,
    availableColorCodes: ['S01', 'S02', 'S03'],
    excludedColorCodes: ['S02']
  })
  assert.strictEqual(effective.colors.length, 2)
  assert(effective.colors.every((color) => color.code !== 'S02'))
}

{
  const pixels = [
    [238, 146, 124],
    [238, 146, 124],
    [41, 42, 43],
    [41, 42, 43]
  ]
  const task = buildPatternTask({
    imagePath: 'local.png',
    paletteId: 'artkal',
    colorLimit: 2,
    availableColorCodes: ['S02', 'S13'],
    useInventoryOnly: true,
    excludedColorCodes: [],
    contentPreset: 'anime',
    dithering: false,
    backgroundCleanupMode: 'light'
  }, { width: 2, height: 2 }, pixels)
  assert.strictEqual(task.paletteId, 'artkal')
  assert.strictEqual(task.brandId, 'artkal')
  assert.strictEqual(task.useInventoryOnly, true)
  assert.strictEqual(task.noiseFilter, true)
  assert.strictEqual(task.backgroundCleanupMode, 'light')
  assert.strictEqual(task.backgroundCleanupLabel, '浅色背景')
  assert(task.materials.every((item) => ['S02', 'S13'].includes(item.code)))
  assert(task.colorCount <= 2)
}

{
  const pixels = [
    [238, 146, 124],
    [120, 120, 120],
    [41, 42, 43],
    [238, 146, 124]
  ]
  const palette = ['S02', 'S07', 'S13'].map((code) => getPaletteById('artkal').colors.find((color) => color.code === code))
  const grid = mapPixelsToGridWithDithering(pixels, { width: 2, height: 2 }, palette)
  assert.strictEqual(grid.length, 4)
  assert(grid.every((cell) => cell.empty || palette.some((color) => color.code === cell.code)))
}

{
  const pixels = [
    [238, 146, 124],
    [41, 42, 43],
    [238, 146, 124],
    [41, 42, 43]
  ]
  const task = buildPatternTask({
    imagePath: 'local.png',
    paletteId: 'artkal',
    colorLimit: 2,
    contentPreset: 'normal',
    dithering: true
  }, { width: 2, height: 2 }, pixels)
  const packed = packTask(task)
  const unpacked = unpackTask(packed)
  assert.strictEqual(unpacked.grid.length, 4)
  assert.strictEqual(unpacked.paletteId, 'artkal')
  unpacked.grid.forEach((cell) => {
    if (!cell.code) return
    const color = getPaletteById('artkal').colors.find((item) => item.code === cell.code)
    assert(color)
    assert.strictEqual(cell.color, color.hex)
  })
}

{
  const darkPixels = new Array(16).fill([18, 18, 18])
  const warnings = analyzeImageQualityFromPixels(darkPixels, { width: 4, height: 4 })
  assert(warnings.some((item) => item.type === 'too_dark'))
  assert(warnings.some((item) => item.type === 'low_contrast'))
}

console.log('localPatternGenerator tests passed')
