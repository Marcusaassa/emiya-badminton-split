/**
 * 权限：基于「当前团队里的角色」
 *
 * 管理员 / 创建者 → 能改团队账本、管成员
 * 普通成员     → 只能记账到自己、看团队账本
 */

const account = require('./account.js')

let cache = { code: '', isAdmin: false }

function setTeamRole(teamCode, isAdmin) {
  cache = { code: teamCode || '', isAdmin: !!isAdmin }
}

function isAdmin() {
  const t = account.currentTeam()
  if (!t) return false          /* 「我的」空间里没有团队概念 */
  if (cache.code === t) return cache.isAdmin
  return false
}

function isLogged() {
  return !!account.current()
}

function canEdit(action) {
  if (!isLogged()) {
    wx.showToast({ title: '先去「我的」登录', icon: 'none' })
    return false
  }
  if (!account.currentTeam()) return true       /* 记自己的账，谁都可以 */
  if (isAdmin()) return true
  wx.showToast({ title: '只有管理员能' + (action || '操作'), icon: 'none' })
  return false
}

module.exports = { setTeamRole, isAdmin, isLogged, canEdit }
