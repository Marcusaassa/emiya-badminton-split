const account = require('../../utils/account.js')
const bill = require('../../utils/bill.js')
const version = require('../../utils/version.js')

Page({
  data: { user: null, hasPwd: false, appVersion: version.displayVersion(), tipShow: false, tipText: '' },

  onShow() {
    const u = account.current()
    this.setData({ user: u })
    if (u) account.hasPassword(u.code).then(hasPwd => this.setData({ hasPwd }))
  },

  tip(msg) {
    this.setData({ tipShow: true, tipText: msg })
    setTimeout(() => this.setData({ tipShow: false }), 2600)
  },

  goHistory() { wx.switchTab({ url: '/pages/history/history' }) },

  clearCache() {
    wx.showModal({
      title: '清空本机缓存？',
      content: '只清这台手机的缓存，云端数据不动。下次打开会从云端拉回来。',
      confirmText: '清空',
      confirmColor: '#FF3B30',
      success(res) {
        if (!res.confirm) return
        bill.clearBills()
        wx.showToast({ title: '已清空', icon: 'none' })
      }
    })
  },

  showIdMenu() {
    const that = this
    const u = this.data.user
    if (!u) return
    account.hasPassword(u.code).then(hasPwd => {
      that.setData({ hasPwd })
      wx.showActionSheet({
        itemList: ['复制我的 ID', '修改 ID（自定义）', hasPwd ? '修改密码' : '设置密码（可选）', hasPwd ? '取消密码（凭 ID 免密）' : '当前免密登录'],
        success(res) {
          if (res.tapIndex === 0) wx.setClipboardData({ data: u.code })
          else if (res.tapIndex === 1) that.editCode()
          else if (res.tapIndex === 2) that.editPassword()
          else if (res.tapIndex === 3 && hasPwd) that.clearPassword()
        }
      })
    })
  },

  editPassword() {
    const that = this
    const u = this.data.user
    wx.showModal({
      title: '设置密码', editable: true,
      placeholderText: '至少 6 位，设置后登录要输密码',
      success(res) {
        if (!res.confirm) return
        account.setPassword(u.code, String(res.content || '')).then(r => {
          if (!r.ok) { that.tip(r.msg); return }
          that.setData({ hasPwd: true })
          wx.showToast({ title: '密码已设置', icon: 'none' })
        })
      }
    })
  },

  clearPassword() {
    const that = this
    const u = this.data.user
    wx.showModal({
      title: '取消密码？',
      content: '取消后，知道你的 ID 就能登录你的账号。',
      success(res) {
        if (!res.confirm) return
        account.setPassword(u.code, '').then(r => {
          if (!r.ok) { that.tip(r.msg); return }
          that.setData({ hasPwd: false })
          wx.showToast({ title: '已改为免密', icon: 'none' })
        })
      }
    })
  },

  editCode() {
    const that = this
    const u = this.data.user
    wx.showModal({
      title: '修改 ID', editable: true,
      placeholderText: '字母开头 4-20 位，如 quinn88',
      content: u.code,
      success(res) {
        if (!res.confirm) return
        const newCode = String(res.content || '').trim()
        const saved = account.savedRecovery()
        if (saved) { that.doChangeCode(newCode, account.normalizeRecovery(saved)); return }
        account.hasPassword(u.code).then(hasPwd => {
          if (!hasPwd) that.doChangeCode(newCode, '')
          else {
            wx.showModal({
              title: '输入当前密码', editable: true,
              placeholderText: '改 ID 后密码不变，需要验证一次',
              success(r2) { if (r2.confirm) that.doChangeCode(newCode, String(r2.content || '')) }
            })
          }
        })
      }
    })
  },

  doChangeCode(newCode, secret) {
    const that = this
    const u = this.data.user
    account.changeCode(u.code, newCode, u.nick, secret).then(r => {
      if (!r.ok) { that.tip(r.msg); return }
      try {
        const list = bill.loadBills().map(b => {
          if (b.memberCode === u.code) b.memberCode = r.user.code
          if (b.userCode === u.code) b.userCode = r.user.code
          return b
        })
        bill.replaceBills(list)
      } catch (e) {}
      that.setData({ user: r.user })
      wx.showToast({ title: 'ID 已改为 ' + r.user.code, icon: 'none' })
    })
  }
})
