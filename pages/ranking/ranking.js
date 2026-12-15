const store = require('../../utils/store.js')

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
    newName: ''
  },

  onLoad() {
    this.setData({ playedDate: todayStr(), playedTime: nowTimeStr() })
  },

  onShow() {
    this.refresh()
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
    const pigeons = store.loadPigeons().map(p => Object.assign({}, p, {
      initial: (p.name || '鸽').slice(0, 1)
    }))
    this.setData({ matches, wins, pigeons })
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

  onKind(e) {
    const kind = e.currentTarget.dataset.k
    if (kind === this.data.kind) return
    this.setData({ kind })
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
