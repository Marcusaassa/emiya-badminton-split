/**
 * 团队 + 成员
 *
 * 登录方式：团队编码 + 昵称
 *   - 团队不存在 → 创建，创建人是管理员
 *   - 团队已存在 → 按昵称找成员，有就进，没有就加入
 *
 * 换手机：输同一个团队编码 + 同一个昵称即可找回。
 */

const cfg = require('./config.js')

const KEY = 'emiya_member'

function api(path) {
  return 'https://' + cfg.envId + '.api.tcloudbasegateway.com/v1/rdb/rest/' + path
}

function header() {
  return {
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + cfg.publicKey,
    Prefer: 'return=representation'
  }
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
      header: header(),
      data,
      timeout: cfg.timeout,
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
  if (s === 403) return '403 没权限：表要 grant 给 anon'
  if (s === 404) return '404 表不存在：先建 teams / members 表'
  if (s === 409) return '409 编码重复了'
  const d = res.data
  const t = d ? (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 120) : ''
  return 'HTTP ' + s + (t ? '：' + t : '')
}

/* ---------------- 本机会话 ---------------- */

function current() {
  try {
    const v = wx.getStorageSync(KEY)
    return v && v.name && v.teamCode ? v : null
  } catch (e) {
    return null
  }
}

function setCurrent(m) {
  try {
    wx.setStorageSync(KEY, m)
  } catch (e) {}
}

function clear() {
  try {
    wx.removeStorageSync(KEY)
  } catch (e) {}
}

/* ---------------- 团队 ---------------- */

function findTeam(code) {
  const c = String(code || '').trim().toUpperCase()
  if (!c) return Promise.resolve({ ok: false, msg: '先填团队编码' })
  return req('teams?code=eq.' + encodeURIComponent(c) + '&select=*&limit=1').then(r => {
    if (!r.ok) return r
    const rows = Array.isArray(r.data) ? r.data : []
    return { ok: true, team: rows[0] || null }
  })
}

function createTeam(code, name) {
  const c = String(code || '').trim().toUpperCase()
  return req('teams', 'POST', [{ code: c, name: String(name || '').trim() || c }]).then(r => {
    if (!r.ok) return r
    const rows = Array.isArray(r.data) ? r.data : []
    return { ok: true, team: rows[0] }
  })
}

/* ---------------- 成员 ---------------- */

function findMember(teamCode, name) {
  const q = 'members?team_code=eq.' + encodeURIComponent(teamCode) +
    '&name=eq.' + encodeURIComponent(name) + '&select=*&limit=1'
  return req(q).then(r => {
    if (!r.ok) return r
    const rows = Array.isArray(r.data) ? r.data : []
    return { ok: true, member: rows[0] || null }
  })
}

function createMember(teamCode, name, isAdmin) {
  const body = [{
    team_code: teamCode,
    name,
    is_admin: !!isAdmin,
    code: genCode()
  }]
  return req('members', 'POST', body).then(r => {
    if (!r.ok) return r
    const rows = Array.isArray(r.data) ? r.data : []
    return { ok: true, member: rows[0] }
  })
}

function listMembers(teamCode) {
  return req('members?team_code=eq.' + encodeURIComponent(teamCode) +
    '&select=*&order=created_at.asc&limit=100').then(r => {
    if (!r.ok) return r
    return { ok: true, members: Array.isArray(r.data) ? r.data : [] }
  })
}

function updateMember(id, patch) {
  return req('members?id=eq.' + id, 'PATCH', patch).then(r => ({ ok: r.ok, msg: r.msg }))
}

function removeMember(id) {
  return req('members?id=eq.' + id, 'DELETE').then(r => ({ ok: r.ok, msg: r.msg }))
}

/* ---------------- 登录 / 加入 ---------------- */

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function genCode() {
  let s = ''
  for (let i = 0; i < 6; i += 1) {
    s += ALPHABET.charAt(Math.floor(Math.random() * ALPHABET.length))
  }
  return s
}

/**
 * 进入团队
 *   团队不存在 → 新建（你是管理员）
 *   团队成员存在 → 直接进
 *   团队成员不存在 → 加入（普通成员）
 */
function join(teamCodeRaw, nameRaw) {
  const code = String(teamCodeRaw || '').trim().toUpperCase()
  const name = String(nameRaw || '').trim().slice(0, 12)

  if (!code) return Promise.resolve({ ok: false, msg: '先填团队编码' })
  if (code.length < 4) return Promise.resolve({ ok: false, msg: '团队编码至少 4 位' })
  if (!name) return Promise.resolve({ ok: false, msg: '先填昵称' })

  return findTeam(code).then(t => {
    if (!t.ok) return t

    const existingTeam = t.team

    const afterTeam = existingTeam
      ? Promise.resolve({ ok: true, team: existingTeam, created: false })
      : createTeam(code, code).then(c => (c.ok
        ? { ok: true, team: c.team, created: true }
        : { ok: false, msg: '建团队失败：' + c.msg }))

    return afterTeam.then(t2 => {
      if (!t2.ok) return t2
      const team = t2.team
      const isFirst = !!t2.created

      return findMember(code, name).then(m => {
        if (!m.ok) return m
        if (m.member) {
          return {
            ok: true,
            created: false,
            member: toSession(m.member, team)
          }
        }
        return createMember(code, name, isFirst).then(c => {
          if (!c.ok) return c
          return { ok: true, created: true, member: toSession(c.member, team) }
        })
      })
    })
  })
}

function toSession(row, team) {
  return {
    id: row.id,
    name: row.name,
    code: row.code || '',
    teamCode: row.team_code || team.code,
    teamName: team.name || team.code,
    isAdmin: !!row.is_admin
  }
}

module.exports = {
  current,
  setCurrent,
  clear,
  join,
  findTeam,
  listMembers,
  updateMember,
  removeMember,
  genCode,
  ready() { return !!(cfg.envId && cfg.publicKey) }
}
