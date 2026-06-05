const assert = require('assert')
const { calculateAspectFitRect } = require('../miniprogram/services/localPatternGenerator')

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

console.log('localPatternGenerator aspect-fit tests passed')
