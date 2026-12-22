const store = require('../../utils/store.js')
const elo = require('../../utils/elo.js')

const AVATAR_KEY = 'emiya_avatars'
const MEDALS = ['🥇', '🥈', '🥉']

function pad(n) {
  return (n < 10 ? '0' : '') + n
}

function todayStr() {
  const d = new Date()
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}

function nowTimeStr() {
  const d = new Date()
  return pad(d.getHours()) + ':' + pad(d.getMinutes())
}

Page({
  data: {
    kind: 'score',
    matches: [],
    wins: [],
    pigeons: [],
    form: { a: '', aScore: '', bScore: '', b: '' },
    playedDate: '',
    playedTime: '',
    newName: '',
    /* Elo 榜 + K线 */
    board: [],
    attendance: [],
    podium: [],
    selected: '',
    selPlayer: null
  },

  onLoad() {
    this.setData({ playedDate: todayStr(), playedTime: nowTimeStr() })
  },

  onShow() {
    this.refresh()
    if (!this._syncing) {
      this._syncing = true
      store.syncRanking().then(r => {
        this._syncing = false
        if (r && r.ok) this.refresh()
      })
    }
  },

  refresh() {
    const matches = store.loadMatches()
      .slice()
      .sort((x, y) => (y.playedAt || y.createdAt) - (x.playedAt || x.createdAt))
      .map(m => ({
      id: m.id,
      a: m.a,
      b: m.b,
      aScore: m.aScore,
      bScore: m.bScore,
      win: m.win,
      dateText: this.stamp(m.playedAt || m.createdAt)
    }))
    const wins = store.winBoard().filter(w => w.wins > 0).slice(0, 5)
    const avatars = this.loadAvatars()
    const pigeons = store.loadPigeons().map(p => Object.assign({}, p, {
      initial: (p.name || '鸽').slice(0, 1),
      avatar: avatars[p.name] || ''
    }))
    const { board } = elo.compute(store.loadMatches())
    const decorated = board.map((pl, i) => Object.assign({}, pl, {
      rank: i + 1,
      medal: MEDALS[i] || '',
      initial: (pl.name || '?').slice(0, 1),
      avatar: avatars[pl.name] || '',
      deltaText: (pl.lastDelta > 0 ? '▲+' : pl.lastDelta < 0 ? '▼' : '—') + (pl.lastDelta || ''),
      deltaCls: pl.lastDelta > 0 ? 'up' : pl.lastDelta < 0 ? 'down' : '',
      streakText: pl.streak >= 3 ? '🔥' + pl.streak + '连胜' : pl.streak <= -3 ? '🧊' + (-pl.streak) + '连败' : ''
    }))
    const selected = this.data.selected && decorated.some(pl => pl.name === this.data.selected)
      ? this.data.selected
      : (decorated[0] ? decorated[0].name : '')
    const selPlayer = decorated.filter(pl => pl.name === selected)[0] || null
    const attMap = {}
    store.loadMatches().forEach(m => {
      ;[m.a, m.b].forEach((name, i) => {
        if (!name) return
        const row = attMap[name] || (attMap[name] = { name, games: 0, wins: 0, losses: 0, last: 0 })
        row.games += 1
        const won = (i === 0 && m.win === 'a') || (i === 1 && m.win === 'b')
        if (m.win) { if (won) row.wins += 1; else row.losses += 1 }
        row.last = Math.max(row.last, m.playedAt || m.createdAt || 0)
      })
    })
    const attendance = Object.values(attMap)
      .sort((x, y) => y.games - x.games || y.last - x.last)
      .map((row, i) => Object.assign({}, row, {
        rank: i + 1, medal: MEDALS[i] || '',
        initial: (row.name || '?').slice(0, 1),
        avatar: avatars[row.name] || '',
        lastText: row.last ? this.stamp(row.last) : '—'
      }))
    this._board = decorated
    this.setData({
      matches: matches.map(m => Object.assign({}, m, {
        avatarA: avatars[m.a] || '', avatarB: avatars[m.b] || '',
        initialA: (m.a || '?').slice(0, 1), initialB: (m.b || '?').slice(0, 1)
      })),
      wins, pigeons, attendance,
      board: decorated,
      podium: decorated.slice(0, 3),
      selected, selPlayer
    }, () => this.drawKline())
  },

  /* 2026-11-25 21:30 -> 11-25 21:30（今年省略年份） */
  stamp(ts) {
    const d = new Date(ts || Date.now())
    const y = d.getFullYear()
    const now = new Date()
    const head = y === now.getFullYear() ? '' : y + '-'
    return head + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes())
  },

  goAnnual() { wx.navigateTo({ url: '/pages/poster/poster?mode=annual' }) },
  goWanted() { wx.navigateTo({ url: '/pages/poster/poster?mode=wanted' }) },

  onKind(e) {
    const kind = e.currentTarget.dataset.k
    if (kind === this.data.kind) return
    this.setData({ kind })
  },

  /* ---------------- 头像 ---------------- */
  loadAvatars() {
    try { return wx.getStorageSync(AVATAR_KEY) || {} } catch (e) { return {} }
  },

  /* 点头像上传：选图 -> 存到本地文件持久化 */
  uploadAvatar(e) {
    const name = e.currentTarget.dataset.name
    if (!name) return
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: res => {
        const tmp = res.tempFiles[0].tempFilePath
        const fs = wx.getFileSystemManager()
        const dest = wx.env.USER_DATA_PATH + '/avatar-' + encodeURIComponent(name) + '-' + Date.now() + '.jpg'
        fs.copyFile({
          srcPath: tmp,
          destPath: dest,
          success: () => {
            const avatars = this.loadAvatars()
            avatars[name] = dest
            try { wx.setStorageSync(AVATAR_KEY, avatars) } catch (err) {}
            this.refresh()
            wx.showToast({ title: name + ' 头像已更新', icon: 'none' })
          },
          fail: () => wx.showToast({ title: '保存失败，再试一次', icon: 'none' })
        })
      }
    })
  },

  selectPlayer(e) {
    const name = e.currentTarget.dataset.name
    if (!name || name === this.data.selected) return
    const selPlayer = (this._board || []).filter(pl => pl.name === name)[0] || null
    this.setData({ selected: name, selPlayer }, () => this.drawKline())
  },

  /* ---------------- K线图（canvas） ---------------- */
  drawKline() {
    const pl = this.data.selPlayer
    if (!pl || !pl.candles.length) return
    const query = wx.createSelectorQuery().in(this)
    query.select('#kline').fields({ node: true, size: true }).exec(res => {
      if (!res[0] || !res[0].node) return
      const canvas = res[0].node
      const ctx = canvas.getContext('2d')
      const dpr = (wx.getSystemInfoSync && wx.getSystemInfoSync().pixelRatio) || 2
      const W = res[0].width
      const H = res[0].height
      canvas.width = W * dpr
      canvas.height = H * dpr
      ctx.scale(dpr, dpr)
      ctx.clearRect(0, 0, W, H)

      const candles = pl.candles.slice(-30)
      const padL = 6, padR = 44, padT = 14
      const volH = 34
      const chartH = H - padT - volH - 18
      let hi = -Infinity, lo = Infinity, vmax = 1
      candles.forEach(c => {
        hi = Math.max(hi, c.high); lo = Math.min(lo, c.low); vmax = Math.max(vmax, c.vol)
      })
      const span = Math.max(10, hi - lo)
      hi += span * 0.08; lo -= span * 0.08
      const y = v => padT + (1 - (v - lo) / (hi - lo)) * chartH
      const step = (W - padL - padR) / candles.length
      const bw = Math.max(4, Math.min(16, step * 0.58))

      /* 网格 + 价位 */
      ctx.font = '10px sans-serif'
      for (let i = 0; i <= 3; i += 1) {
        const v = lo + ((hi - lo) * i) / 3
        const yy = y(v)
        ctx.strokeStyle = 'rgba(60,60,67,.12)'
        ctx.beginPath(); ctx.moveTo(padL, yy); ctx.lineTo(W - padR, yy); ctx.stroke()
        ctx.fillStyle = 'rgba(60,60,67,.55)'
        ctx.fillText(String(Math.round(v)), W - padR + 5, yy + 3)
      }
      /* 0 分线 */
      if (0 > lo && 0 < hi) {
        ctx.strokeStyle = 'rgba(212,175,55,.9)'
        ctx.setLineDash([4, 4])
        ctx.beginPath(); ctx.moveTo(padL, y(0)); ctx.lineTo(W - padR, y(0)); ctx.stroke()
        ctx.setLineDash([])
        ctx.fillStyle = 'rgba(184,134,11,.9)'
        ctx.fillText('0', W - padR + 5, y(0) - 4)
      }

      /* 蜡烛：涨红跌绿（A股风） */
      candles.forEach((c, i) => {
        const cx = padL + step * i + step / 2
        const up = c.close >= c.open
        const color = up ? '#FF2D55' : '#00B578'
        ctx.strokeStyle = color
        ctx.fillStyle = color
        ctx.beginPath(); ctx.moveTo(cx, y(c.high)); ctx.lineTo(cx, y(c.low)); ctx.stroke()
        const top = y(Math.max(c.open, c.close))
        const hgt = Math.max(2, Math.abs(y(c.open) - y(c.close)))
        ctx.fillRect(cx - bw / 2, top, bw, hgt)
        /* 成交量柱 */
        ctx.globalAlpha = 0.45
        const vh = (c.vol / vmax) * volH
        ctx.fillRect(cx - bw / 2, H - 14 - vh, bw, vh)
        ctx.globalAlpha = 1
      })

      /* MA5 均线 */
      ctx.strokeStyle = '#FF9500'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      let started = false
      candles.forEach((c, i) => {
        if (i < 4) return
        const ma = candles.slice(i - 4, i + 1).reduce((s, x) => s + x.close, 0) / 5
        const cx = padL + step * i + step / 2
        if (!started) { ctx.moveTo(cx, y(ma)); started = true } else ctx.lineTo(cx, y(ma))
      })
      ctx.stroke()
      ctx.lineWidth = 1

      /* 最后一根标注现价 */
      const last = candles[candles.length - 1]
      ctx.fillStyle = last.close >= last.open ? '#FF2D55' : '#00B578'
      ctx.font = 'bold 11px sans-serif'
      ctx.fillText(String(last.close), W - padR + 5, y(last.close) - 6)
    })
  },

  /* ---------------- 比分 ---------------- */
  onForm(e) {
    const k = e.currentTarget.dataset.k
    const form = Object.assign({}, this.data.form)
    form[k] = e.detail.value
    this.setData({ form })
  },

  onDate(e) {
    this.setData({ playedDate: e.detail.value })
  },

  onTime(e) {
    this.setData({ playedTime: e.detail.value })
  },

  useNow() {
    this.setData({ playedDate: todayStr(), playedTime: nowTimeStr() })
  },

  saveMatch() {
    const f = this.data.form
    if (!String(f.a).trim() || !String(f.b).trim()) {
      wx.showToast({ title: '两边名字都要填', icon: 'none' })
      return
    }
    if (String(f.aScore).trim() === '' || String(f.bScore).trim() === '') {
      wx.showToast({ title: '比分两边都要填', icon: 'none' })
      return
    }

    /* 'YYYY-MM-DD' + 'HH:mm' -> 时间戳 */
    const parts = String(this.data.playedDate).split('-')
    const tparts = String(this.data.playedTime || '00:00').split(':')
    const at = new Date(
      Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]),
      Number(tparts[0]) || 0, Number(tparts[1]) || 0
    ).getTime()

    store.addMatch(f.a, f.aScore, f.b, f.bScore, at)
    this.setData({ form: { a: '', aScore: '', bScore: '', b: '' } })
    this.refresh()
    wx.showToast({ title: '已记一场', icon: 'none' })
  },

  delMatch(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '删除这场比分？',
      content: '删掉后胜场统计也会变',
      confirmText: '删除',
      confirmColor: '#FF3B30',
      success: res => {
        if (!res.confirm) return
        store.removeMatch(id)
        this.refresh()
      }
    })
  },

  /* ---------------- 鸽子 ---------------- */
  onNewName(e) {
    this.setData({ newName: e.detail.value })
  },

  addPigeon() {
    const n = String(this.data.newName || '').trim()
    if (!n) {
      wx.showToast({ title: '先填名字', icon: 'none' })
      return
    }
    store.addPigeon(n)
    this.setData({ newName: '' })
    this.refresh()
  },

  bump(e) {
    const id = e.currentTarget.dataset.id
    const d = Number(e.currentTarget.dataset.d) || 0
    store.bumpPigeon(id, d)
    this.refresh()
  },

  delPigeon(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '删除这条？',
      content: '这人从鸽子榜里移除',
      confirmText: '删除',
      confirmColor: '#FF3B30',
      success: res => {
        if (!res.confirm) return
        store.removePigeon(id)
        this.refresh()
      }
    })
  }
})
