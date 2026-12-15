const grouping = require('../../utils/grouping.js')

const COLORS = ['#007AFF', '#34C759', '#FF9500', '#AF52DE', '#FF2D55', '#5AC8FA', '#FFCC00', '#8E8E93']
const PLAYERS_KEY = 'emiya_players'

Page({
  data: {
    players: [],          /* 预设名单 [{name, gender, rating, on}] */
    selCount: 0,
    groupCount: 2,
    rolling: false,
    flash: '',
    groups: [],
    /* 新增球员表单 */
    formName: '',
    formGender: 'M',
    formRating: 5
  },

  onLoad() {
    let players = []
    try { players = wx.getStorageSync(PLAYERS_KEY) || [] } catch (e) {}
    this.setData({ players, selCount: players.filter(p => p.on).length })
  },

  save() {
    try { wx.setStorageSync(PLAYERS_KEY, this.data.players) } catch (e) {}
    this.setData({ selCount: this.data.players.filter(p => p.on).length })
  },

  /* ---------------- 预设名单 ---------------- */
  onFormName(e) { this.setData({ formName: e.detail.value }) },
  onFormGender(e) { this.setData({ formGender: e.currentTarget.dataset.g }) },
  onFormRating(e) { this.setData({ formRating: Number(e.detail.value) }) },

  addPlayer() {
    const name = String(this.data.formName || '').trim()
    if (!name) {
      wx.showToast({ title: '先填名字', icon: 'none' })
      return
    }
    if (this.data.players.some(p => p.name === name)) {
      wx.showToast({ title: '名单里已经有他了', icon: 'none' })
      return
    }
    const players = this.data.players.concat([{
      name,
      gender: this.data.formGender,
      rating: this.data.formRating,
      on: true
    }])
    this.setData({ players, formName: '' })
    this.save()
  },

  togglePlayer(e) {
    const i = Number(e.currentTarget.dataset.i)
    const players = this.data.players.slice()
    players[i] = Object.assign({}, players[i], { on: !players[i].on })
    this.setData({ players })
    this.save()
  },

  removePlayer(e) {
    const i = Number(e.currentTarget.dataset.i)
    const p = this.data.players[i]
    wx.showModal({
      title: '删掉 ' + p.name + '？',
      content: '从预设名单移除',
      success: res => {
        if (!res.confirm) return
        const players = this.data.players.slice()
        players.splice(i, 1)
        this.setData({ players })
        this.save()
      }
    })
  },

  selectAll() {
    const allOn = this.data.players.every(p => p.on)
    const players = this.data.players.map(p => Object.assign({}, p, { on: !allOn }))
    this.setData({ players })
    this.save()
  },

  /* ---------------- 抽签 ---------------- */
  step(e) {
    const d = Number(e.currentTarget.dataset.d) || 0
    this.setData({ groupCount: Math.max(2, Math.min(8, this.data.groupCount + d)) })
  },

  draw() {
    const picked = this.data.players.filter(p => p.on)
    if (picked.length < this.data.groupCount) {
      wx.showToast({ title: '先选够人再抽', icon: 'none' })
      return
    }
    this.setData({ rolling: true, groups: [] })
    let ticks = 0
    const total = 18
    const tick = () => {
      ticks += 1
      this.setData({ flash: picked[Math.floor(Math.random() * picked.length)].name })
      if (ticks < total) {
        setTimeout(tick, 40 + ticks * 14)
      } else {
        const groups = grouping.balancedGroups(picked, this.data.groupCount)
          .map((members, i) => {
            const sum = members.reduce((s, p) => s + p.rating, 0)
            const males = members.filter(p => p.gender === 'M').length
            return {
              title: '第 ' + (i + 1) + ' 组',
              color: COLORS[i % COLORS.length],
              members: members.map(p => Object.assign({}, p, {
                icon: p.gender === 'M' ? '♂' : '♀',
                stars: '★'.repeat(Math.round(p.rating / 2))
              })),
              avg: (sum / members.length).toFixed(1),
              mix: males + '男' + (members.length - males) + '女',
              delay: (i * 0.12) + 's'
            }
          })
        this.setData({ rolling: false, flash: '', groups })
        wx.vibrateShort && wx.vibrateShort({ type: 'medium' })
      }
    }
    tick()
  },

  copyResult() {
    if (!this.data.groups.length) return
    const text = '🏸 分组结果\n' + this.data.groups
      .map(g => g.title + '（均分' + g.avg + '）：' +
        g.members.map(m => m.name + m.icon + m.rating).join('、'))
      .join('\n')
    wx.setClipboardData({
      data: text,
      success: () => wx.showToast({ title: '已复制，发群里吧', icon: 'none' })
    })
  }
})
