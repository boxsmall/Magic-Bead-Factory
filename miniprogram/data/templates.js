const { markColors, defaultPalette } = require('./palettes')

const templateCategories = [
  { key: 'starter', name: '入门' },
  { key: 'avatar', name: '头像' },
  { key: 'pet', name: '宠物' },
  { key: 'anime', name: '动漫风' },
  { key: 'festival', name: '节日' },
  { key: 'charm', name: '挂件' },
  { key: 'coaster', name: '杯垫' }
]

const templates = [
  createTemplate({
    id: 'starter-smile-16',
    title: '入门笑脸',
    category: 'starter',
    pattern: [
      '................',
      '................',
      '....YYYYYYYY....',
      '..YYYYYYYYYYYY..',
      '.YYYYYYYYYYYYYY.',
      '.YYYKKYYYYKKYYY.',
      'YYYYKKYYYYKKYYYY',
      'YYYYYYYYYYYYYYYY',
      'YYYYYYYYYYYYYYYY',
      'YYYKKYYYYKKKYYYY',
      '.YYYKKKKKKKYYYY.',
      '.YYYYKKKKKYYYYY.',
      '..YYYYYYYYYYYY..',
      '....YYYYYYYY....',
      '................',
      '................'
    ],
    map: { Y: 'P7', K: 'P18' }
  }),
  createTemplate({
    id: 'festival-heart-16',
    title: '节日爱心',
    category: 'festival',
    pattern: [
      '................',
      '....RR....RR....',
      '..RRRRRRRRRRRR..',
      '.RRRRRRRRRRRRRR.',
      '.RRRRRRRRRRRRRR.',
      'RRRRRRRRRRRRRRRR',
      'RRRRRRRRRRRRRRRR',
      '.RRRRRRRRRRRRRR.',
      '..RRRRRRRRRRRR..',
      '...RRRRRRRRRR...',
      '....RRRRRRRR....',
      '.....RRRRRR.....',
      '......RRRR......',
      '.......RR.......',
      '................',
      '................'
    ],
    map: { R: 'P15' }
  }),
  createTemplate({
    id: 'pet-cat-16',
    title: '小猫头像',
    category: 'pet',
    pattern: [
      '...K........K...',
      '..KKK......KKK..',
      '.KWWK......KWWK.',
      '.KWWKKKKKKKKWWK.',
      'KWWWWWWWWWWWWWWK',
      'KWWKKWWWWWWKKWWK',
      'KWWKKWWWWWWKKWWK',
      'KWWWWWWPWWWWWWWK',
      'KWWWWKPPKWWWWWWK',
      'KWWWWWWWWWWWWWWK',
      '.KWWKWWWWWWKWWK.',
      '.KWWWKKKKKKWWWK.',
      '..KWWWWWWWWWWK..',
      '...KKWWWWWWKK...',
      '.....KKKKKK.....',
      '................'
    ],
    map: { K: 'P18', W: 'P1', P: 'P11' }
  }),
  createTemplate({
    id: 'coaster-flower-16',
    title: '花朵杯垫',
    category: 'coaster',
    pattern: [
      '................',
      '......GGGG......',
      '.....GGGGGG.....',
      '....PPGGGGPP....',
      '...PPPPYYPPPP...',
      '..PPPPYYYYPPPP..',
      '..GGYYYYYYYYGG..',
      '..GGYYYYYYYYGG..',
      '..GGYYYYYYYYGG..',
      '..GGYYYYYYYYGG..',
      '..PPPPYYYYPPPP..',
      '...PPPPYYPPPP...',
      '....PPGGGGPP....',
      '.....GGGGGG.....',
      '......GGGG......',
      '................'
    ],
    map: { G: 'B7', P: 'P12', Y: 'P7' }
  })
]

function createTemplate(config) {
  const grid = patternToGrid(config.pattern, config.map)
  const materials = buildMaterialStats(grid)
  return {
    id: config.id,
    title: config.title,
    category: config.category,
    previewImage: '',
    patternSize: '16×16',
    gridSize: 16,
    paletteId: defaultPalette.id,
    paletteName: defaultPalette.displayName,
    colorCount: materials.length,
    beadCount: grid.filter((cell) => cell.code).length,
    materials,
    grid,
    createdAt: 1781500000000,
    updatedAt: 1781500000000,
    status: 'published'
  }
}

function patternToGrid(lines, charMap) {
  return lines.join('').split('').map((char) => {
    const code = charMap[char] || ''
    if (!code) return { code: '', color: 'transparent', empty: true }
    const color = findColor(code)
    return {
      code,
      color: color ? color.hex : '#FFFFFF'
    }
  })
}

function buildMaterialStats(grid) {
  const countMap = {}
  grid.forEach((cell) => {
    if (!cell || !cell.code) return
    countMap[cell.code] = (countMap[cell.code] || 0) + 1
  })
  return Object.keys(countMap).map((code) => {
    const color = findColor(code) || { code, name: code, hex: '#000000' }
    return {
      code,
      name: color.name,
      hex: color.hex,
      count: countMap[code]
    }
  }).sort((a, b) => b.count - a.count)
}

function findColor(code) {
  return markColors.find((item) => item.code === code)
}

function createTemplateTask(template) {
  const now = Date.now()
  return {
    ...template,
    taskId: `template_${template.id}_${now}`,
    status: 'success',
    originImage: '',
    imageId: '',
    imageUrl: '',
    uploadMode: 'template',
    sourceType: 'template',
    editable: true,
    edited: false,
    editVersion: 0,
    previewOptions: {
      showGrid: true,
      showCodes: true,
      showRuler: true
    },
    palette: template.paletteName,
    colorLimit: template.colorCount,
    colorLimitLabel: `${template.colorCount} 色`,
    photoMode: false,
    photoModeLabel: '模板图',
    outline: 'none',
    source: 'template',
    sourceTemplateId: template.id,
    createdAt: now,
    updatedAt: now,
    grid: template.grid.map((cell) => ({ ...cell })),
    materials: template.materials.map((item) => ({ ...item }))
  }
}

module.exports = {
  templateCategories,
  templates,
  createTemplateTask
}
