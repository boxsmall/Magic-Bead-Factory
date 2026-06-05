const { markColors } = require('./markColors')

const defaultPalette = {
  id: 'mark_v2_244',
  brandCode: 'mark',
  sourceBrandName: 'Mark',
  displayName: 'Mard 参考色卡',
  paletteName: 'Mark 全色系色卡',
  colorCount: markColors.length,
  sourceType: 'user_uploaded',
  sourceFile: 'mark_palette_backend_import_v2_244_colors.json',
  licenseNote: '用户上传整理的参考色卡，产品内不宣称官方授权。'
}

module.exports = {
  defaultPalette,
  markColors
}
