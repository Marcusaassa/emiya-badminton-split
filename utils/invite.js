/** 邀请卡片自动入队：分享路径带 ?join=团队码，点开自动加入并切到该团队 */
const account = require('./account.js')

let handling = ''

function handleJoin(codeRaw) {
  const code = String(codeRaw || '').trim().toUpperCase()
  if (!code || handling === code) return Promise.resolve({ ok: false, skipped: true })
  handling = code
  const ensureUser = () => {
    const u = account.current()
    if (u) return Promise.resolve({ ok: true, user: u })
    return account.autoRegister()
  }
  return ensureUser().then(r => {
    if (!r.ok) { handling = ''; return r }
    const user = r.user
    return account.myTeams(user.code).then(mt => {
      const mine = mt.ok ? mt.teams.filter(t => t.code === code)[0] : null
      const already = !!mine && !mine.pending
      if (mine && mine.pending) { handling = ''; return { ok: true, pending: true, team: mine } }
      const join = already
        ? Promise.resolve({ ok: true, team: mt.teams.filter(t => t.code === code)[0] })
        : account.joinTeam(user.code, code)
      return join.then(jr => {
        handling = ''
        if (!jr.ok) return jr
        if (jr.pending) return { ok: true, pending: true, team: jr.team || { code } }
        account.setCurrentTeam(code)
        return { ok: true, already, team: jr.team || { code } }
      })
    })
  }).catch(e => { handling = ''; return { ok: false, msg: String(e && e.message || e) } })
}

/** 页面 onLoad/onShow 调用：有 join 参数就自动入队并提示 */
function checkInvite(query) {
  const code = query && (query.join || query.scene)
  if (!code) return
  handleJoin(decodeURIComponent(String(code))).then(r => {
    if (r.ok) {
      wx.showModal({
        title: r.pending ? '申请已提交 ⏳' : (r.already ? '已在团队里' : '加入成功 🎉'),
        content: r.pending
          ? '已申请加入「' + ((r.team && r.team.name) || code) + '」，等管理员审核通过后就能看到团队账单。'
          : '你已进入团队「' + ((r.team && r.team.name) + '」，账单和排行榜已切换为团队数据。'),
        showCancel: false,
        confirmText: '好的'
      })
    } else if (!r.skipped) {
      wx.showToast({ title: '加入团队失败：' + (r.msg || ''), icon: 'none' })
    }
  })
}

module.exports = { handleJoin, checkInvite }
