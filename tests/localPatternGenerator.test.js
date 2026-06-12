const assert = require('assert')
const {
  applyOutlineToGrid,
  calculateAspectFitRect
} = require('../miniprogram/services/localPatternGenerator')
const { markColors } = require('../miniprogram/data/palettes')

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

console.log('localPatternGenerator tests passed')
