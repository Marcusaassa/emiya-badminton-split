const bill = require('../../utils/bill.js')
const account = require('../../utils/account.js')
const perm = require('../../utils/perm.js')
const version = require('../../utils/version.js')

const TINTS = ['blue', 'green', 'orange', 'purple', 'teal']

Page({
  data: {
    user: null,
    appVersion: version.displayVersion(),
    teams: [],
    acc: '',
    pwd: '',
    pwd2: '',
    loginTab: 0,
    showOld: false,
    recoveryText: '',
    adminCount: 0,
    busy: false,
    tipShow: false,
    tipText: '',
    /* 弹层 */
    showCreate: false,
    createName: '',
    showJoin: false,
    joinCode: ''
  },

  onShow() {
    this.load()
  },

  load() {
    const u = account.current()
    if (!u) {
      this.setData({ user: null, teams: [] })
      if (!account.seenBefore() && !this._autoTried) {
        this._autoTried = true
        this.doAuto()
      }
      return
    }
    this.setData({ recoveryText: account.formatRecovery(account.savedRecovery()) })
    this.setData({ user: u })
    this.loadTeams(u.code)
  },

  loadTeams(userCode) {
    account.myTeams(userCode).then(r => {
      if (!r.ok) {
        this.setData({ tipShow: true, tipText: '读团队失败：' + r.msg })
        return
      }
      const teams = r.teams.map((t, i) => ({
        code: t.code,
        name: t.name,
        isAdmin: t.isAdmin,
        initial: (t.name || '?').slice(0, 1),
        tint: TINTS[i % TINTS.length],
        memberCount: 0
      }))
      this.setData({ teams, adminCount: teams.filter(t => t.isAdmin).length })
      this.syncPerm(teams)
      this.fillCounts(teams)
    })
  },

  /* 每个团队的人数，逐个补齐 */
  fillCounts(teams) {
    teams.forEach((t, i) => {
      account.listMembers(t.code).then(r => {
        if (!r.ok) return
        this.setData({ ['teams[' + i + '].memberCount']: r.members.length })
      })
    })
  },

  syncPerm(teams) {
    const cur = account.currentTeam()
    if (!cur) {
      perm.setTeamRole('', false)
      return
    }
    const t = teams.filter(x => x.code === cur)[0]
    perm.setTeamRole(cur, !!(t && t.isAdmin))
  },

  /* ---------------- 登录 ---------------- */

  doAuto() {
    if (this.data.busy) return
    this.setData({ busy: true, tipShow: false })
    account.autoRegister().then(r => {
      this.setData({ busy: false })
      if (!r.ok) {
        this.setData({ tipShow: true, tipText: '自动建号失败：' + r.msg, showOld: true })
        return
      }
      this.load()
      wx.showModal({
        title: '账号已自动建好 🎉',
        content: '不用记密码，本机已记住。\n换手机时用这个恢复码找回：\n' + account.formatRecovery(r.recovery) + '\n建议截图保存，也可以在「我的」里随时查看。',
        confirmText: '复制恢复码',
        cancelText: '知道了',
        success(res) {
          if (res.confirm) wx.setClipboardData({ data: account.formatRecovery(r.recovery) })
        }
      })
    })
  },

  toggleOld() { this.setData({ showOld: !this.data.showOld }) },

  doRestore() {
    if (this.data.busy) return
    this.setData({ busy: true, tipShow: false })
    account.restore(this.data.acc, this.data.pwd).then(r => {
      this.setData({ busy: false })
      if (!r.ok) { this.setData({ tipShow: true, tipText: r.msg }); return }
      this.setData({ pwd: '' })
      this.load()
      wx.showToast({ title: '恢复成功，欢迎回来', icon: 'none' })
    })
  },

  showRecovery() {
    const that = this
    const r = account.savedRecovery()
    wx.showActionSheet({
      itemList: ['查看 / 复制恢复码', '修改恢复码（自定义）', '修改账号码（自定义）'],
      success(res) {
        if (res.tapIndex === 0) that.viewRecovery(r)
        else if (res.tapIndex === 1) that.editRecovery()
        else if (res.tapIndex === 2) that.editCode()
      }
    })
  },

  viewRecovery(r) {
    if (!r) {
      wx.showToast({ title: '这个账号没有恢复码（老账号用密码登录）', icon: 'none' })
      return
    }
    const text = account.formatRecovery(r)
    wx.showModal({
      title: '恢复码',
      content: text + '\n换手机时在登录页输账号码 + 恢复码即可找回数据。别发给别人。',
      confirmText: '复制',
      cancelText: '关闭',
      success(res) { if (res.confirm) wx.setClipboardData({ data: text }) }
    })
  },

  editRecovery() {
    const that = this
    const u = this.data.user
    if (!u) return
    wx.showModal({
      title: '修改恢复码',
      editable: true,
      placeholderText: '6-20 位字母或数字，如 quinn2026',
      content: account.savedRecovery() || '',
      success(res) {
        if (!res.confirm) return
        account.changeRecovery(u.code, res.content).then(r => {
          if (!r.ok) { that.setData({ tipShow: true, tipText: r.msg }); return }
          that.load()
          wx.showToast({ title: '恢复码已改好', icon: 'none' })
        })
      }
    })
  },

  editCode() {
    const that = this
    const u = this.data.user
    if (!u) return
    wx.showModal({
      title: '修改账号码',
      editable: true,
      placeholderText: '字母开头 4-20 位，如 quinn88',
      content: u.code,
      success(res) {
        if (!res.confirm) return
        const newCode = String(res.content || '').trim()
        const saved = account.savedRecovery()
        if (saved) {
          that.doChangeCode(newCode, account.normalizeRecovery(saved))
          return
        }
        wx.showModal({
          title: '输入当前密码',
          editable: true,
          placeholderText: '改账号码需要验证当前密码',
          success(r2) {
            if (!r2.confirm) return
            that.doChangeCode(newCode, String(r2.content || ''))
          }
        })
      }
    })
  },

  doChangeCode(newCode, secret) {
    const that = this
    const u = this.data.user
    if (!u || this.data.busy) return
    this.setData({ busy: true, tipShow: false })
    account.changeCode(u.code, newCode, u.nick, secret).then(r => {
      that.setData({ busy: false })
      if (!r.ok) { that.setData({ tipShow: true, tipText: r.msg }); return }
      // 本机账单里的 memberCode 一起换
      try {
        const list = bill.loadBills().map(b => {
          if (b.memberCode === u.code) b.memberCode = r.user.code
          if (b.userCode === u.code) b.userCode = r.user.code
          return b
        })
        bill.replaceBills(list)
      } catch (e) {}
      that.load()
      wx.showToast({ title: '账号码已改为 ' + r.user.code, icon: 'none' })
    })
  },

  switchLoginTab(e) {
    this.setData({ loginTab: Number(e.currentTarget.dataset.t) || 0, tipShow: false })
  },

  goRegister() {
    this.setData({ loginTab: 1, tipShow: false })
  },

  onAccInput(e) {
    this.setData({ acc: e.detail.value || '' })
  },

  onPwdInput(e) {
    this.setData({ pwd: e.detail.value || '' })
  },

  onPwd2Input(e) {
    this.setData({ pwd2: e.detail.value || '' })
  },

  doLogin() {
    if (this.data.busy) return
    const acc = String(this.data.acc || '').trim()
    const pwd = String(this.data.pwd || '')

    this.setData({ busy: true, tipShow: false })
    account.login(acc, pwd).then(r => {
      this.setData({ busy: false })
      if (!r.ok) {
        this.setData({ tipShow: true, tipText: r.msg })
        return
      }
      account.setCurrent(r.user); account.markSeen()
      this.setData({ pwd: '', pwd2: '' })
      this.load()
      wx.showToast({ title: '欢迎回来，' + r.user.nick, icon: 'none' })
    })
  },

  doRegister() {
    if (this.data.busy) return
    const acc = String(this.data.acc || '').trim()
    const pwd = String(this.data.pwd || '')
    const pwd2 = String(this.data.pwd2 || '')

    if (pwd !== pwd2) {
      this.setData({ tipShow: true, tipText: '两次密码不一样' })
      return
    }

    this.setData({ busy: true, tipShow: false })
    account.register(acc, pwd).then(r => {
      this.setData({ busy: false })
      if (!r.ok) {
        this.setData({ tipShow: true, tipText: r.msg })
        return
      }
      account.setCurrent(r.user); account.markSeen()
      this.setData({ pwd: '', pwd2: '', loginTab: 0 })
      this.load()
      wx.showToast({ title: r.created ? '账号建好了' : '认领成功', icon: 'none' })
    })
  },

  copyCode() {
    const u = this.data.user
    if (!u) return
    wx.setClipboardData({ data: u.code })
  },

  rename() {
    const that = this
    const u = this.data.user
    if (!u) return
    wx.showModal({
      title: '改昵称',
      editable: true,
      content: u.nick,
      success(res) {
        if (!res.confirm) return
        const v = String(res.content || '').trim().slice(0, 12)
        if (!v) return
        account.renameUser(u.code, v).then(r => {
          if (!r.ok) {
            that.setData({ tipShow: true, tipText: '改名失败：' + r.msg })
            return
          }
          const next = Object.assign({}, u, { nick: v })
          account.setCurrent(next)
          that.load()
        })
      }
    })
  },

  /* ---------------- 创建团队 ---------------- */

  openCreate() {
    this.setData({ showCreate: true, createName: '', tipShow: false })
  },

  closeCreate() {
    this.setData({ showCreate: false })
  },

  onCreateInput(e) {
    this.setData({ createName: e.detail.value || '' })
  },

  doCreateTeam() {
    if (this.data.busy) return
    const u = this.data.user
    const name = String(this.data.createName || '').trim()
    if (!name) {
      wx.showToast({ title: '先起个名字', icon: 'none' })
      return
    }
    this.setData({ busy: true })
    account.createTeam(u.code, name).then(r => {
      this.setData({ busy: false })
      if (!r.ok) {
        this.setData({ tipShow: true, tipText: r.msg })
        return
      }
      this.setData({ showCreate: false })
      this.load()
      wx.showModal({
        title: '团队建好了',
        content: '邀请码：' + r.team.code + '\n\n发给球友，他们就能加入。要复制吗？',
        confirmText: '复制',
        cancelText: '不用',
        success(m) {
          if (m.confirm) wx.setClipboardData({ data: r.team.code })
        }
      })
    })
  },

  /* ---------------- 加入团队 ---------------- */

  openJoin() {
    this.setData({ showJoin: true, joinCode: '', tipShow: false })
  },

  closeJoin() {
    this.setData({ showJoin: false })
  },

  onJoinInput(e) {
    this.setData({ joinCode: (e.detail.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '') })
  },

  doJoinTeam() {
    if (this.data.busy) return
    const u = this.data.user
    const code = String(this.data.joinCode || '').trim()
    if (code.length < 4) {
      wx.showToast({ title: '邀请码至少 4 位', icon: 'none' })
      return
    }
    this.setData({ busy: true })
    account.joinTeam(u.code, code).then(r => {
      this.setData({ busy: false })
      if (!r.ok) {
        this.setData({ tipShow: true, tipText: r.msg })
        return
      }
      this.setData({ showJoin: false })
      this.load()
      wx.showToast({ title: '已加入「' + r.team.name + '」', icon: 'none' })
    })
  },

  /* ---------------- 团队操作 ---------------- */

  tapTeam(e) {
    const that = this
    const u = this.data.user
    const ds = e.currentTarget.dataset
    if (!u) return

    const isAdmin = ds.admin === true || ds.admin === 'true'
    const items = ['切换到这个团队']
    if (isAdmin) items.push('管理成员')
    items.push('退出团队')

    wx.showActionSheet({
      itemList: items,
      success(res) {
        const pick = items[res.tapIndex]

        if (pick === '切换到这个团队') {
          account.setCurrentTeam(ds.code)
          perm.setTeamRole(ds.code, isAdmin)
          wx.showToast({ title: '已切到「' + ds.name + '」', icon: 'none' })
          return
        }

        if (pick === '管理成员') {
          that.manageMembers(ds.code, ds.name)
          return
        }

        if (pick === '退出团队') {
          wx.showModal({
            title: '退出「' + ds.name + '」？',
            content: '退出后看不到团队账本。你记的账还在。',
            confirmText: '退出',
            confirmColor: '#FF3B30',
            success(m) {
              if (!m.confirm) return
              account.leaveTeam(u.code, ds.code).then(r2 => {
                if (!r2.ok) {
                  that.setData({ tipShow: true, tipText: r2.msg })
                  return
                }
                if (account.currentTeam() === ds.code) account.setCurrentTeam('')
                that.load()
              })
            }
          })
        }
      }
    })
  },

  manageMembers(teamCode, teamName) {
    const that = this
    account.listMembers(teamCode).then(r => {
      if (!r.ok) {
        that.setData({ tipShow: true, tipText: r.msg })
        return
      }
      if (!r.members.length) {
        wx.showToast({ title: '还没有成员', icon: 'none' })
        return
      }
      wx.showActionSheet({
        itemList: r.members.map(m => m.nick + (m.isAdmin ? '（管理员）' : '')),
        success(res) {
          const m = r.members[res.tapIndex]
          if (m) that.memberAction(teamCode, m)
        }
      })
    })
  },

  memberAction(teamCode, m) {
    const that = this
    const me = this.data.user
    if (m.code === (me && me.code)) {
      wx.showToast({ title: '这是你自己', icon: 'none' })
      return
    }
    wx.showActionSheet({
      itemList: [m.isAdmin ? '取消管理员' : '设为管理员', '移出团队'],
      success(res) {
        if (res.tapIndex === 0) {
          account.setRole(teamCode, m.code, m.isAdmin ? 'member' : 'admin').then(r => {
            if (!r.ok) that.setData({ tipShow: true, tipText: r.msg })
            else that.load()
          })
        } else {
          wx.showModal({
            title: '移出「' + m.nick + '」？',
            content: '他的账单不会删除。',
            confirmText: '移出',
            confirmColor: '#FF3B30',
            success(mm) {
              if (!mm.confirm) return
              account.removeMember(teamCode, m.code).then(r => {
                if (!r.ok) that.setData({ tipShow: true, tipText: r.msg })
                else that.load()
              })
            }
          })
        }
      }
    })
  },

  /* ---------------- 其他 ---------------- */

  goPoster() {
    wx.navigateTo({ url: '/pages/poster/poster' })
  },

  goMoments() {
    wx.navigateTo({ url: '/pages/moments/moments' })
  },

  goHistory() {
    wx.switchTab({ url: '/pages/history/history' })
  },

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

  logout() {
    const that = this
    wx.showModal({
      title: '退出登录？',
      content: '退出后本机不再关联。云端数据还在，重新输账号码就能回来。',
      confirmText: '退出',
      confirmColor: '#FF3B30',
      success(res) {
        if (!res.confirm) return
        account.clear()
        that.load()
      }
    })
  }
})
