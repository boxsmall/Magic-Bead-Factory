const { templateCategories, templates, createTemplateTask } = require('../../data/templates')
const { saveGenerationTask } = require('../../services/generationStore')
const { trackEvent } = require('../../services/experience')

Page({
  data: {
    categories: [{ key: 'all', name: '全部' }].concat(templateCategories),
    activeCategory: 'all',
    templates: [],
    filteredTemplates: []
  },
  noop() {},
  onLoad(options = {}) {
    const viewTemplates = templates.map((item) => ({
      ...item,
      previewGrid: item.grid.map((cell, index) => ({
        index,
        background: cell && cell.code ? cell.color : 'rgba(255,255,255,.42)'
      }))
    }))
    this.setData({
      templates: viewTemplates,
      filteredTemplates: viewTemplates
    })
    trackEvent('template_list_loaded', {
      detail: { count: viewTemplates.length }
    })
    if (options.templateId) {
      setTimeout(() => this.openTemplateById(options.templateId), 100)
    }
  },
  selectCategory(e) {
    const key = e.currentTarget.dataset.key || 'all'
    const filteredTemplates = key === 'all'
      ? this.data.templates
      : this.data.templates.filter((item) => item.category === key)
    this.setData({
      activeCategory: key,
      filteredTemplates
    })
  },
  openTemplate(e) {
    this.openTemplateById(e.currentTarget.dataset.id)
  },
  openTemplateById(id) {
    const template = templates.find((item) => item.id === id)
    if (!template) return

    const task = createTemplateTask(template)
    saveGenerationTask(task)
    const app = getApp()
    app.globalData.currentDraft = {
      imagePath: '',
      palette: task.palette,
      paletteId: task.paletteId,
      size: task.patternSize,
      colorLimit: task.colorCount,
      photoMode: false,
      photoModeLabel: '模板图',
      source: 'template',
      sourceTemplateId: template.id
    }
    trackEvent('template_opened', {
      taskId: task.taskId,
      detail: { templateId: template.id, category: template.category }
    })
    wx.navigateTo({
      url: `/pages/result/result?taskId=${task.taskId}`
    })
  },
  onShareAppMessage(e) {
    const templateId = e.target && e.target.dataset && e.target.dataset.id
    const template = templates.find((item) => item.id === templateId)
    trackEvent('share_started', {
      detail: { source: 'templates', templateId: templateId || '' }
    })
    return {
      title: template ? `${template.title} · 拼豆模板图` : '神奇拼豆工厂模板图',
      path: template ? `/pages/templates/templates?templateId=${template.id}` : '/pages/templates/templates'
    }
  }
})
