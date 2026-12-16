// 内部版本号：每次上传新版本时同步改这里（与上传版本号一致）
// 线上版优先显示微信后台的正式版本号，开发版/体验版显示这个
const APP_VERSION = '7.8'

function displayVersion() {
  try {
    const info = wx.getAccountInfoSync()
    const mp = info && info.miniProgram
    if (mp && mp.version) return mp.version
  } catch (e) {}
  return APP_VERSION
}

module.exports = { APP_VERSION, displayVersion }
