const { markColors } = require('../data/palettes')

const TASK_INDEX_KEY = 'generation_task_index'
const TASK_ITEM_PREFIX = 'generation_task_'
const LEGACY_TASK_STORAGE_KEY = 'mock_generation_tasks'

function getGenerationTask(taskId) {
  const id = String(taskId || '')
  if (!id || id.startsWith('mock_') || id.startsWith('cloud_')) {
    return null
  }

  const memoryTask = getMemoryTask(id)
  if (memoryTask) return memoryTask

  const packed = wx.getStorageSync(`${TASK_ITEM_PREFIX}${id}`)
  if (packed) return unpackTask(packed)

  const legacyTasks = wx.getStorageSync(LEGACY_TASK_STORAGE_KEY) || {}
  return legacyTasks[id] || null
}

function saveGenerationTask(task) {
  if (!task || !task.taskId) return task

  saveMemoryTask(task)
  savePackedTask(task)
  return task
}

function saveMemoryTask(task) {
  const app = getApp()
  app.globalData = app.globalData || {}
  app.globalData.generationTasks = app.globalData.generationTasks || {}
  app.globalData.generationTasks[task.taskId] = task
}

function getMemoryTask(taskId) {
  const app = getApp()
  const tasks = app.globalData && app.globalData.generationTasks
  return tasks ? tasks[taskId] : null
}

function savePackedTask(task) {
  const packed = packTask(task)
  wx.setStorageSync(`${TASK_ITEM_PREFIX}${task.taskId}`, packed)

  const index = wx.getStorageSync(TASK_INDEX_KEY) || []
  const nextIndex = [
    {
      taskId: task.taskId,
      patternSize: task.patternSize,
      beadCount: task.beadCount,
      colorCount: task.colorCount,
      createdAt: task.createdAt
    }
  ].concat(index.filter((item) => item.taskId !== task.taskId)).slice(0, 30)

  wx.setStorageSync(TASK_INDEX_KEY, nextIndex)
}

function packTask(task) {
  return {
    ...task,
    gridCodes: task.grid.map((cell) => (cell && cell.code ? cell.code : '')).join(','),
    grid: undefined
  }
}

function unpackTask(task) {
  const codeMap = buildColorCodeMap()
  const gridSize = Number(task.gridSize) || 0
  const expectedLength = gridSize > 0 ? gridSize * gridSize : 0
  const gridCodes = String(task.gridCodes || '').split(',')
  const normalizedCodes = expectedLength
    ? gridCodes.concat(new Array(Math.max(0, expectedLength - gridCodes.length)).fill('')).slice(0, expectedLength)
    : gridCodes
  return {
    ...task,
    grid: normalizedCodes.map((code) => {
      if (!code) {
        return {
          code: '',
          color: 'transparent',
          empty: true
        }
      }
      const color = codeMap[code]
      return {
        code,
        color: color ? color.hex : '#FFFFFF'
      }
    })
  }
}

function buildColorCodeMap() {
  return markColors.reduce((map, color) => {
    map[color.code] = color
    return map
  }, {})
}

module.exports = {
  getGenerationTask,
  saveGenerationTask,
  packTask,
  unpackTask
}
