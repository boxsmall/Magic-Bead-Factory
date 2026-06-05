const { ensureCloudDatabaseCollections } = require('./cloudSetup')

const LOCAL_USER_KEY = 'local_user_profile'
const USER_COLLECTION = 'user_profiles'

function getLocalUserProfile() {
  const stored = wx.getStorageSync(LOCAL_USER_KEY)
  if (stored && stored.userId) {
    return normalizeProfile(stored)
  }

  const profile = {
    userId: `local_user_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
    openid: '',
    memberLevel: 'free',
    status: 'active',
    profileStatus: 'anonymous',
    nickname: '',
    avatarUrl: '',
    avatarFileId: '',
    generationCount: 0,
    savedCount: 0,
    createdAt: Date.now(),
    updatedAt: Date.now()
  }
  wx.setStorageSync(LOCAL_USER_KEY, profile)
  return profile
}

function saveLocalUserProfile(profile) {
  const next = {
    ...getLocalUserProfile(),
    ...profile,
    updatedAt: Date.now()
  }
  wx.setStorageSync(LOCAL_USER_KEY, next)
  return next
}

async function ensureUserProfile() {
  const localProfile = getLocalUserProfile()
  const context = await fetchCloudUserContext()
  let profile = context.openid
    ? saveLocalUserProfile({
      openid: context.openid,
      appid: context.appid || '',
      unionid: context.unionid || ''
    })
    : localProfile

  const remoteProfile = await fetchCloudUserProfile(profile)
  if (remoteProfile) {
    profile = saveLocalUserProfile(mergeRemoteProfile(profile, remoteProfile))
  }

  await syncUserProfile(profile, { touchLogin: true, existingProfile: remoteProfile })
  return profile
}

async function recordGenerationUsage(task) {
  const profile = getLocalUserProfile()
  const next = saveLocalUserProfile({
    generationCount: (Number(profile.generationCount) || 0) + 1,
    lastTaskId: task && task.taskId,
    lastGeneratedAt: Date.now()
  })
  await syncUserProfile(next)
  return next
}

async function recordSavedPattern() {
  const profile = getLocalUserProfile()
  const next = saveLocalUserProfile({
    savedCount: (Number(profile.savedCount) || 0) + 1,
    lastSavedAt: Date.now()
  })
  await syncUserProfile(next)
  return next
}

async function updateUserPublicProfile(data = {}) {
  const nickname = String(data.nickname || '').trim().slice(0, 24)
  const next = saveLocalUserProfile({
    nickname,
    avatarUrl: data.avatarUrl || data.avatarFileId || getLocalUserProfile().avatarUrl || '',
    avatarFileId: data.avatarFileId || getLocalUserProfile().avatarFileId || '',
    profileStatus: (nickname || data.avatarUrl || data.avatarFileId || getLocalUserProfile().avatarUrl) ? 'profiled' : 'anonymous'
  })
  await syncUserProfile(next)
  return next
}

async function uploadUserAvatar(tempFilePath) {
  if (!tempFilePath) throw new Error('avatar_path_required')
  if (!wx.cloud || !wx.cloud.uploadFile) {
    return {
      avatarUrl: tempFilePath,
      avatarFileId: ''
    }
  }

  const profile = await ensureUserProfile()
  const safeUserId = String(profile.openid || profile.userId || 'local_user').replace(/[^\w-]/g, '')
  const ext = String(tempFilePath).toLowerCase().includes('.png') ? 'png' : 'jpg'
  const cloudPath = `user_avatars/${safeUserId}_${Date.now()}.${ext}`
  const res = await wx.cloud.uploadFile({
    cloudPath,
    filePath: tempFilePath
  })
  return {
    avatarUrl: res.fileID || tempFilePath,
    avatarFileId: res.fileID || ''
  }
}

async function assertUserCanGenerate() {
  const profile = await ensureUserProfile()
  if (profile.status === 'blocked') {
    return {
      ok: false,
      profile,
      message: profile.blockReason || '当前账号暂不可生成图纸'
    }
  }
  return { ok: true, profile }
}

function getUsageSummary() {
  const profile = getLocalUserProfile()
  return {
    ...profile,
    displayUserId: formatUserId(profile),
    memberLabel: profile.memberLevel === 'pro' ? '会员版' : '免费版',
    statusLabel: profile.status === 'blocked' ? '已封禁' : '正常',
    profileStatusLabel: profile.profileStatus === 'profiled' ? '已完善' : '未完善'
  }
}

async function fetchCloudUserContext() {
  if (!wx.cloud || !wx.cloud.callFunction) {
    return {}
  }

  return new Promise((resolve) => {
    wx.cloud.callFunction({
      name: 'beadProcessor',
      data: { type: 'getUserContext' },
      success: (res) => {
        const data = res.result && res.result.data
        resolve(data || {})
      },
      fail: () => resolve({})
    })
  })
}

async function fetchCloudUserProfile(profile) {
  if (!wx.cloud || !wx.cloud.database) {
    return null
  }

  try {
    await ensureCloudDatabaseCollections()
    const db = wx.cloud.database()
    const keys = []
    if (profile.openid) keys.push({ openid: profile.openid })
    if (profile.userId) keys.push({ userId: profile.userId })

    for (const key of keys) {
      const res = await db.collection(USER_COLLECTION).where(key).limit(1).get()
      if (res.data && res.data[0]) return res.data[0]
    }
  } catch (error) {
    console.warn('fetchCloudUserProfile failed:', error)
  }
  return null
}

async function syncUserProfile(profile, options = {}) {
  if (!wx.cloud || !wx.cloud.database) {
    return { ok: false, skipped: true }
  }

  try {
    await ensureCloudDatabaseCollections()
    const db = wx.cloud.database()
    const key = profile.openid ? { openid: profile.openid } : { userId: profile.userId }
    const doc = options.existingProfile || ((await db.collection(USER_COLLECTION).where(key).limit(1).get()).data || [])[0]
    const data = buildClientProfileData(profile, options)

    if (doc && doc._id) {
      await db.collection(USER_COLLECTION).doc(doc._id).update({ data })
    } else {
      await db.collection(USER_COLLECTION).add({
        data: {
          ...data,
          memberLevel: profile.memberLevel || 'free',
          status: profile.status || 'active',
          adminRemark: profile.adminRemark || '',
          memberExpireAt: profile.memberExpireAt || 0,
          createdAt: profile.createdAt || Date.now()
        }
      })
    }
    return { ok: true }
  } catch (error) {
    console.warn('syncUserProfile failed:', error)
    return { ok: false, error }
  }
}

function buildClientProfileData(profile, options = {}) {
  const now = Date.now()
  const data = {
    userId: profile.userId,
    openid: profile.openid || '',
    appid: profile.appid || '',
    unionid: profile.unionid || '',
    nickname: String(profile.nickname || '').trim().slice(0, 24),
    avatarUrl: profile.avatarUrl || profile.avatarFileId || '',
    avatarFileId: profile.avatarFileId || '',
    profileStatus: profile.profileStatus || ((profile.nickname || profile.avatarUrl || profile.avatarFileId) ? 'profiled' : 'anonymous'),
    generationCount: Number(profile.generationCount) || 0,
    savedCount: Number(profile.savedCount) || 0,
    lastTaskId: profile.lastTaskId || '',
    lastGeneratedAt: profile.lastGeneratedAt || 0,
    lastSavedAt: profile.lastSavedAt || 0,
    updatedAt: now
  }
  if (options.touchLogin) data.lastLoginAt = now
  return data
}

function normalizeProfile(profile) {
  return {
    ...profile,
    memberLevel: profile.memberLevel || 'free',
    status: profile.status || 'active',
    profileStatus: profile.profileStatus || ((profile.nickname || profile.avatarUrl || profile.avatarFileId) ? 'profiled' : 'anonymous'),
    nickname: profile.nickname || '',
    avatarUrl: profile.avatarUrl || profile.avatarFileId || '',
    avatarFileId: profile.avatarFileId || '',
    generationCount: Number(profile.generationCount) || 0,
    savedCount: Number(profile.savedCount) || 0
  }
}

function mergeRemoteProfile(localProfile, remoteProfile) {
  const merged = {
    ...localProfile,
    ...remoteProfile,
    userId: remoteProfile.userId || localProfile.userId,
    openid: remoteProfile.openid || localProfile.openid || '',
    appid: remoteProfile.appid || localProfile.appid || '',
    unionid: remoteProfile.unionid || localProfile.unionid || '',
    generationCount: Math.max(Number(localProfile.generationCount) || 0, Number(remoteProfile.generationCount) || 0),
    savedCount: Math.max(Number(localProfile.savedCount) || 0, Number(remoteProfile.savedCount) || 0)
  }
  return normalizeProfile(merged)
}

function formatUserId(profile) {
  if (profile.openid) {
    return `wx_${profile.openid.slice(-8)}`
  }
  return String(profile.userId || '').slice(-12)
}

module.exports = {
  assertUserCanGenerate,
  ensureUserProfile,
  getLocalUserProfile,
  getUsageSummary,
  recordGenerationUsage,
  recordSavedPattern,
  updateUserPublicProfile,
  uploadUserAvatar
}
