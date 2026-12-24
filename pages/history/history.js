const bill = require('../../utils/bill.js')
const store = require('../../utils/store.js')
const quip = require('../../utils/quip.js')
const share = require('../../utils/share.js')
const sync = require('../../utils/sync.js')
const perm = require('../../utils/perm.js')
const account = require('../../utils/account.js')
const expire = require('../../utils/expire.js')
const report = require('../../utils/report.js')

function pad(n) {
  return (n < 10 ? '0' : '') + n
}

function ago(ts) {
  if (!ts) return ''
  const d = Math.floor((Date.now() - ts) / 1000)
  if (d < 60) return '刚刚'
  if (d < 3600) return Math.floor(d / 60) + ' 分钟前'
  if (d < 86400) return Math.floor(d / 3600) + ' 小时前'
  return Math.floor(d / 86400) + ' 天前'
}


const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

/* 把 "2026-11-26 16:18" 拆成好看的三段 */
function splitTime(t) {
  const m = String(t || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/)
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  const hh = Number(m[4])
  const dt = new Date(y, mo - 1, d)
  return {
    big: m[4] + ':' + m[5],
    dateText: mo + '月' + d + '日',
    week: WEEK[dt.getDay()] || '',
    year: y
  }
}

Page({
  data: {
    bills: [],
    mode: 'month',
    sum: { count: 0, totalText: '¥0.00', perCapitaText: '¥0.00' },
    quip: '',
    /* 团队切换 */
    teams: [],
    teamNames: ['我的'],
    teamIndex: 0,
    curTeamName: '我的',
    /* 权限：isAdmin 是团队角色；canManageBills 决定删除/清空/导入入口是否露出
       （个人空间本人可管，团队空间仅管理员，普通成员完全看不到删除） */
    isAdmin: false,
    canManageBills: true,
    isTeamSpace: false,
    /* 云同步 */
    cloudOn: false,
    cloudState: 'off',
    cloudText: '',
    /* 到期倒计时 */
    expireShow: false,
    expireText: '',
    expireUrgent: false,
    /* 改日期 */
    editIndex: -1,
    editDate: '',
    editTime: '',
    /* 导出 */
    exporting: false,
    selMap: {},
    selCount: 0,
    showCode: false,
    exportCode: '',
    exportFull: '',
    codeGrouped: '',
    codeMode: 'nums',
    /* 导入 */
    showImport: false,
    importText: '',
    /* 左滑删除：当前展开的那一单（ts，'' 表示都没展开） */
    openTs: '',
    /* 月度报表 */
    reportYm: '',
    report: null,
    trend: []
  },

  onShow() {
    this.loadTeams()
    this.runSync()
    this.checkExpire()
  },

  /* 加载「我的 + 我加入的团队」 */
  loadTeams() {
    const u = account.current()
    const cur = account.currentTeam()

    if (!u) {
      this.setData({
        teams: [], teamNames: ['我的'], teamIndex: 0,
        curTeamName: '我的', isAdmin: false
      })
      this.refresh()
      return
    }

    account.myTeams(u.code).then(r => {
      if (!r.ok) {
        this.refresh()
        return
      }
      const list = [{ code: '', name: '我的', isAdmin: false }]
        .concat(r.teams.map(t => ({ code: t.code, name: t.name, isAdmin: t.isAdmin })))

      let idx = 0
      for (let i = 0; i < list.length; i += 1) {
        if (list[i].code === cur) { idx = i; break }
      }
      const picked = list[idx]
      account.setCurrentTeam(picked.code)
      perm.setTeamRole(picked.code, picked.isAdmin)

      this.setData({
        teams: list,
        teamNames: list.map(t => t.name),
        teamIndex: idx,
        curTeamName: picked.name,
        isAdmin: picked.isAdmin
      })
      this.refresh()
    })
  },

  pickTeam() {
    const list = this.data.teams || []
    if (!list.length) return

    wx.showActionSheet({
      itemList: list.map(t => t.name),
      success: res => {
        const i = res.tapIndex
        const t = list[i]
        if (!t) return
        account.setCurrentTeam(t.code)
        perm.setTeamRole(t.code, t.isAdmin)
        this.setData({
          teamIndex: i,
          curTeamName: t.name,
          isAdmin: t.isAdmin
        })
        this.refresh()
      }
    })
  },

  /* 云开发到期倒计时，只在剩 30 天内显示 */
  checkExpire() {
    const i = expire.info()
    this.setData({
      expireShow: i.show,
      expireText: expire.text(),
      expireUrgent: !!(i.urgent || i.expired)
    })
  },

  tapExpire() {
    wx.showModal({
      title: '云开发快到期了',
      content: '到期日：' + require('../../utils/config.js').expireAt +
        '\\n\\n去腾讯云控制台 → 环境套餐 → 点续费就行。\\n\\n不续也不会丢数据：云端冻结后小程序自动退回本地模式，数字码照样能导出。',
      showCancel: false,
      confirmText: '知道了'
    })
  },

  /* ---------------- 云同步 ---------------- */
  runSync() {
    const on = sync.ready()
    if (!on) {
      this.setData({ cloudOn: false, cloudState: 'off', cloudText: '数据只存本机' })
      return
    }
    this.setData({ cloudOn: true, cloudState: 'syncing', cloudText: '同步中…' })
    sync.sync().then(r => {
      if (!r.ok) {
        this.setData({ cloudState: 'fail', cloudText: r.msg || '云端连不上，先用本地数据' })
        return
      }
      this.refresh()
      const bits = []
      if (r.pushed) bits.push('上传 ' + r.pushed + ' 单')
      if (r.pulled) bits.push('下载 ' + r.pulled + ' 单')
      this.setData({
        cloudState: 'ok',
        cloudText: (bits.length ? bits.join(' · ') : '已是最新') + ' · ' + ago(sync.lastSyncAt())
      })
    })
  },

  tapCloud() {
    if (!this.data.cloudOn) {
      wx.showModal({
        title: '云同步没开',
        content: '需要先在 utils/config.js 里填环境 ID 和 Publishable Key。要我告诉你步骤吗？',
        showCancel: false
      })
      return
    }
    this.runSync()
  },

  refresh() {
    const cur = account.currentTeam()
    const raw = bill.loadBills()
      .filter(b => (b.teamCode || '') === cur)
      .slice()
      .sort((a, b) => String(b.time || '').localeCompare(String(a.time || '')))

    const canManageBills = !cur || perm.isAdmin()
    const selMap = this.data.selMap
    const thisYear = new Date().getFullYear()
    const bills = raw.map(b => {
      const t = String(b.time || '')
      const s = splitTime(t) || {}
      const dateBig = s.dateText
        ? (s.year === thisYear ? s.dateText : s.year + '年' + s.dateText)
        : t

      return {
        ts: b.ts,
        canDelete: canManageBills,
        swipeX: canManageBills && String(b.ts) === String(this.data.openTs) ? -80 : 0,
        time: t,
        dateBig,
        dateText: s.dateText || '',
        weekText: s.week || '',
        place: b.place || '',
        totalText: bill.money(b.total),
        personal: !!b.personal,
        checked: !!selMap[b.ts],
        head:
          (b.duration || 2) + ' 小时 · ' + b.people + ' 人' +
          (b.place ? ' · ' + b.place : ''),
        cost:
          '场地 ' + bill.money(b.court) +
          ' · 球 ' + bill.money(b.ball) +
          ' · 水 ' + bill.money(b.water),
        perHeadText: b.people ? bill.money(Math.round(b.total / b.people)) : '',
        parts: (b.groups || []).map((g, gi) => ({
          key: 'g' + gi,
          label: g.label,
          count: g.count,
          perHeadText: bill.money(g.perHead)
        }))
      }
    })

    const sum = store.summary(this.data.mode)
    const ym = this.data.reportYm || report.currentYm()
    this.setData({
      bills,
      canManageBills,
      isTeamSpace: !!cur,
      openTs: canManageBills ? this.data.openTs : '',
      sum,
      quip: sum.count > 0 ? quip.pick(sum, this.data.mode) : '',
      reportYm: ym,
      report: report.monthlyReport(raw, ym),
      trend: report.trend(raw, 6, ym)
    })
    this.rawList = raw
    bill.syncBadge()
  },

  onMode(e) {
    const mode = e.currentTarget.dataset.m
    if (mode === this.data.mode) return
    const sum = store.summary(mode)
    this.setData({ mode, sum, quip: sum.count > 0 ? quip.pick(sum, mode) : '' })
  },

  openReport() {
    wx.navigateTo({ url: '/pages/report/report' })
  },

  /* ---------------- 月度报表 ---------------- */
  shiftReport(e) {
    const d = Number(e.currentTarget.dataset.d) || 0
    const ym = report.shiftYm(this.data.reportYm || report.currentYm(), d)
    if (ym > report.currentYm()) return
    this.setData({ reportYm: ym })
    this.refresh()
  },

  copyReport() {
    if (!this.data.report || !this.data.report.count) {
      wx.showToast({ title: '这个月还没有账单', icon: 'none' })
      return
    }
    wx.setClipboardData({
      data: report.reportText(this.data.report),
      success: () => wx.showToast({ title: '月报已复制', icon: 'none' })
    })
  },

  /* 导出当月 CSV：写临时文件分享，失败退回复制到剪贴板 */
  exportCsv() {
    const ym = this.data.reportYm || report.currentYm()
    const list = (this.rawList || []).filter(b => report.ymOf(b.time) === ym)
    if (!list.length) {
      wx.showToast({ title: '这个月还没有账单', icon: 'none' })
      return
    }
    const csv = report.toCSV(list)
    const copyFallback = () => {
      wx.setClipboardData({
        data: csv,
        success: () => wx.showToast({ title: 'CSV 已复制，粘到 Excel 即可', icon: 'none' })
      })
    }
    try {
      const fs = wx.getFileSystemManager()
      const path = wx.env.USER_DATA_PATH + '/emiya-' + ym + '.csv'
      fs.writeFile({
        filePath: path,
        data: csv,
        encoding: 'utf8',
        success: () => {
          if (wx.shareFileMessage) {
            wx.shareFileMessage({ filePath: path, fileName: 'emiya-' + ym + '.csv', fail: copyFallback })
          } else {
            copyFallback()
          }
        },
        fail: copyFallback
      })
    } catch (e) {
      copyFallback()
    }
  },

  /* 点一下换一句 */
  onQuip() {
    const sum = this.data.sum
    if (!sum.count) return
    this.setData({ quip: quip.pick(sum, this.data.mode) })
  },

  onTap(e) {
    /* 刚左滑完松手会连带触发 tap，别误进明细 */
    if (this._swipeEndAt && Date.now() - this._swipeEndAt < 350) return
    const i = Number(e.currentTarget.dataset.i)
    if (this.data.exporting) {
      this.toggleSel(i)
      return
    }
    const rec = (this.rawList || [])[i]
    if (!rec) return

    /* 这一单正展开着删除按钮：点一下先收起 */
    if (String(rec.ts) === String(this.data.openTs)) {
      this.setData({ openTs: '' })
      this.refresh()
      return
    }

    if (!perm.canManageRecord(rec)) {
      wx.navigateTo({ url: '/pages/bill/bill?ts=' + rec.ts })
      return
    }

    wx.showActionSheet({
      itemList: ['查看明细', '修改日期', '删除这一单'],
      success: res => {
        if (res.tapIndex === 0) {
          wx.navigateTo({ url: '/pages/bill/bill?ts=' + rec.ts })
        }
        if (res.tapIndex === 1) this.openEdit(i, rec)
        if (res.tapIndex === 2) this.remove(rec)
      }
    })
  },

  /* ---------------- 左滑删除 ---------------- */
  onTouchStart(e) {
    if (this.data.exporting || !this.data.canManageBills) return
    const i = Number(e.currentTarget.dataset.i)
    const rec = (this.rawList || [])[i]
    const t = e.touches && e.touches[0]
    if (!rec || !t) return
    this._swipe = {
      i,
      ts: rec.ts,
      startX: t.clientX,
      startY: t.clientY,
      baseX: String(rec.ts) === String(this.data.openTs) ? -80 : 0,
      x: String(rec.ts) === String(this.data.openTs) ? -80 : 0,
      horizontal: false,
      vertical: false
    }
  },

  onTouchMove(e) {
    const s = this._swipe
    const t = e.touches && e.touches[0]
    if (!s || !t || s.vertical) return
    const dx = t.clientX - s.startX
    const dy = t.clientY - s.startY
    if (!s.horizontal) {
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) {
        s.vertical = true   /* 上下滚动列表，不抢手势 */
        return
      }
      if (Math.abs(dx) > 8) s.horizontal = true
      else return
    }
    s.x = Math.max(-80, Math.min(0, s.baseX + dx))
    this.setData({ ['bills[' + s.i + '].swipeX']: s.x })
  },

  onTouchEnd() {
    const s = this._swipe
    this._swipe = null
    if (!s || !s.horizontal) return
    this._swipeEndAt = Date.now()
    /* 滑过一半就展开删除按钮，否则收起；同时只展开一单 */
    this.setData({ openTs: s.x < -40 ? s.ts : '' })
    this.refresh()
  },

  onSwipeDelete(e) {
    if (!this.data.canManageBills) return
    const i = Number(e.currentTarget.dataset.i)
    const rec = (this.rawList || [])[i]
    if (!rec) return
    this.setData({ openTs: '' })
    this.remove(rec)
  },

  /* ---------------- 导出 ---------------- */
  startExport() {
    if (!this.rawList || !this.rawList.length) {
      wx.showToast({ title: '还没有账单', icon: 'none' })
      return
    }
    const selMap = {}
    this.rawList.forEach(b => { selMap[b.ts] = true })
    this.setData({ exporting: true, selMap, selCount: this.rawList.length })
    this.refresh()
  },

  cancelExport() {
    this.setData({ exporting: false, selMap: {}, selCount: 0 })
    this.refresh()
  },

  toggleSel(i) {
    const rec = (this.rawList || [])[i]
    if (!rec) return
    const selMap = Object.assign({}, this.data.selMap)
    if (selMap[rec.ts]) delete selMap[rec.ts]
    else selMap[rec.ts] = true
    this.setData({ selMap, selCount: Object.keys(selMap).length })
    this.refresh()
  },

  selectAll() {
    const selMap = {}
    const all = this.data.selCount !== this.rawList.length
    if (all) this.rawList.forEach(b => { selMap[b.ts] = true })
    this.setData({ selMap, selCount: Object.keys(selMap).length })
    this.refresh()
  },

  doExport() {
    const picked = (this.rawList || []).filter(b => this.data.selMap[b.ts])
    if (!picked.length) {
      wx.showToast({ title: '先勾几单', icon: 'none' })
      return
    }
    const nums = share.encodeNums(picked)
    const full = share.encode(picked)
    this.setData({
      exporting: false,
      showCode: true,
      exportCode: nums,
      exportFull: full,
      codeGrouped: this.groupDigits(nums),
      codeMode: 'nums'
    })
    wx.setClipboardData({ data: nums })
  },

  /* 每 4 位空一格，读起来方便（复制时还是纯净的） */
  groupDigits(s) {
    const t = String(s || '')
    const out = []
    for (let i = 0; i < t.length; i += 4) out.push(t.substr(i, 4))
    return out.join(' ')
  },

  switchCode(e) {
    const mode = e.currentTarget.dataset.mode
    this.setData({ codeMode: mode })
  },

  closeCode() {
    this.setData({ showCode: false })
  },

  copyCode() {
    const mode = this.data.codeMode
    const data = mode === 'full' ? this.data.exportFull : this.data.exportCode
    wx.setClipboardData({ data })
    wx.showToast({ title: mode === 'full' ? '已复制详细版' : '已复制数字码', icon: 'none' })
  },

  /* ---------------- 导入 ---------------- */
  openImport() {
    this.setData({ showImport: true, importText: '' })
  },

  closeImport() {
    this.setData({ showImport: false })
  },

  onImportInput(e) {
    this.setData({ importText: e.detail.value })
  },

  pasteFromClip() {
    wx.getClipboardData({
      success: res => {
        if (res.data) this.setData({ importText: res.data })
        else wx.showToast({ title: '剪贴板是空的', icon: 'none' })
      }
    })
  },

  doImport() {
    if (!perm.canEdit('导入账单')) return
    const r = share.decodeAuto(this.data.importText)
    if (!r.ok) {
      wx.showToast({ title: r.msg, icon: 'none' })
      return
    }

    const existing = bill.loadBills()
    let added = 0
    let skipped = 0
    r.bills.forEach(b => {
      if (existing.some(e => share.sameBill(e, b))) {
        skipped += 1
        return
      }
      bill.addBill(b)
      added += 1
    })

    this.setData({ showImport: false, importText: '' })
    this.refresh()
    wx.showModal({
      title: '导入完成',
      content: '新增 ' + added + ' 单' + (skipped ? '，跳过 ' + skipped + ' 单（已存在）' : ''),
      showCancel: false,
      confirmText: '好'
    })
  },

  /* ---------------- 改日期 ---------------- */
  openEdit(i, rec) {
    const t = String(rec.time || '')
    const d = new Date()
    const today = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
    const date = t.slice(0, 10) || today
    const time = t.slice(11, 16) || pad(d.getHours()) + ':' + pad(d.getMinutes())
    this.setData({ editIndex: i, editDate: date, editTime: time })
  },

  onEditDate(e) {
    this.setData({ editDate: e.detail.value })
  },

  onEditTime(e) {
    this.setData({ editTime: e.detail.value })
  },

  saveEdit() {
    if (!perm.canEdit('修改日期')) return
    const i = this.data.editIndex
    const rec = (this.rawList || [])[i]
    if (!rec) return
    if (!this.data.editDate) {
      wx.showToast({ title: '先选个日期', icon: 'none' })
      return
    }
    const time = this.data.editDate + ' ' + this.data.editTime
    bill.updateBill(rec.ts, { time })
    this.setData({ editIndex: -1 })
    this.refresh()
    sync.patchOne(rec.ts, { time }).then(r => {
      wx.showToast({
        title: r && r.ok ? '日期已改' : '本地已改，云端稍后自动重试',
        icon: 'none'
      })
    })
  },

  closeEdit() {
    this.setData({ editIndex: -1 })
  },

  remove(rec) {
    /* 团队账单只有管理员能删；自己的个人账单随时能删 */
    if (rec.teamCode && !perm.canEdit('删除账单')) return
    wx.showModal({
      title: '删除这一单？',
      content: rec.time + '　' + bill.money(rec.total),
      confirmText: '删除',
      confirmColor: '#FF3B30',
      success: res => {
        if (!res.confirm) return
        bill.removeBill(rec.ts)
        this.setData({ openTs: '' })
        this.refresh()
        /* 等云端删完再报结果；删失败也别慌，墓碑会挡住它复活并在下次同步重试 */
        sync.removeOne(rec.ts).then(r => {
          wx.showToast({
            title: r && r.ok ? '已删除' : '本地已删，云端稍后自动重试',
            icon: 'none'
          })
        })
      }
    })
  },

  clearAll() {
    if (!perm.canEdit('清空账单')) return
    const hasCloud = this.data.cloudOn
    wx.showModal({
      title: '清空全部历史？',
      content: hasCloud ? '本地和云端的账单都会删掉，无法恢复。' : '删掉后无法恢复。',
      confirmText: '清空',
      confirmColor: '#FF3B30',
      success: res => {
        if (!res.confirm) return
        this.setData({ openTs: '' })
        /* sync.clearAll 会先立墓碑再清本地+云端，云端失败也不会把账单拉回来 */
        sync.clearAll().then(r => {
          this.refresh()
          wx.showToast({
            title: r && r.ok ? '已清空' : '本地已清空，云端稍后自动重试',
            icon: 'none'
          })
        })
      }
    })
  }
})
