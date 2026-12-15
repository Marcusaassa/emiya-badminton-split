/**
 * CloudBase 客户端（微信小程序版）
 *
 * wx.cloud.init 之后，微信用户会自动完成登录认证——
 * 打开小程序就是"他本人"，不用输账号密码。
 *
 * 所有请求都带这个身份，数据库那边用 auth.uid() 就能区分是谁的数据。
 */

const cfg = require('./config.js')

let client = null
let inited = false

function ready() {
  return !!(cfg.envId && wx.cloud)
}

function getClient() {
  if (client) return client
  const sdk = require('@cloudbase/wx-cloud-client-sdk')
  const init = sdk.init || (sdk.default && sdk.default.init)
  if (typeof init !== 'function') throw new Error('SDK 里没有 init 方法')
  /* 关键：必须把 envId 传进去，否则 SDK 不知道连哪个环境 */
  client = init(wx.cloud, { envId: cfg.envId })
  inited = true
  return client
}

function rdb() {
  return getClient().rdb()
}

/** 当前登录用户的标识（脱敏展示用） */
function currentUser() {
  try {
    const c = wx.cloud
    if (c && typeof c.getOpenDataContext === 'function') {
      // 占位：真正的 uid 从数据库侧 auth.uid() 拿
    }
  } catch (e) {}
  return null
}

/**
 * 连通性自检
 * 返回 { ok, msg, rows }
 */
function test() {
  try {
    if (!ready()) {
      return Promise.resolve({ ok: false, msg: 'wx.cloud 不可用（基础库太低？）' })
    }
    return rdb().from(cfg.table).select('*').range(0, 2).then(res => {
      if (res && res.error) {
        return { ok: false, msg: describe(res.error), raw: res.error }
      }
      const rows = (res && res.data) || []
      return { ok: true, msg: '连接正常，能读到 ' + rows.length + ' 条', rows }
    }).catch(e => ({
      ok: false,
      msg: describe(e),
      raw: e
    }))
  } catch (e) {
    return Promise.resolve({
      ok: false,
      msg: 'SDK 加载失败：' + ((e && e.message) || e),
      raw: e
    })
  }
}

function describe(err) {
  const s = String((err && (err.message || err.code || err)) || '')
  if (/credentials are invalid|invalid credential|unauthorized|401/i.test(s)) {
    return '小程序还没绑定腾讯云账号'
  }
  if (/not found|no permission|environment/i.test(s)) return '环境没绑定：小程序要关联到腾讯云账号'
  if (/permission|policy|rls|denied|403/i.test(s)) return '权限不足：检查 RLS 策略'
  if (/does not exist|relation/i.test(s)) return '表不存在：检查表名'
  return s || '未知错误'
}

/** 探针：直接问微信云通道要身份，判断是 wx.cloud 挂了还是 SDK 挂了 */
function probeWxCloud() {
  return new Promise(resolve => {
    if (!wx.cloud || typeof wx.cloud.callFunction !== 'function') {
      resolve('wx.cloud.callFunction 不可用')
      return
    }
    wx.cloud.callFunction({
      name: '__probe_never_exists__',
      success: () => resolve('callFunction 居然成功（说明云函数存在）'),
      fail: err => {
        const s = (err && (err.errMsg || err.message)) || JSON.stringify(err)
        resolve(s)
      }
    })
  })
}

module.exports = { ready, rdb, test, probeWxCloud, currentUser }
