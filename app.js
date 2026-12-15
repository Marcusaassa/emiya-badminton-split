const cfg = require('./utils/config.js')

App({
  globalData: {
    cloudReady: false,
    cloudError: '',
    user: null
  },

  onLaunch() {
    this.initCloud()
  },

  /* 初始化云开发：微信用户会自动完成登录认证，不用输密码 */
  initCloud() {
    if (!cfg.envId) return
    if (!wx.cloud) {
      this.globalData.cloudError = '当前基础库不支持云开发'
      return
    }
    try {
      wx.cloud.init({ env: cfg.envId, traceUser: true })
      this.globalData.cloudReady = true
    } catch (e) {
      this.globalData.cloudError = (e && e.message) || '云开发初始化失败'
    }
  }
})
