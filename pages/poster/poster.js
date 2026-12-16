const bill = require('../../utils/bill.js')
const store = require('../../utils/store.js')
const account = require('../../utils/account.js')
const poster = require('../../utils/poster.js')

const W = 750
const H = 1000

Page({
  data: { mode: 'annual', empty: '' },

  onLoad(q) {
    if (q && q.mode === 'wanted') this.setData({ mode: 'wanted' })
    if (q && q.mode === 'bill') {
      this._billTs = q.ts
      this.setData({ mode: 'bill' })
    }
  },

  onReady() { this.draw() },
  onShow() { if (this._ready) this.draw(); this._ready = true },

  onMode(e) {
    const mode = e.currentTarget.dataset.m
    if (mode === this.data.mode) return
    this.setData({ mode }, () => this.draw())
  },

  bills() {
    const cur = account.currentTeam()
    const all = bill.loadBills()
    const scoped = all.filter(b => (b.teamCode || '') === cur)
    return scoped.length ? scoped : all
  },

  avatarOf(name) {
    try {
      const map = wx.getStorageSync('emiya_avatars') || {}
      return map[name] || ''
    } catch (e) { return '' }
  },

  draw() {
    const query = wx.createSelectorQuery()
    query.select('#poster').fields({ node: true, size: true }).exec(res => {
      if (!res[0] || !res[0].node) return
      const canvas = res[0].node
      canvas.width = W
      canvas.height = H
      this._canvas = canvas
      const ctx = canvas.getContext('2d')
      if (this.data.mode === 'wanted') this.drawWanted(canvas, ctx)
      else if (this.data.mode === 'bill') this.drawBill(canvas, ctx)
      else this.drawAnnual(canvas, ctx)
    })
  },

  rr(ctx, x, y, w, h, r) {
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.arcTo(x + w, y, x + w, y + h, r)
    ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r)
    ctx.arcTo(x, y, x + w, y, r)
    ctx.closePath()
  },

  text(ctx, str, x, y, size, color, weight, align) {
    ctx.fillStyle = color
    ctx.font = (weight || 'normal') + ' ' + size + 'px sans-serif'
    ctx.textAlign = align || 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(str), x, y)
  },

  drawBill(canvas, ctx) {
    const rec = this._billTs ? bill.findBill(this._billTs) : null
    const st = poster.billStats(rec)
    const grad = ctx.createLinearGradient(0, 0, 0, H)
    grad.addColorStop(0, '#16264a')
    grad.addColorStop(1, '#0b1428')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, W, H)
    ctx.strokeStyle = '#c9a45c'
    ctx.lineWidth = 4
    ctx.strokeRect(28, 28, W - 56, H - 56)
    ctx.lineWidth = 1.5
    ctx.strokeRect(44, 44, W - 88, H - 88)
    if (!st) {
      this.text(ctx, '账单不见了', W / 2, H / 2, 40, '#f3e5c3', 'bold')
      return
    }
    this.text(ctx, '🏸', W / 2, 120, 64, '#fff')
    this.text(ctx, '本场账单', W / 2, 200, 52, '#f3e5c3', 'bold')
    this.text(ctx, 'E M I Y A 不 糊 涂', W / 2, 248, 24, '#c9a45c')
    this.text(ctx, '📍 ' + st.place + ' · ' + st.people + ' 人 · ' + st.duration + ' 小时', W / 2, 310, 30, '#e8edf7')
    this.text(ctx, st.time, W / 2, 352, 26, '#9fb0d0')

    const rows = [
      ['场地费', st.courtText],
      ['羽毛球', st.ballText],
      ['水费', st.waterText]
    ]
    let y = 440
    rows.forEach(r => {
      this.text(ctx, r[0], 110, y, 30, '#c9d4ec', 'normal', 'left')
      this.text(ctx, r[1], W - 110, y, 30, '#ffffff', 'bold', 'right')
      y += 58
    })
    ctx.strokeStyle = 'rgba(201,164,92,0.6)'
    ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(110, y - 18); ctx.lineTo(W - 110, y - 18); ctx.stroke()
    this.text(ctx, '合计', 110, y + 34, 34, '#f3e5c3', 'bold', 'left')
    this.text(ctx, st.totalText, W - 110, y + 34, 46, '#ffd98a', 'bold', 'right')
    y += 120
    st.groups.slice(0, 3).forEach(g => {
      this.text(ctx, g.label + ' ' + g.count + ' 人', 110, y, 30, '#c9d4ec', 'normal', 'left')
      this.text(ctx, '每人 ' + g.perHeadText, W - 110, y, 34, '#7ee2a8', 'bold', 'right')
      y += 56
    })
    this.text(ctx, 'AA 不糊涂，球场见 🏸', W / 2, H - 92, 26, '#9fb0d0')
  },

  drawAnnual(canvas, ctx) {
    const s = poster.annualStats(this.bills(), store.loadMatches(), store.loadPigeons(), new Date().getFullYear())
    this.setData({ empty: s.count === 0 && s.matches === 0 ? '今年还没有记录，先打一场再来生成海报' : '' })
    const g = ctx.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0, '#16264d'); g.addColorStop(0.6, '#0d1836'); g.addColorStop(1, '#0a1228')
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    ctx.strokeStyle = 'rgba(212,175,55,.85)'; ctx.lineWidth = 3
    this.rr(ctx, 28, 28, W - 56, H - 56, 28); ctx.stroke()
    ctx.strokeStyle = 'rgba(212,175,55,.35)'; ctx.lineWidth = 1.5
    this.rr(ctx, 42, 42, W - 84, H - 84, 22); ctx.stroke()

    this.text(ctx, '🏸', W / 2, 118, 64, '#fff')
    this.text(ctx, s.year + ' 年度战报', W / 2, 196, 58, '#f3d27a', 'bold')
    this.text(ctx, 'E M I Y A 不 糊 涂', W / 2, 248, 26, 'rgba(255,255,255,.65)')

    const cells = [
      [s.count + ' 场', '今年打球'],
      [s.totalText, '总花费'],
      [s.hours + ' 小时', '挥拍时长'],
      [s.balls + ' 个', '打废的球'],
      [s.perCapitaText, '人均每场'],
      [s.matches + ' 局', '记录比分']
    ]
    cells.forEach((c, i) => {
      const col = i % 3, row = Math.floor(i / 3)
      const x = 78 + col * 202, y = 310 + row * 150
      ctx.fillStyle = 'rgba(255,255,255,.07)'
      this.rr(ctx, x, y, 186, 128, 18); ctx.fill()
      this.text(ctx, c[0], x + 93, y + 46, 36, '#fff', 'bold')
      this.text(ctx, c[1], x + 93, y + 92, 24, 'rgba(255,255,255,.6)')
    })

    let y = 660
    const lines = []
    lines.push(['📍 主场', s.topPlace])
    if (s.bestMonth) lines.push(['🔥 最烧钱', s.bestMonth.month + '月 · ' + s.bestMonth.count + '场 · ' + s.bestMonth.totalText])
    if (s.champ) lines.push(['👑 年度球王', s.champ.name + ' · ' + s.champ.wins + '胜 · 净胜分 ' + (s.champ.points > 0 ? '+' : '') + s.champ.points])
    if (s.pigeonKing) lines.push(['🕊️ 年度鸽王', s.pigeonKing.name + ' · 放鸽子 ×' + s.pigeonKing.count])
    lines.forEach(l => {
      this.text(ctx, l[0], 96, y, 30, '#f3d27a', 'bold', 'left')
      this.text(ctx, l[1], W - 96, y, 30, '#fff', 'normal', 'right')
      y += 58
    })

    this.text(ctx, '明年继续，球场见 🏸', W / 2, H - 92, 30, 'rgba(255,255,255,.75)')
  },

  drawWanted(canvas, ctx) {
    const w = poster.wantedStats(store.loadPigeons())
    this.setData({ empty: w ? '' : '鸽子榜还是空的，暂时无人通缉 🎉' })
    ctx.fillStyle = '#e8d5ae'; ctx.fillRect(0, 0, W, H)
    const g = ctx.createRadialGradient(W / 2, H / 2, 200, W / 2, H / 2, 720)
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(101,67,33,.35)')
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    ctx.strokeStyle = '#5b3a1e'; ctx.lineWidth = 5
    ctx.strokeRect(30, 30, W - 60, H - 60)
    ctx.lineWidth = 1.5; ctx.strokeRect(46, 46, W - 92, H - 92)

    this.text(ctx, 'WANTED', W / 2, 128, 92, '#3d2712', 'bold')
    this.text(ctx, '通 缉 令', W / 2, 206, 44, '#5b3a1e', 'bold')

    const cx = W / 2, cy = 392, r = 118
    ctx.save()
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip()
    ctx.fillStyle = '#c9a86a'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2)
    this.text(ctx, w ? (w.name || '鸽').slice(0, 1) : '鸽', cx, cy + 6, 120, '#3d2712', 'bold')
    ctx.restore()
    ctx.strokeStyle = '#5b3a1e'; ctx.lineWidth = 4
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke()

    if (w) {
      const src = this.avatarOf(w.name)
      if (src) {
        const img = canvas.createImage()
        img.onload = () => {
          ctx.save()
          ctx.beginPath(); ctx.arc(cx, cy, r - 2, 0, Math.PI * 2); ctx.clip()
          ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2)
          ctx.restore()
        }
        img.src = src
      }
      this.text(ctx, w.name, W / 2, 566, 56, '#3d2712', 'bold')
      this.text(ctx, '放鸽子 × ' + w.count, W / 2, 626, 34, '#8a3324', 'bold')
      let y = 692
      w.crimes.forEach(c => {
        this.text(ctx, '罪名：' + c, W / 2, y, 29, '#5b3a1e')
        y += 46
      })
      this.text(ctx, '悬赏：请全队喝水 × ' + w.reward + ' 元', W / 2, H - 108, 34, '#8a3324', 'bold')
    } else {
      this.text(ctx, '天下无鸽', W / 2, 580, 52, '#3d2712', 'bold')
      this.text(ctx, '全队出勤率 100%', W / 2, 644, 32, '#5b3a1e')
    }
    this.text(ctx, '— Emiya 羽毛球缉鸽队 —', W / 2, H - 62, 25, 'rgba(91,58,30,.75)')
  },

  toFile(cb) {
    if (!this._canvas) { wx.showToast({ title: '海报还没画好', icon: 'none' }); return }
    wx.canvasToTempFilePath({
      canvas: this._canvas,
      success: res => cb(res.tempFilePath),
      fail: () => wx.showToast({ title: '生成失败，再试一次', icon: 'none' })
    })
  },

  save() {
    this.toFile(path => {
      wx.saveImageToPhotosAlbum({
        filePath: path,
        success: () => wx.showToast({ title: '已保存到相册' }),
        fail: err => {
          if (String(err.errMsg || '').indexOf('auth') >= 0) {
            wx.showModal({
              title: '需要相册权限',
              content: '去设置里允许保存到相册',
              success: r => { if (r.confirm) wx.openSetting() }
            })
          } else wx.showToast({ title: '保存失败', icon: 'none' })
        }
      })
    })
  },

  share() {
    this.toFile(path => {
      if (wx.showShareImageMenu) {
        wx.showShareImageMenu({ path, fail: () => wx.previewImage({ urls: [path] }) })
      } else {
        wx.previewImage({ urls: [path] })
      }
    })
  }
})
