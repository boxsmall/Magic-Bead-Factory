const { packTask, unpackTask } = require('./generationStore')
const { ensureCloudDatabaseCollections } = require('./cloudSetup')
const { getLocalUserProfile } = require('./userAccount')

const TASK_COLLECTION = 'generation_tasks'
const PATTERN_COLLECTION = 'user_patterns'

function isCloudReady() {
  const app = getApp()
  return !!(app.globalData && app.globalData.env && wx.cloud && wx.cloud.database)
}

function getDb() {
  if (!isCloudReady()) return null

  try {
    return wx.cloud.database()
  } catch (error) {
    return null
  }
}

async function saveCloudGenerationTask(task) {
  if (!task || !task.taskId) return createSkippedResult()

  const packed = packTask(task)
  const userProfile = getLocalUserProfile()
  return upsertByKey(TASK_COLLECTION, 'taskId', {
    userId: userProfile.userId,
    openid: userProfile.openid || '',
    taskId: packed.taskId,
    status: packed.status,
    originImage: packed.originImage,
    imageId: packed.imageId,
    imageUrl: packed.imageUrl,
    uploadMode: packed.uploadMode,
    sourceType: packed.sourceType || packed.source || '',
    editable: packed.editable === true,
    edited: packed.edited === true,
    editVersion: packed.editVersion || 0,
    previewOptions: packed.previewOptions || null,
    palette: packed.palette,
    paletteId: packed.paletteId,
    brandId: packed.brandId,
    brandName: packed.brandName,
    patternSize: packed.patternSize,
    beadCount: packed.beadCount,
    colorCount: packed.colorCount,
    colorLimit: packed.colorLimit,
    colorLimitLabel: packed.colorLimitLabel,
    photoMode: packed.photoMode,
    photoModeLabel: packed.photoModeLabel,
    contentPreset: packed.contentPreset,
    contentPresetLabel: packed.contentPresetLabel,
    dithering: packed.dithering === true,
    ditheringLabel: packed.ditheringLabel,
    noiseFilter: packed.noiseFilter === true,
    noiseFilterLabel: packed.noiseFilterLabel,
    backgroundCleanupMode: packed.backgroundCleanupMode || 'off',
    backgroundCleanupLabel: packed.backgroundCleanupLabel || '',
    useInventoryOnly: packed.useInventoryOnly === true,
    availableColorCodes: packed.availableColorCodes || [],
    excludedColorCodes: packed.excludedColorCodes || [],
    qualityWarnings: packed.qualityWarnings || [],
    exportConfig: packed.exportConfig || null,
    outline: packed.outline,
    inputImageMeta: packed.inputImageMeta || null,
    gridSize: packed.gridSize,
    gridCodes: packed.gridCodes,
    materials: packed.materials,
    createdAt: packed.createdAt,
    updatedAt: Date.now()
  })
}

async function getCloudGenerationTask(taskId) {
  const id = String(taskId || '')
  const db = getDb()
  if (!id || !db) return null

  try {
    const res = await db.collection(TASK_COLLECTION).where({ taskId: id }).limit(1).get()
    const data = res.data && res.data[0]
    return data ? unpackTask(data) : null
  } catch (error) {
    console.warn('getCloudGenerationTask failed:', error)
    return null
  }
}

async function saveCloudPattern(pattern) {
  if (!pattern || !pattern.taskId) return createSkippedResult()

  const userProfile = getLocalUserProfile()
  return upsertByKey(PATTERN_COLLECTION, 'taskId', {
    userId: userProfile.userId,
    openid: userProfile.openid || '',
    patternId: String(pattern.id || pattern.taskId),
    taskId: pattern.taskId,
    title: pattern.title,
    imagePath: pattern.imagePath,
    size: pattern.size,
    colors: pattern.colors,
    colorLimit: pattern.colorLimit,
    photoMode: pattern.photoMode,
    photoModeLabel: pattern.photoModeLabel,
    contentPreset: pattern.contentPreset,
    contentPresetLabel: pattern.contentPresetLabel,
    dithering: pattern.dithering === true,
    noiseFilter: pattern.noiseFilter === true,
    noiseFilterLabel: pattern.noiseFilterLabel,
    backgroundCleanupMode: pattern.backgroundCleanupMode || 'off',
    backgroundCleanupLabel: pattern.backgroundCleanupLabel || '',
    useInventoryOnly: pattern.useInventoryOnly === true,
    paletteId: pattern.paletteId,
    brandId: pattern.brandId,
    brandName: pattern.brandName,
    excludedColorCodes: pattern.excludedColorCodes || [],
    beadCount: pattern.beadCount,
    palette: pattern.palette,
    date: pattern.date,
    createdAt: pattern.createdAt || Date.now(),
    updatedAt: Date.now()
  })
}

async function deleteCloudPattern(taskId) {
  const id = String(taskId || '')
  const db = getDb()
  if (!id || !db) return createSkippedResult()

  try {
    await ensureCloudDatabaseCollections()
    const res = await db.collection(PATTERN_COLLECTION).where({ taskId: id }).limit(1).get()
    const doc = res.data && res.data[0]
    if (!doc || !doc._id) return { ok: true, skipped: false, deleted: false }

    await db.collection(PATTERN_COLLECTION).doc(doc._id).remove()
    return { ok: true, skipped: false, deleted: true }
  } catch (error) {
    console.warn('deleteCloudPattern failed:', error)
    return { ok: false, skipped: false, error }
  }
}

async function fetchCloudPatterns() {
  const db = getDb()
  if (!db) {
    return { ok: false, skipped: true, patterns: [] }
  }

  try {
    await ensureCloudDatabaseCollections()
    const res = await db.collection(PATTERN_COLLECTION)
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get()

    return {
      ok: true,
      skipped: false,
      patterns: (res.data || []).map(normalizeCloudPattern)
    }
  } catch (error) {
    console.warn('fetchCloudPatterns failed:', error)
    return { ok: false, skipped: false, patterns: [], error }
  }
}

async function upsertByKey(collectionName, key, data) {
  const db = getDb()
  if (!db) return createSkippedResult()

  try {
    await ensureCloudDatabaseCollections()
    const query = {}
    query[key] = data[key]
    const existing = await db.collection(collectionName).where(query).limit(1).get()
    const doc = existing.data && existing.data[0]

    if (doc && doc._id) {
      await db.collection(collectionName).doc(doc._id).update({ data })
    } else {
      await db.collection(collectionName).add({ data })
    }

    return { ok: true, skipped: false }
  } catch (error) {
    console.warn(`${collectionName} cloud upsert failed:`, error)
    return { ok: false, skipped: false, error }
  }
}

function normalizeCloudPattern(item) {
  return {
    id: item.patternId || item._id || item.taskId,
    icon: '🧩',
    title: item.title || '神奇拼豆图纸',
    taskId: item.taskId,
    imagePath: item.imagePath || '',
    size: item.size || '',
    colors: item.colors || 0,
    colorLimit: item.colorLimit || item.colors || 0,
    photoMode: item.photoMode === true,
    photoModeLabel: item.photoModeLabel || (item.photoMode ? '人像/照片' : '普通图片'),
    contentPreset: item.contentPreset || '',
    contentPresetLabel: item.contentPresetLabel || '',
    dithering: item.dithering === true,
    noiseFilter: item.noiseFilter === true,
    noiseFilterLabel: item.noiseFilterLabel || '',
    backgroundCleanupMode: item.backgroundCleanupMode || 'off',
    backgroundCleanupLabel: item.backgroundCleanupLabel || '',
    useInventoryOnly: item.useInventoryOnly === true,
    paletteId: item.paletteId || item.brandId || '',
    brandId: item.brandId || item.paletteId || '',
    brandName: item.brandName || '',
    excludedColorCodes: item.excludedColorCodes || [],
    beadCount: item.beadCount || 0,
    palette: item.palette || 'Mard 244 色',
    date: item.date || '',
    source: 'cloud',
    createdAt: item.createdAt || 0
  }
}

function createSkippedResult() {
  return { ok: false, skipped: true }
}

module.exports = {
  saveCloudGenerationTask,
  getCloudGenerationTask,
  saveCloudPattern,
  deleteCloudPattern,
  fetchCloudPatterns
}
