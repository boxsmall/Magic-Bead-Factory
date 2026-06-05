// app.js
const { ensureCloudDatabaseCollections } = require('./services/cloudSetup')
const { ensureUserProfile } = require('./services/userAccount')
const { flushExperienceQueue } = require('./services/experience')

App({
  onLaunch: function () {
    this.globalData = {
      env: "cloudbase-d1gz0uew1b1c921b3",
    };
    if (!wx.cloud) {
      console.error("请使用 2.2.3 或以上的基础库以使用云能力");
    } else {
      wx.cloud.init({
        env: this.globalData.env,
        traceUser: true,
      });
      ensureCloudDatabaseCollections();
      ensureUserProfile();
      flushExperienceQueue();
    }
  },
});
