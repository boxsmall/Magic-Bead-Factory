const cloud = require('wx-server-sdk')
const { Readable } = require('stream')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const ENDPOINT = 'imageseg.cn-shanghai.aliyuncs.com'

exports.main = async (event) => {
  if (!event || event.type !== 'segmentImage') {
    return {
      success: false,
      errorCode: 'unsupported_type',
      errorMessage: 'Only segmentImage is supported.'
    }
  }

  const imageRef = event.fileId || event.imageUrl || ''
  if (!imageRef) {
    return {
      success: false,
      errorCode: 'image_required',
      errorMessage: 'imageUrl or fileId is required.'
    }
  }

  if (!getAccessKeyId() || !getAccessKeySecret()) {
    return {
      success: true,
      data: {
        status: 'skipped',
        reason: 'aliyun_not_configured',
        originalImageUrl: imageRef,
        cutoutImageUrl: imageRef
      }
    }
  }

  try {
    const cutoutImageUrl = await segmentCommonImage(imageRef)
    return {
      success: true,
      data: {
        status: 'success',
        reason: '',
        originalImageUrl: imageRef,
        cutoutImageUrl
      }
    }
  } catch (error) {
    return {
      success: true,
      data: {
        status: 'skipped',
        reason: normalizeErrorReason(error),
        originalImageUrl: imageRef,
        cutoutImageUrl: imageRef
      }
    }
  }
}

async function segmentCommonImage(imageRef) {
  const ImagesegClient = require('@alicloud/imageseg20191230')
  const OpenapiClient = require('@alicloud/openapi-client')
  const TeaUtil = require('@alicloud/tea-util')
  const client = createClient(ImagesegClient, OpenapiClient)
  const runtime = new TeaUtil.RuntimeOptions({})

  if (String(imageRef).startsWith('cloud://')) {
    const download = await cloud.downloadFile({ fileID: imageRef })
    const stream = Readable.from(download.fileContent)
    const request = new ImagesegClient.SegmentCommonImageAdvanceRequest({
      imageURLObject: stream,
      returnForm: 'crop'
    })
    const response = await client.segmentCommonImageAdvance(request, runtime)
    return extractImageUrl(response)
  }

  const request = new ImagesegClient.SegmentCommonImageRequest({
    imageURL: imageRef,
    returnForm: 'crop'
  })
  const response = await client.segmentCommonImageWithOptions(request, runtime)
  return extractImageUrl(response)
}

function createClient(ImagesegClient, OpenapiClient) {
  const config = new OpenapiClient.Config({
    accessKeyId: getAccessKeyId(),
    accessKeySecret: getAccessKeySecret()
  })
  config.endpoint = ENDPOINT
  config.regionId = 'cn-shanghai'
  return new ImagesegClient.default(config)
}

function extractImageUrl(response) {
  const imageURL = response &&
    response.body &&
    response.body.data &&
    response.body.data.imageURL

  if (!imageURL) {
    throw new Error('aliyun_empty_image_url')
  }

  return imageURL
}

function getAccessKeyId() {
  return process.env.ALIBABA_CLOUD_ACCESS_KEY_ID || process.env.ALIYUN_ACCESS_KEY_ID
}

function getAccessKeySecret() {
  return process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET || process.env.ALIYUN_ACCESS_KEY_SECRET
}

function normalizeErrorReason(error) {
  if (error && error.code === 'MODULE_NOT_FOUND') return 'aliyun_sdk_missing'
  if (error && error.data && error.data.Code) return `aliyun_${error.data.Code}`
  if (error && error.code) return `aliyun_${error.code}`
  return 'aliyun_segment_failed'
}
