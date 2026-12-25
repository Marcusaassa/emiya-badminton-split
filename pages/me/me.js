const bill = require('../../utils/bill.js')
const account = require('../../utils/account.js')
const perm = require('../../utils/perm.js')
const version = require('../../utils/version.js')
const vocab = require('../../utils/vocab.js')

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
    needPwd: false,
    avatarEmoji: '🏸',
    avatarImg: '',
    avatarPicker: false,
    avatarPresets: ['🏸','🦊','🐼','🐯','🐰','🐸','🦁','🐨'],
    hasPwd: false,
    adminCount: 0,
    vocabSub: '每天 20 个新词，冲雅思 4.5',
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
    try {
      const s = vocab.stats(Date.now())
      this.setData({
        vocabSub: s.queueLeft > 0
          ? '今日待学 ' + s.queueLeft + ' 个 · 已学 ' + s.learned + '/' + s.total
          : '今日已完成 🎉 · 已学 ' + s.learned + '/' + s.total
      })
    } catch (e) {}
  },

  noop() {},

  pickAvatar() { this.setData({ avatarPicker: true }) },

  closeAvatarPicker() { this.setData({ avatarPicker: false }) },

  choosePreset(e) {
    const emoji = e.currentTarget.dataset.emoji
    try { wx.setStorageSync('emiya_my_avatar', { emoji }) } catch (err) {}
    this.setData({ avatarEmoji: emoji, avatarImg: '', avatarPicker: false })
  },

  uploadAvatar() {
    const that = this
    this.setData({ avatarPicker: false })
    wx.chooseImage({
      count: 1, sizeType: ['compressed'], sourceType: ['album', 'camera'],
      success(r) {
        const tmp = r.tempFilePaths && r.tempFilePaths[0]
        if (!tmp) return
        const dest = wx.env.USER_DATA_PATH + '/my-avatar-' + Date.now() + '.jpg'
        wx.getFileSystemManager().copyFile({
          srcPath: tmp, destPath: dest,
          success() {
            try { wx.setStorageSync('emiya_my_avatar', { img: dest }) } catch (err) {}
            that.setData({ avatarImg: dest })
          },
          fail() {
            try { wx.setStorageSync('emiya_my_avatar', { img: tmp }) } catch (err) {}
            that.setData({ avatarImg: tmp })
          }
        })
      },
      fail(err) {
        if (err && /cancel/.test(err.errMsg || '')) return
        wx.showToast({ title: '选图失败，再试一次', icon: 'none' })
      }
    })
  },

  onShareAppMessage(res) {
    const ds = (res && res.target && res.target.dataset) || {}
    if (ds.code) {
      return {
        title: '邀请你加入「' + (ds.name || '羽毛球团队') + '」，点开自动入队看账单 🏸',
        path: '/pages/index/index?join=' + ds.code
      }
    }
    const team = this.data.teams && this.data.teams[0]
    if (team) {
      return {
        title: '邀请你加入「' + team.name + '」，点开自动入队看账单 🏸',
        path: '/pages/index/index?join=' + team.code
      }
    }
    return { title: 'Emiya不糊涂 · 羽毛球记账', path: '/pages/index/index' }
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
    account.hasPassword(u.code).then(hasPwd => this.setData({ hasPwd }))
    try {
      const av = wx.getStorageSync('emiya_my_avatar') || {}
      this.setData({ avatarEmoji: av.emoji || '🏸', avatarImg: av.img || '' })
    } catch (e) {}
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
        pending: !!t.pending,
        pendingCount: 0,
        initial: (t.name || '?').slice(0, 1),
        emoji: ['🏸','🦊','🐼','🐯','🐰','🐸','🦁','🐨'][Math.abs(String(t.code).split('').reduce((a,c)=>a+c.charCodeAt(0),0)) % 8],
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
        this.setData({
          ['teams[' + i + '].memberCount']: r.members.filter(m => m.role !== 'pending').length,
          ['teams[' + i + '].pendingCount']: r.members.filter(m => m.role === 'pending').length
        })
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
        title: '你的 ID 已生成 🎉',
        content: r.user.code + '\n不用密码，本机已记住。换手机时在登录页输入这个 ID 就能进。可以在「我的」里改成好记的 ID，或设置密码。',
        confirmText: '复制 ID',
        cancelText: '知道了',
        success(res) {
          if (res.confirm) wx.setClipboardData({ data: r.user.code })
        }
      })
    })
  },

  toggleOld() { this.setData({ showOld: !this.data.showOld }) },

  doIdLogin() {
    if (this.data.busy) return
    this.setData({ busy: true, tipShow: false })
    const acc = this.data.acc
    const pwd = this.data.pwd
    const done = r => {
      this.setData({ busy: false })
      if (!r.ok) {
        if (r.needPwd) this.setData({ needPwd: true })
        this.setData({ tipShow: true, tipText: r.msg })
        return
      }
      this.setData({ pwd: '', needPwd: false })
      this.load()
      wx.showToast({ title: '欢迎回来', icon: 'none' })
    }
    if (this.data.needPwd && pwd) account.login(acc, pwd).then(done)
    else account.loginById(acc).then(done)
  },
  showRecovery() {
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
    if (!u) return
    wx.showModal({
      title: '设置密码',
      editable: true,
      placeholderText: '至少 6 位，设置后登录要输密码',
      success(res) {
        if (!res.confirm) return
        account.setPassword(u.code, String(res.content || '')).then(r => {
          if (!r.ok) { that.setData({ tipShow: true, tipText: r.msg }); return }
          that.setData({ hasPwd: true })
          wx.showToast({ title: '密码已设置', icon: 'none' })
        })
      }
    })
  },

  clearPassword() {
    const that = this
    const u = this.data.user
    if (!u) return
    wx.showModal({
      title: '取消密码？',
      content: '取消后，知道你的 ID 就能登录你的账号。',
      success(res) {
        if (!res.confirm) return
        account.setPassword(u.code, '').then(r => {
          if (!r.ok) { that.setData({ tipShow: true, tipText: r.msg }); return }
          that.setData({ hasPwd: false })
          wx.showToast({ title: '已改为免密', icon: 'none' })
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
        if (!that.data.hasPwd) {
          account.hasPassword(u.code).then(hasPwd => {
            if (!hasPwd) that.doChangeCode(newCode, '')
            else that.promptPwdForCode(newCode)
          })
          return
        }
        that.promptPwdForCode(newCode)
      }
    })
  },

  promptPwdForCode(newCode) {
    const that = this
    wx.showModal({
      title: '输入当前密码',
      editable: true,
      placeholderText: '改 ID 后密码不变，需要验证一次',
      success(r2) {
        if (!r2.confirm) return
        that.doChangeCode(newCode, String(r2.content || ''))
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
      wx.showToast({ title: r.pending ? '已提交申请，等管理员审核' : '已加入「' + r.team.name + '」', icon: 'none' })
    })
  },

  /* ---------------- 团队操作 ---------------- */

  tapTeam(e) {
    const that = this
    const u = this.data.user
    const ds = e.currentTarget.dataset
    if (!u) return

    const isAdmin = ds.admin === true || ds.admin === 'true'
    const team = (this.data.teams || []).filter(t => t.code === ds.code)[0] || {}
    if (team.pending) {
      wx.showModal({
        title: '等待审核 ⏳',
        content: '你已申请加入「' + ds.name + '」，管理员通过后就能看到团队账单。',
        showCancel: true, cancelText: '撤回申请', confirmText: '知道了',
        success(m) {
          if (!m.confirm) account.leaveTeam(u.code, ds.code).then(() => that.load())
        }
      })
      return
    }
    const items = ['切换到这个团队']
    if (isAdmin && team.pendingCount) items.push('审核申请（' + team.pendingCount + ' 人）')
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

        if (pick.indexOf('审核申请') === 0) {
          that.reviewPending(ds.code, ds.name)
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

  reviewPending(teamCode, teamName) {
    const that = this
    account.listMembers(teamCode).then(r => {
      if (!r.ok) { that.setData({ tipShow: true, tipText: r.msg }); return }
      const pend = r.members.filter(m => m.role === 'pending')
      if (!pend.length) { wx.showToast({ title: '没有待审核申请', icon: 'none' }); that.load(); return }
      wx.showActionSheet({
        itemList: pend.map(m => m.nick + ' 申请加入'),
        success(res) {
          const m = pend[res.tapIndex]
          if (!m) return
          wx.showActionSheet({
            itemList: ['✅ 通过，加入团队', '❌ 拒绝'],
            success(r2) {
              const act = r2.tapIndex === 0
                ? account.setRole(teamCode, m.code, 'member')
                : account.removeMember(teamCode, m.code)
              act.then(rr => {
                if (!rr.ok) that.setData({ tipShow: true, tipText: rr.msg })
                else {
                  wx.showToast({ title: r2.tapIndex === 0 ? '已通过' : '已拒绝', icon: 'none' })
                  that.load()
                }
              })
            }
          })
        }
      })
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
        itemList: r.members.map(m => m.nick + (m.role === 'pending' ? '（待审核）' : m.isAdmin ? '（管理员）' : '')),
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

  goSettings() { wx.navigateTo({ url: '/pages/settings/settings' }) },

  goVocab() { wx.navigateTo({ url: '/pages/vocab/vocab' }) },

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
