const bill = require('../../utils/bill.js')
const mizong = require('../../utils/mizong.js')
const store = require('../../utils/store.js')
const sync = require('../../utils/sync.js')
const perm = require('../../utils/perm.js')

Page({
  data: {
    view: null,
    editDate: '',
    editTime: '',
    billLine: '不知道俺算的对不对',
    billPop: false,
    /* 个人账单本人可管；团队账单仅管理员。普通成员不露出改日期/删除入口 */
    canManage: false
  },

  onLoad(query) {
    const ts = query && query.ts
    const rec = ts ? bill.findBill(ts) : null

    if (!rec) {
      this.setData({ view: null })
      return
    }

    this.record = rec
    const parts = String(rec.time || '').split(' ')
    this.setData({
      canManage: perm.canManageRecord(rec),
      editDate: parts[0] || '',
      editTime: parts[1] || '20:00',
      billLine: '不知道俺算的对不对',
      view: {
        time: rec.time,
        people: rec.people,
        durationText: (rec.duration || 2) + ' 小时',
        place: rec.place || '',
        courtText: bill.money(rec.court),
        ballText: rec.ballCount + ' 个 × ' + bill.money(rec.ballPrice) + ' = ' + bill.money(rec.ball),
        waterText: bill.money(rec.waterEach) + ' × ' + rec.people + ' 人 = ' + bill.money(rec.water),
        totalText: bill.money(rec.total),
        groups: (rec.groups || []).map(g => ({
          label: g.label,
          count: g.count,
          perHeadText: bill.money(g.perHead),
          courtText: bill.money(g.court),
          ballText: bill.money(g.ball),
          waterText: bill.money(g.water)
        }))
      }
    })
  },

  /* 点玩偶换一句 */
  onTapBill() {
    const cur = this.data.billLine
    let next = cur
    let guard = 0
    while (next === cur && guard < 10) {
      next = mizong.pickBill()
      guard += 1
    }
    this.setData({ billLine: next, billPop: true })
    if (wx.vibrateShort) wx.vibrateShort({ type: 'light' })
    clearTimeout(this._popTimer)
    this._popTimer = setTimeout(() => this.setData({ billPop: false }), 480)
  },

  /* 把 "2026-11-27 20:18" 变成 "11月27日 周五 20:18" */
  niceTime(t) {
    const m = String(t || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/)
    if (!m) return t || ''
    const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    return Number(m[2]) + '月' + Number(m[3]) + '日 ' + (WEEK[d.getDay()] || '') +
      ' ' + m[4] + ':' + m[5]
  },

  /* 改日期/时间：记录晚了可以往前调，同步云端 */
  onEditDate(e) {
    this.applyTime(e.detail.value, this.data.editTime)
  },

  onEditTime(e) {
    this.applyTime(this.data.editDate, e.detail.value)
  },

  /* 快捷：往前推一天/一周 */
  shiftDay(e) {
    const days = Number(e.currentTarget.dataset.d) || 0
    const base = this.data.editDate
      ? new Date(this.data.editDate.replace(/-/g, '/'))
      : new Date()
    base.setDate(base.getDate() + days)
    const pad = n => (n < 10 ? '0' : '') + n
    const date = base.getFullYear() + '-' + pad(base.getMonth() + 1) + '-' + pad(base.getDate())
    this.applyTime(date, this.data.editTime)
  },

  applyTime(date, time) {
    const rec = this.record
    if (!rec || !date) return
    if (rec.teamCode && !perm.canEdit('修改日期')) return
    const newTime = date + ' ' + (time || '20:00')
    if (newTime === rec.time) return
    bill.updateBill(rec.ts, { time: newTime })
    rec.time = newTime
    const view = Object.assign({}, this.data.view, { time: newTime })
    this.setData({ editDate: date, editTime: time || '20:00', view })
    sync.patchOne(rec.ts, { time: newTime }).then(r => {
      wx.showToast({
        title: r && r.ok ? '日期已改' : '本地已改，云端稍后自动重试',
        icon: 'none'
      })
    })
  },

  goPoster() {
    if (!this.record) return
    wx.navigateTo({ url: '/pages/poster/poster?mode=bill&ts=' + this.record.ts })
  },

  copyDetail() {
    const rec = this.record
    if (!rec) return

    const g = rec.groups || []
    const people = rec.people || 0
    const dur = rec.duration || 2
    const HR = '──────────────'
    const L = []

    /* 抬头 */
    L.push('🗓 ' + this.niceTime(rec.time))
    let meta = dur + ' 小时 · ' + people + ' 人'
    if (rec.place) meta += ' · ' + rec.place
    L.push(meta)

    /* 每人应付（主角） */
    L.push('')
    if (g.length > 1) {
      L.push('💰 每人应付')
      g.forEach(x => {
        L.push('· ' + x.label + ' ' + x.count + ' 人　' + bill.money(x.perHead))
      })
    } else if (g.length === 1) {
      L.push('💰 每人 ' + bill.money(g[0].perHead))
    } else if (people > 0) {
      L.push('💰 每人 ' + bill.money(Math.round(rec.total / people)))
    }

    /* 费用明细 */
    L.push(HR)
    L.push('🏟 场地费   ' + bill.money(rec.court))
    L.push('🏸 羽毛球   ' + rec.ballCount + ' 个 × ' + bill.money(rec.ballPrice) +
      ' = ' + bill.money(rec.ball))
    L.push('💧 水费     ' + bill.money(rec.waterEach) + ' × ' + people +
      ' 人 = ' + bill.money(rec.water))
    L.push(HR)
    L.push('🧾 合计     ' + bill.money(rec.total))

    wx.setClipboardData({ data: L.join('\n') })
  },

  removeBill() {
    const rec = this.record
    if (!rec) return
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
        /* 关键：必须同步删云端。以前这里只删本地，
           回到账单页一同步，云端那条就被拉回来，看起来像没删掉。 */
        sync.removeOne(rec.ts).then(r => {
          wx.showToast({
            title: r && r.ok ? '已删除' : '本地已删，云端稍后自动重试',
            icon: 'none'
          })
          setTimeout(() => {
            wx.navigateBack({ delta: 1 })
          }, 400)
        })
      }
    })
  }
})
