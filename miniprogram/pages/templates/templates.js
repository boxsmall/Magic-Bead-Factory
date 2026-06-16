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
  onLoad() {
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
    const id = e.currentTarget.dataset.id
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
  }
})
