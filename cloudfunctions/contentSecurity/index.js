const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const SAFETY_COLLECTION = 'safety_items'

exports.main = async (event = {}) => {
  const type = event.type || ''
  if (type === 'checkText') return checkText(event)
  if (type === 'checkImage') return checkImage(event)
  return {
    success: false,
    errorCode: 'unsupported_type',
    errorMessage: 'Only checkText and checkImage are supported.'
  }
}

async function checkText(event) {
  const content = String(event.content || '').trim()
  if (!content) return buildSafeResult({ type: 'text', skipped: true, reason: 'empty_text' })

  try {
    const result = await callMsgSecCheck(content, event)
    const normalized = normalizeSecurityResult(result)
    if (!normalized.safe) {
      await saveSafetyItem({
        type: 'text',
        source: event.source || '',
        taskId: event.taskId || '',
        riskLevel: normalized.riskLevel,
        reason: normalized.reason,
        contentPreview: content.slice(0, 80),
        rawResult: normalized.rawResult
      })
    }
    return { success: true, data: normalized }
  } catch (error) {
    await saveSafetyItem({
      type: 'text',
      source: event.source || '',
      taskId: event.taskId || '',
      riskLevel: 'medium',
      reason: normalizeErrorReason(error),
      contentPreview: content.slice(0, 80),
      status: 'error'
    })
    return buildSafeResult({ type: 'text', skipped: true, reason: normalizeErrorReason(error) })
  }
}

async function checkImage(event) {
  const fileId = event.fileId || ''
  const mediaUrl = event.mediaUrl || event.url || ''
  if (!fileId && !mediaUrl) return buildSafeResult({ type: 'image', skipped: true, reason: 'empty_image' })

  try {
    const result = fileId
      ? await callImgSecCheck(fileId)
      : await callMediaCheckAsync(mediaUrl, event)
    const normalized = normalizeSecurityResult(result)
    if (!normalized.safe) {
      await saveSafetyItem({
        type: 'image',
        source: event.source || '',
        taskId: event.taskId || '',
        fileId,
        mediaUrl,
        riskLevel: normalized.riskLevel,
        reason: normalized.reason,
        rawResult: normalized.rawResult
      })
    }
    return { success: true, data: normalized }
  } catch (error) {
    await saveSafetyItem({
      type: 'image',
      source: event.source || '',
      taskId: event.taskId || '',
      fileId,
      mediaUrl,
      riskLevel: 'medium',
      reason: normalizeErrorReason(error),
      status: 'error'
    })
    return buildSafeResult({ type: 'image', skipped: true, reason: normalizeErrorReason(error) })
  }
}

async function callMsgSecCheck(content, event) {
  const context = cloud.getWXContext()
  const basePayload = {
    content,
    version: 2,
    scene: Number(event.scene) || 2
  }
  if (event.openid || context.OPENID) basePayload.openid = event.openid || context.OPENID

  try {
    return await cloud.openapi.security.msgSecCheck(basePayload)
  } catch (error) {
    return cloud.openapi.security.msgSecCheck({ content })
  }
}

async function callImgSecCheck(fileId) {
  const download = await cloud.downloadFile({ fileID: fileId })
  const buffer = download.fileContent
  return cloud.openapi.security.imgSecCheck({
    media: {
      contentType: detectContentType(fileId),
      value: buffer
    }
  })
}

async function callMediaCheckAsync(mediaUrl, event) {
  const context = cloud.getWXContext()
  const payload = {
    mediaUrl,
    mediaType: 2,
    version: 2,
    scene: Number(event.scene) || 2
  }
  if (event.openid || context.OPENID) payload.openid = event.openid || context.OPENID
  return cloud.openapi.security.mediaCheckAsync(payload)
}

function normalizeSecurityResult(result = {}) {
  const body = result.result || result
  const errCode = Number(body.errCode === undefined ? body.errcode : body.errCode)
  const suggest = body.suggest || (body.result && body.result.suggest) || ''
  const label = body.label || (body.result && body.result.label) || ''
  const traceId = body.traceId || body.trace_id || ''

  if (errCode === 0 || Number.isNaN(errCode)) {
    if (!suggest || suggest === 'pass') {
      return {
        safe: true,
        status: 'pass',
        riskLevel: 'none',
        reason: '',
        traceId,
        rawResult: body
      }
    }
    return {
      safe: false,
      status: suggest,
      riskLevel: suggest === 'risky' ? 'high' : 'medium',
      reason: label || suggest,
      traceId,
      rawResult: body
    }
  }

  return {
    safe: false,
    status: 'reject',
    riskLevel: 'high',
    reason: body.errMsg || body.errmsg || `errCode_${errCode}`,
    traceId,
    rawResult: body
  }
}

async function saveSafetyItem(item) {
  const context = cloud.getWXContext()
  const db = cloud.database()
  await ensureCollection(SAFETY_COLLECTION)
  const now = Date.now()
  const id = `safe_${now}_${Math.floor(Math.random() * 10000)}`
  await db.collection(SAFETY_COLLECTION).add({
    data: {
      id,
      openid: context.OPENID || '',
      appid: context.APPID || '',
      type: item.type || '',
      source: item.source || '',
      taskId: item.taskId || '',
      fileId: item.fileId || '',
      mediaUrl: item.mediaUrl || '',
      contentPreview: item.contentPreview || '',
      riskLevel: item.riskLevel || 'medium',
      reason: item.reason || '',
      status: item.status || 'pending',
      rawResult: item.rawResult || null,
      createdAt: now,
      updatedAt: now
    }
  })
  return { ok: true, id }
}

async function ensureCollection(collectionName) {
  const db = cloud.database()
  try {
    await db.createCollection(collectionName)
  } catch (error) {
    if (!isCollectionExists(error)) throw error
  }
}

function buildSafeResult(options = {}) {
  return {
    success: true,
    data: {
      safe: true,
      status: options.skipped ? 'skipped' : 'pass',
      skipped: !!options.skipped,
      riskLevel: 'none',
      reason: options.reason || '',
      type: options.type || ''
    }
  }
}

function detectContentType(fileId) {
  const value = String(fileId || '').toLowerCase()
  if (value.includes('.png')) return 'image/png'
  if (value.includes('.webp')) return 'image/webp'
  return 'image/jpeg'
}

function normalizeErrorReason(error) {
  if (!error) return 'content_security_failed'
  if (error.errCode || error.errcode) return `wx_${error.errCode || error.errcode}`
  if (error.code) return String(error.code)
  const message = error.errMsg || error.message || String(error)
  return message.slice(0, 120)
}

function isCollectionExists(error) {
  const message = String((error && (error.message || error.errMsg)) || '')
  const code = error && (error.code || error.errCode)
  return code === -501001 || /exist|already/i.test(message)
}
