Page({
  data: {
    beads: Array.from({ length: 9 }),
    recentPatterns: [
      { id: 1, icon: '🐱', title: '猫咪头像', size: '50×50', colors: 24, palette: 'Mard' },
      { id: 2, icon: '🧸', title: '玩偶挂件', size: '32×32', colors: 18, palette: 'Mard' }
    ]
  },
  showComingSoon() {
    wx.showToast({
      title: '功能开发中',
      icon: 'none'
    })
  }
})
