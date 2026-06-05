Component({
  properties: {
    visible: {
      type: Boolean,
      value: false
    },
    announcement: {
      type: Object,
      value: {}
    }
  },
  methods: {
    noop() {},
    close() {
      this.triggerEvent('close', { announcement: this.properties.announcement })
    },
    primaryAction() {
      const item = this.properties.announcement || {}
      this.triggerEvent('close', { announcement: item })
      if (item.buttonUrl) {
        wx.navigateTo({ url: item.buttonUrl })
      }
    }
  }
})
