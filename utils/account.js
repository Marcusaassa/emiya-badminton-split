/**
 * 账号 + 团队
 *
 * 身份模型：
 *   users          一个人（账号码，跨设备唯一）
 *   teams          一个团队（邀请码，建团即管理员）
 *   team_members   谁在哪个团队、什么角色
 *
 * 本地只存：{ code, nick } + 当前选中的团队
 */

const cfg = require('./config.js')
const hash = require('./hash.js')

const USER_KEY = 'emiya_user'
const TEAM_KEY = 'emiya_cur_team'

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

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
  if (s === 404) return '404 表不存在：先跑升级 SQL'
  if (s === 409) return '409 重复了'
  const d = res.data
  const t = d ? (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 120) : ''
  return 'HTTP ' + s + (t ? '：' + t : '')
}

function genCode() {
  let s = ''
  for (let i = 0; i < 6; i += 1) s += ALPHABET.charAt(Math.floor(Math.random() * ALPHABET.length))
  return s
}

/* ---------------- 本机 ---------------- */

function current() {
  try {
    const v = wx.getStorageSync(USER_KEY)
    return v && v.code ? v : null
  } catch (e) {
    return null
  }
}

function setCurrent(u) {
  try {
    wx.setStorageSync(USER_KEY, u)
  } catch (e) {}
}

function clear() {
  try {
    wx.removeStorageSync(USER_KEY)
    wx.removeStorageSync(TEAM_KEY)
  } catch (e) {}
}

/** 当前选中的团队编码，'' = 只看自己的账 */
function currentTeam() {
  try {
    return wx.getStorageSync(TEAM_KEY) || ''
  } catch (e) {
    return ''
  }
}

function setCurrentTeam(code) {
  try {
    wx.setStorageSync(TEAM_KEY, code || '')
  } catch (e) {}
}

/* ---------------- 用户 ---------------- */

/* 账号规则：4-20 位，字母开头，只能字母数字下划线 */
const CODE_RE = /^[a-zA-Z][a-zA-Z0-9_]{3,19}$/

function checkAccount(code) {
  if (!code) return '先填账号'
  if (!CODE_RE.test(code)) return '账号要字母开头，4-20 位，只能字母数字下划线'
  return ''
}

function checkPwd(pwd) {
  if (!pwd) return '先填密码'
  if (String(pwd).length < 6) return '密码至少 6 位'
  if (String(pwd).length > 32) return '密码最多 32 位'
  return ''
}

/** 注册：账号不存在就新建；存在但没密码就认领；已有密码则拒绝 */
function register(codeRaw, pwd) {
  const code = String(codeRaw || '').trim()
  const err = checkAccount(code) || checkPwd(pwd)
  if (err) return Promise.resolve({ ok: false, msg: err })

  const pwdH = hash.pwdHash(code, pwd)

  return req('users?code=eq.' + encodeURIComponent(code) + '&select=*&limit=1').then(r => {
    if (!r.ok) return r
    const rows = Array.isArray(r.data) ? r.data : []

    if (!rows.length) {
      return req('users', 'POST', [{ code, nick: code, pwd: pwdH }]).then(ins => {
        if (!ins.ok) return { ok: false, msg: ins.msg }
        return { ok: true, user: { code, nick: code }, created: true }
      })
    }

    const u = rows[0]
    if (u.pwd) return { ok: false, msg: '这个账号已被占用，换一个' }

    /* 老账号（没密码）：认领，昵称保留 */
    return req('users?code=eq.' + encodeURIComponent(code), 'PATCH', { pwd: pwdH }).then(up => {
      if (!up.ok) return { ok: false, msg: up.msg }
      return { ok: true, user: { code, nick: u.nick || code }, created: false }
    })
  })
}

/** 登录：账号 + 密码 */
function login(codeRaw, pwd) {
  const code = String(codeRaw || '').trim()
  if (!code) return Promise.resolve({ ok: false, msg: '先填账号' })
  if (!pwd) return Promise.resolve({ ok: false, msg: '先填密码' })

  return req('users?code=eq.' + encodeURIComponent(code) + '&select=*&limit=1').then(r => {
    if (!r.ok) return r
    const rows = Array.isArray(r.data) ? r.data : []
    if (!rows.length) return { ok: false, msg: '没有这个账号' }

    const u = rows[0]
    if (!u.pwd) return { ok: false, msg: '这个账号还没设密码，请用「注册」认领' }
    if (u.pwd !== hash.pwdHash(code, pwd)) return { ok: false, msg: '密码不对' }

    return { ok: true, user: { code: u.code, nick: u.nick || u.code } }
  })
}

/* ---------------- 自动账号（免密码） ----------------
 * 首次打开自动生成账号码 + 恢复码，恢复码哈希存 pwd 字段，
 * 本机记住登录；换手机用 账号码 + 恢复码 找回。 */
const RECOVERY_KEY = 'emiya_recovery'
const SEEN_KEY = 'emiya_seen_login'

function randChars(n) {
  let s = ''
  for (let i = 0; i < n; i += 1) s += ALPHABET.charAt(Math.floor(Math.random() * ALPHABET.length))
  return s
}

function genAutoCode() { return 'u' + randChars(9) }
function genRecovery() { return randChars(12) }
function formatRecovery(r) {
  const t = normalizeRecovery(r)
  return t ? t.slice(0, 4) + '-' + t.slice(4, 8) + '-' + t.slice(8, 12) : ''
}
function normalizeRecovery(r) {
  return String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
}
function seenBefore() {
  try { return !!wx.getStorageSync(SEEN_KEY) } catch (e) { return false }
}
function markSeen() {
  try { wx.setStorageSync(SEEN_KEY, 1) } catch (e) {}
}
function savedRecovery() {
  try { return wx.getStorageSync(RECOVERY_KEY) || '' } catch (e) { return '' }
}
function saveRecovery(r) {
  try { wx.setStorageSync(RECOVERY_KEY, r || '') } catch (e) {}
}

/** 自动建号：成功后本机记住，返回 {ok,user,recovery} */
function autoRegister(attempt) {
  attempt = attempt || 0
  const code = genAutoCode()
  return req('users', 'POST', [{ code, nick: code, pwd: '' }]).then(r => {
    if (!r.ok) {
      if (attempt < 2 && (r.status === 409 || /duplicate|unique/i.test(r.msg || ''))) {
        return autoRegister(attempt + 1)
      }
      return { ok: false, msg: r.msg }
    }
    const user = { code, nick: code }
    setCurrent(user)
    markSeen()
    return { ok: true, user }
  })
}

/** 凭 ID 登录：没设密码直接进；设了密码返回 needPwd */
function loginById(codeRaw) {
  const code = String(codeRaw || '').trim()
  if (!code) return Promise.resolve({ ok: false, msg: '填一下你的 ID' })
  return req('users?code=eq.' + encodeURIComponent(code) + '&select=code,nick,pwd&limit=1').then(r => {
    if (!r.ok) return r
    const row = Array.isArray(r.data) ? r.data[0] : null
    if (!row) return { ok: false, msg: '这个 ID 不存在，检查一下' }
    if (row.pwd) return { ok: false, needPwd: true, msg: '这个账号设了密码，输密码登录' }
    const user = { code: row.code, nick: row.nick || row.code }
    setCurrent(user)
    markSeen()
    return { ok: true, user }
  })
}

/** 设置 / 取消密码：pwd 为空 = 取消密码，凭 ID 免密登录 */
function setPassword(code, pwd) {
  const p = String(pwd || '')
  if (p && p.length < 6) return Promise.resolve({ ok: false, msg: '密码至少 6 位' })
  return req('users?code=eq.' + encodeURIComponent(code), 'PATCH',
    { pwd: p ? hash.pwdHash(code, p) : '' }).then(r => r.ok ? { ok: true, hasPwd: !!p } : r)
}

function hasPassword(code) {
  return req('users?code=eq.' + encodeURIComponent(code) + '&select=pwd&limit=1').then(r => {
    const row = r.ok && Array.isArray(r.data) ? r.data[0] : null
    return !!(row && row.pwd)
  })
}

/** 换手机恢复：账号码 + 恢复码 */
function restore(codeRaw, recoveryRaw) {
  const code = String(codeRaw || '').trim()
  const recovery = normalizeRecovery(recoveryRaw)
  if (!code) return Promise.resolve({ ok: false, msg: '先填账号码' })
  if (recovery.length < 6) return Promise.resolve({ ok: false, msg: '恢复码至少 6 位，检查一下' })
  return login(code, recovery).then(r => {
    if (!r.ok) return { ok: false, msg: r.msg === '密码不对' ? '恢复码不对' : r.msg }
    setCurrent(r.user)
    saveRecovery(recovery)
    markSeen()
    return r
  })
}

/** 自定义恢复码：6-20 位字母数字，不分大小写 */
function changeRecovery(code, newRecoveryRaw) {
  const recovery = normalizeRecovery(newRecoveryRaw)
  if (recovery.length < 6 || recovery.length > 20) {
    return Promise.resolve({ ok: false, msg: '恢复码要 6-20 位字母或数字' })
  }
  return req('users?code=eq.' + encodeURIComponent(code), 'PATCH', { pwd: hash.pwdHash(code, recovery) })
    .then(r => {
      if (!r.ok) return r
      saveRecovery(recovery)
      return { ok: true, recovery }
    })
}

/** 自定义账号码：新建用户行 -> 迁移团队/账单/时刻引用 -> 删旧行。
 *  secret 是当前恢复码（已规范化）或当前密码，用于按新账号重算哈希。 */
function changeCode(oldCode, newCodeRaw, nick, secret) {
  const newCode = String(newCodeRaw || '').trim()
  const err = checkAccount(newCode)
  if (err) return Promise.resolve({ ok: false, msg: err })
  if (newCode === oldCode) return Promise.resolve({ ok: false, msg: '和现在一样，不用改' })


  return req('users?code=eq.' + encodeURIComponent(newCode) + '&select=code&limit=1').then(r => {
    if (!r.ok) return r
    if (Array.isArray(r.data) && r.data.length) return { ok: false, msg: '这个账号码已被占用，换一个' }
    return req('users', 'POST', [{ code: newCode, nick: nick || newCode, pwd: secret ? hash.pwdHash(newCode, secret) : '' }])
      .then(ins => {
        if (!ins.ok) return { ok: false, msg: ins.msg }
        const moves = [
          req('team_members?user_code=eq.' + encodeURIComponent(oldCode), 'PATCH', { user_code: newCode }),
          req('teams?creator_code=eq.' + encodeURIComponent(oldCode), 'PATCH', { creator_code: newCode }),
          req('bills?member_code=eq.' + encodeURIComponent(oldCode), 'PATCH', { member_code: newCode }),
          req('moments?user_code=eq.' + encodeURIComponent(oldCode), 'PATCH', { user_code: newCode })
        ]
        return Promise.all(moves).then(results => {
          const failed = results.filter(x => !x.ok).length
          return req('users?code=eq.' + encodeURIComponent(oldCode), 'DELETE').then(() => {
            const u = { code: newCode, nick: nick || newCode }
            setCurrent(u)
            return { ok: true, user: u, partial: failed }
          })
        })
      })
  })
}

function renameUser(code, nick) {
  const n = String(nick || '').trim().slice(0, 12)
  if (!n) return Promise.resolve({ ok: false, msg: '名字不能空' })
  return req('users?code=eq.' + encodeURIComponent(code), 'PATCH', { nick: n })
    .then(r => (r.ok ? { ok: true } : r))
}

/* ---------------- 团队 ---------------- */

/** 我加入的所有团队 [{code, name, role, creatorCode}] */
function myTeams(userCode) {
  if (!userCode) return Promise.resolve({ ok: true, teams: [] })
  return req('team_members?user_code=eq.' + encodeURIComponent(userCode) +
    '&select=team_code,role&limit=50').then(r => {
    if (!r.ok) return r
    const rows = Array.isArray(r.data) ? r.data : []
    if (!rows.length) return { ok: true, teams: [] }

    const codes = rows.map(x => '"' + x.team_code + '"').join(',')
    const roleMap = {}
    rows.forEach(x => { roleMap[x.team_code] = x.role })

    return req('teams?code=in.(' + codes + ')&select=code,name,creator_code&limit=50').then(r2 => {
      if (!r2.ok) return r2
      const list = (Array.isArray(r2.data) ? r2.data : []).map(t => ({
        code: t.code,
        name: t.name,
        creatorCode: t.creator_code || '',
        role: roleMap[t.code] || 'member',
        pending: roleMap[t.code] === 'pending',
        isAdmin: roleMap[t.code] === 'admin' || t.creator_code === userCode
      }))
      return { ok: true, teams: list }
    })
  })
}

/** 创建团队：你是管理员 */
function createTeam(userCode, name) {
  const n = String(name || '').trim().slice(0, 16)
  if (!n) return Promise.resolve({ ok: false, msg: '先起个团队名' })

  const tryOnce = code => req('teams', 'POST', [{ code, name: n, creator_code: userCode }])
    .then(r => ({ r, code }))

  return tryOnce(genCode()).then(({ r, code }) => {
    if (!r.ok) {
      if (r.status === 409) {
        return tryOnce(genCode()).then(({ r: r2, code: c2 }) =>
          (r2.ok ? addSelf(c2) : { ok: false, msg: r2.msg }))
      }
      return { ok: false, msg: r.msg }
    }
    return addSelf(code)

    function addSelf(teamCode) {
      return req('team_members', 'POST', [{ team_code: teamCode, user_code: userCode, role: 'admin' }])
        .then(m => (m.ok
          ? { ok: true, team: { code: teamCode, name: n, role: 'admin', isAdmin: true } }
          : { ok: false, msg: '建团队成功但加成员失败：' + m.msg }))
    }
  })
}

/** 用邀请码加入团队 */
function joinTeam(userCode, codeRaw) {
  const c = String(codeRaw || '').trim().toUpperCase()
  if (!c) return Promise.resolve({ ok: false, msg: '先填邀请码' })

  return req('teams?code=eq.' + encodeURIComponent(c) + '&select=*&limit=1').then(r => {
    if (!r.ok) return r
    const rows = Array.isArray(r.data) ? r.data : []
    if (!rows.length) return { ok: false, msg: '没有这个团队，检查邀请码' }

    const team = rows[0]
    return req('team_members', 'POST', [{ team_code: c, user_code: userCode, role: 'pending' }])
      .then(m => {
        if (m.ok) {
          return { ok: true, pending: true, team: { code: c, name: team.name, role: 'pending', isAdmin: false } }
        }
        if (m.status === 409) return { ok: false, msg: '已申请或已在「' + team.name + '」里，等管理员审核' }
        return { ok: false, msg: m.msg }
      })
  })
}

function leaveTeam(userCode, teamCode) {
  return req('team_members?user_code=eq.' + encodeURIComponent(userCode) +
    '&team_code=eq.' + encodeURIComponent(teamCode), 'DELETE').then(r => ({ ok: r.ok, msg: r.msg }))
}

/** 团队成员列表 */
function listMembers(teamCode) {
  return req('team_members?team_code=eq.' + encodeURIComponent(teamCode) +
    '&select=*&order=created_at.asc&limit=100').then(r => {
    if (!r.ok) return r
    const rows = Array.isArray(r.data) ? r.data : []
    if (!rows.length) return { ok: true, members: [] }

    const codes = rows.map(x => '"' + x.user_code + '"').join(',')
    return req('users?code=in.(' + codes + ')&select=code,nick&limit=100').then(r2 => {
      const nickMap = {}
      ;(Array.isArray(r2.data) ? r2.data : []).forEach(u => { nickMap[u.code] = u.nick })
      return {
        ok: true,
        members: rows.map(x => ({
          id: x.id,
          code: x.user_code,
          nick: nickMap[x.user_code] || x.user_code,
          role: x.role,
          isAdmin: x.role === 'admin'
        }))
      }
    })
  })
}

function setRole(teamCode, userCode, role) {
  return req('team_members?team_code=eq.' + encodeURIComponent(teamCode) +
    '&user_code=eq.' + encodeURIComponent(userCode), 'PATCH', { role })
    .then(r => ({ ok: r.ok, msg: r.msg }))
}

function removeMember(teamCode, userCode) {
  return req('team_members?team_code=eq.' + encodeURIComponent(teamCode) +
    '&user_code=eq.' + encodeURIComponent(userCode), 'DELETE')
    .then(r => ({ ok: r.ok, msg: r.msg }))
}

module.exports = {
  current, setCurrent, clear,
  currentTeam, setCurrentTeam,
  register, login, renameUser,
  autoRegister, restore, savedRecovery, formatRecovery, normalizeRecovery, seenBefore, markSeen,
  changeRecovery, changeCode, loginById, setPassword, hasPassword,
  myTeams, createTeam, joinTeam, leaveTeam,
  listMembers, setRole, removeMember,
  genCode,
  ready() { return !!(cfg.envId && cfg.publicKey) }
}
