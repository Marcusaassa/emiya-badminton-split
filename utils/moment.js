/**
 * 精彩时刻
 *
 * 图片压成 base64 直接存数据库（每张 30-60KB），
 * 好处是换设备、队里其他人都能看到，不依赖云存储。
 */

const cfg = require('./config.js')

function api(path) {
  return 'https://' + cfg.envId + '.api.tcloudbasegateway.com/v1/rdb/rest/' + path
}

function req(path, method, data) {
  return new Promise(resolve => {
    if (!cfg.envId || !cfg.publicKey) {
      resolve({ ok: false, msg: '云开发没配置' })
      return
    }
    wx.request({
      url: api(path),
      method: method || 'GET',
      header: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + cfg.publicKey,
        Prefer: 'return=representation'
      },
      data,
      timeout: 20000,
      success: res => {
        const ok = res.statusCode >= 200 && res.statusCode < 300
        resolve({ ok, status: res.statusCode, data: res.data, msg: ok ? '' : describe(res) })
      },
      fail: err => resolve({ ok: false, msg: (err && err.errMsg) || '网络不通' })
    })
  })
}

function describe(res) {
  const s = res.statusCode
  if (s === 403) return '403 没权限：moments 表要 grant 给 anon'
  if (s === 404) return '404 表不存在：先跑升级 SQL'
  if (s === 413) return '图片太大，服务器拒收'
  const d = res.data
  const t = d ? (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 120) : ''
  return 'HTTP ' + s + (t ? '：' + t : '')
}

/** 列表：teamCode 为空时看自己的全部 */
function list(teamCode) {
  let path = 'moments?select=*&order=created_at.desc&limit=100'
  if (teamCode) {
    path = 'moments?team_code=eq.' + encodeURIComponent(teamCode) +
      '&select=*&order=created_at.desc&limit=100'
  }

  return req(path).then(r => {
    if (!r.ok) return r
    const rows = Array.isArray(r.data) ? r.data : []
    return {
      ok: true,
      list: rows.map(x => ({
        id: x.id,
        teamCode: x.team_code || '',
        userCode: x.user_code || '',
        userNick: x.user_nick || '',
        image: x.image || '',
        caption: x.caption || '',
        takenAt: x.taken_at || ''
      }))
    }
  })
}

function add(m) {
  return req('moments', 'POST', [{
    team_code: m.teamCode || '',
    user_code: m.userCode || '',
    user_nick: m.userNick || '',
    image: m.image,
    caption: String(m.caption || '').slice(0, 60),
    taken_at: m.takenAt || ''
  }]).then(r => ({ ok: r.ok, msg: r.msg }))
}

function remove(id) {
  return req('moments?id=eq.' + id, 'DELETE').then(r => ({ ok: r.ok, msg: r.msg }))
}

module.exports = { list, add, remove }
