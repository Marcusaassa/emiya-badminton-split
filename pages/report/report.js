const bill = require('../../utils/bill.js')
const account = require('../../utils/account.js')
const report = require('../../utils/report.js')

Page({
  data: {
    ym: '',
    r: null,
    trend: [],
    animated: false,
    totalShown: '¥0.00',
    donut: '',
    shares: []
  },

  onLoad() {
    this.setData({ ym: report.currentYm() })
    this.refresh()
  },

  onShow() {
    if (this.data.ym) this.refresh()
  },

  bills() {
    const cur = account.currentTeam()
    return bill.loadBills().filter(b => (b.teamCode || '') === cur)
  },

  refresh() {
    const ym = this.data.ym || report.currentYm()
    const list = this.bills()
    const r = report.monthlyReport(list, ym)
    const trend = report.trend(list, 6, ym)

    /* 费用占比环形图（conic-gradient） */
    const parts = [
      { label: '场地', icon: '/images/ic-court.png', val: r.court, text: r.courtText, color: '#007AFF' },
      { label: '羽毛球', icon: '/images/ic-ball.png', val: r.ball, text: r.ballText, color: '#34C759' },
      { label: '水', icon: '/images/ic-water.png', val: r.water, text: r.waterText, color: '#FF9500' }
    ]
    let acc = 0
    const segs = []
    parts.forEach(p => {
      const pct = r.total ? (p.val / r.total) * 100 : 0
      p.pctText = Math.round(pct) + '%'
      segs.push(p.color + ' ' + acc + '% ' + (acc + pct) + '%')
      acc += pct
    })
    const donut = r.total
      ? 'background: conic-gradient(' + segs.join(', ') + ');'
      : 'background: #E5E5EA;'

    this.setData({
      r,
      trend: trend.map(t => Object.assign({}, t, { h: 0 })),
      shares: parts,
      donut,
      animated: false,
      totalShown: '¥0.00'
    })

    /* 入场动画：柱子长高 + 总额滚动 */
    setTimeout(() => {
      this.setData({
        animated: true,
        trend: trend.map(t => Object.assign({}, t, { h: Math.max(4, t.pct) }))
      })
      this.countUp(r.total)
    }, 60)
  },

  countUp(target) {
    if (this._timer) clearInterval(this._timer)
    const steps = 24
    let i = 0
    this._timer = setInterval(() => {
      i += 1
      const v = Math.round((target * i) / steps)
      this.setData({ totalShown: '¥' + (v / 100).toFixed(2) })
      if (i >= steps) clearInterval(this._timer)
    }, 30)
  },

  shift(e) {
    const d = Number(e.currentTarget.dataset.d) || 0
    const ym = report.shiftYm(this.data.ym, d)
    if (ym > report.currentYm()) return
    this.setData({ ym })
    this.refresh()
  },

  copyReport() {
    if (!this.data.r || !this.data.r.count) {
      wx.showToast({ title: '这个月还没有账单', icon: 'none' })
      return
    }
    wx.setClipboardData({
      data: report.reportText(this.data.r),
      success: () => wx.showToast({ title: '月报已复制', icon: 'none' })
    })
  },

  exportCsv() {
    const ym = this.data.ym
    const list = this.bills().filter(b => report.ymOf(b.time) === ym)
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
          } else copyFallback()
        },
        fail: copyFallback
      })
    } catch (e) {
      copyFallback()
    }
  }
})
