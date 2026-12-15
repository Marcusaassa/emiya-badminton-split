/**
 * 云端数据层（CloudBase PostgreSQL / PostgREST 风格）
 *
 * 接口：https://<envId>.api.tcloudbasegateway.com/v1/rdb/rest/<表>
 * 鉴权：Authorization: Bearer <Publishable Key>
 *
 * 设计原则：
 *   - 云端是主数据，本地只是缓存
 *   - 任何云请求失败都不影响小程序使用（自动退回本地）
 *   - 没配置 key 时，所有函数直接返回「未配置」，页面当本地版用
 */

const cfg = require('./config.js')

function ready() {
  return !!(cfg.envId && cfg.publicKey)
}

function base() {
  return 'https://' + cfg.envId + '.api.tcloudbasegateway.com/v1/rdb/rest/' + cfg.table
}

function authHeader() {
  return 'Bearer ' + cfg.publicKey
}

/** 统一请求，永远 resolve，不抛异常 */
function req(opts) {
  return new Promise(resolve => {
    if (!ready()) {
      resolve({ ok: false, code: 'NO_CONFIG', msg: '还没配置云开发' })
      return
    }
    wx.request({
      url: opts.url,
      method: opts.method || 'GET',
      header: {
        'Content-Type': 'application/json',
        'Authorization': authHeader(),
        'Prefer': 'return=representation'
      },
      data: opts.data,
      timeout: cfg.timeout,
      success: res => {
        const ok = res.statusCode >= 200 && res.statusCode < 300
        resolve({
          ok,
          status: res.statusCode,
          data: res.data,
          msg: ok ? '' : describe(res)
        })
      },
      fail: err => {
        resolve({
          ok: false,
          status: 0,
          msg: (err && err.errMsg) || '网络不通'
        })
      }
    })
  })
}

/** 把常见错误翻译成人话 */
function describe(res) {
  const s = res.statusCode
  const body = res.data
  let detail = ''
  if (body) {
    detail = typeof body === 'string' ? body : (body.message || body.error || JSON.stringify(body))
  }
  if (s === 401) return '401 密钥无效或过期，重新生成 Publishable Key'
  if (s === 403) return '403 没权限：建表后要 grant 给 anon，并开 RLS 策略'
  if (s === 404) return '404 表不存在：检查表名是不是 ' + cfg.table
  if (s === 400) return '400 请求有问题：' + detail
  return 'HTTP ' + s + (detail ? '：' + detail.slice(0, 120) : '')
}

/* ---------------- 账单 ---------------- */

/** 拉全部账单，按时间倒序 */
function listBills() {
  return req({
    url: base() + '?select=*&order=ts.desc&limit=500'
  }).then(r => {
    if (!r.ok) return r
    const rows = Array.isArray(r.data) ? r.data : []
    return { ok: true, bills: rows.map(fromRow) }
  })
}

/** 新增一单 */
function insertBill(b) {
  return req({
    url: base(),
    method: 'POST',
    data: [toRow(b)]
  }).then(r => ({ ok: r.ok, msg: r.msg }))
}

/** 批量推（首次同步用） */
function insertBills(list) {
  if (!list || !list.length) return Promise.resolve({ ok: true, count: 0 })
  return req({
    url: base(),
    method: 'POST',
    data: list.map(toRow)
  }).then(r => ({ ok: r.ok, msg: r.msg, count: list.length }))
}

/** 按 ts 删除 */
function deleteBill(ts) {
  return req({
    url: base() + '?ts=eq.' + encodeURIComponent(ts),
    method: 'DELETE'
  }).then(r => ({ ok: r.ok, msg: r.msg }))
}

/** 按 ts 更新（改日期用） */
function updateBill(ts, patch) {
  return req({
    url: base() + '?ts=eq.' + encodeURIComponent(ts),
    method: 'PATCH',
    data: patch
  }).then(r => ({ ok: r.ok, msg: r.msg }))
}

/** 清空 */
function clearBills() {
  return req({
    url: base() + '?ts=gt.0',
    method: 'DELETE'
  }).then(r => ({ ok: r.ok, msg: r.msg }))
}

/* ---------------- 字段映射 ---------------- */

function toRow(b) {
  return {
    ts: Number(b.ts) || Date.now(),
    time: String(b.time || ''),
    place: String(b.place || ''),
    people: Number(b.people) || 0,
    duration: Number(b.duration) || 2,
    court: Number(b.court) || 0,
    ball_count: Number(b.ballCount) || 0,
    ball_price: Number(b.ballPrice) || 0,
    ball: Number(b.ball) || 0,
    water_each: Number(b.waterEach) || 0,
    water: Number(b.water) || 0,
    total: Number(b.total) || 0,
    groups: b.groups || [],
    member_code: String(b.memberCode || ''),
    team_code: String(b.teamCode || ''),
    personal: !!b.personal
  }
}

function fromRow(r) {
  const groups = Array.isArray(r.groups) ? r.groups : []
  return {
    id: r.id,
    ts: Number(r.ts) || 0,
    time: r.time || '',
    place: r.place || '',
    people: Number(r.people) || 0,
    duration: Number(r.duration) || 2,
    court: Number(r.court) || 0,
    ballCount: Number(r.ball_count) || 0,
    ballPrice: Number(r.ball_price) || 0,
    ball: Number(r.ball) || 0,
    waterEach: Number(r.water_each) || 0,
    water: Number(r.water) || 0,
    total: Number(r.total) || 0,
    memberCode: r.member_code || '',
    userCode: r.user_code || r.member_code || '',
    teamCode: r.team_code || '',
    personal: !!r.personal,
    groups: groups.map(g => ({
      label: g.label || '',
      count: Number(g.count) || 0,
      court: Number(g.court) || 0,
      ball: Number(g.ball) || 0,
      water: Number(g.water) || 0,
      perHead: Number(g.perHead) || 0
    }))
  }
}

/** 连接自检：给页面上的「测试连接」用 */
function test() {
  if (!ready()) {
    return Promise.resolve({ ok: false, code: 'NO_CONFIG', msg: '还没填 utils/config.js' })
  }
  return req({ url: base() + '?select=id&limit=1' }).then(r => {
    if (!r.ok) return { ok: false, code: 'FAIL', msg: r.msg, status: r.status }
    return { ok: true, msg: '连接正常' }
  })
}

module.exports = {
  ready,
  test,
  listBills,
  insertBill,
  insertBills,
  deleteBill,
  updateBill,
  clearBills
}
