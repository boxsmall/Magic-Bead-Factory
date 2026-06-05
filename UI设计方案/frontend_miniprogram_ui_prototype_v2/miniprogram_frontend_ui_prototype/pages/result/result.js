Page({
  data: {
    activeTab: 'pattern',
    grid: [],
    materials: [
      { code: 'M1', name: '黑棕', hex: '#292522', count: 820 },
      { code: 'A23', name: '肤棕', hex: '#E8D1B0', count: 438 },
      { code: 'G17', name: '灰粉', hex: '#946A63', count: 315 },
      { code: 'A3', name: '奶黄', hex: '#FFF4CD', count: 286 }
    ]
  },
  onLoad() {
    const colors = [
      { color: '#292522', code: 'M1' },
      { color: '#E8D1B0', code: 'A23' },
      { color: '#946A63', code: 'G17' },
      { color: '#FFF4CD', code: 'A3' },
      { color: '#F8D84A', code: 'B4' },
      { color: '#EF9AA8', code: 'P12' }
    ]
    const grid = Array.from({ length: 256 }).map((_, i) => {
      const x = i % 16
      const y = Math.floor(i / 16)
      let idx = Math.abs((x - 8) * (y - 8)) % colors.length
      if (x < 2 || y < 2 || x > 13 || y > 13) idx = 0
      return colors[idx]
    })
    this.setData({ grid })
  },
  switchTab(e) {
    this.setData({ activeTab: e.currentTarget.dataset.tab })
  },
  regenerate() {
    wx.navigateBack()
  },
  exportPNG() {
    wx.showToast({ title: 'PNG 已生成', icon: 'success' })
  },
  exportPDF() {
    wx.showToast({ title: 'PDF 已生成', icon: 'success' })
  }
})
