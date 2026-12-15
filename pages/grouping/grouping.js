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
    formRating: 5,
    /* 翻牌模式 */
    mode: 'balance',
    deck: [],
    turn: 0,
    turnName: '',
    matches: [],
    bye: null
  },

  onMode(e) {
    this.setData({ mode: e.currentTarget.dataset.m, groups: [], deck: [], matches: [], bye: null })
  },

  /* 开始翻牌：每种字母两张，同字母为搭档，奇数一人轮空 */
  startFlip() {
    const picked = grouping.shuffle(this.data.players.filter(p => p.on))
    if (picked.length < 4) {
      wx.showToast({ title: '至少选 4 人', icon: 'none' })
      return
    }
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
    const cards = []
    const pairCount = Math.floor(picked.length / 2)
    for (let i = 0; i < pairCount; i += 1) {
      cards.push(letters[i], letters[i])
    }
    if (picked.length % 2) cards.push('★')
    const deck = grouping.shuffle(cards).map((letter, i) => ({
      id: i, letter, flipped: false, player: null, color: COLORS[letters.indexOf(letter) % COLORS.length] || '#FF9500'
    }))
    this._flipPlayers = picked
    this.setData({ deck, turn: 0, turnName: picked[0].name, matches: [], bye: null, groups: [] })
  },

  flipCard(e) {
    const id = Number(e.currentTarget.dataset.id)
    const deck = this.data.deck.slice()
    const card = deck[id]
    if (!card || card.flipped) return
    const player = this._flipPlayers[this.data.turn]
    deck[id] = Object.assign({}, card, { flipped: true, player })
    const turn = this.data.turn + 1
    wx.vibrateShort && wx.vibrateShort({ type: 'light' })
    if (turn >= this._flipPlayers.length) {
      this.setData({ deck, turn, turnName: '' })
      this.matchPairs(deck)
    } else {
      this.setData({ deck, turn, turnName: this._flipPlayers[turn].name })
    }
  },

  /* 同字母成搭档，搭档之间随机配对手 */
  matchPairs(deck) {
    const byLetter = {}
    let bye = null
    deck.forEach(c => {
      if (c.letter === '★') { bye = c.player; return }
      if (!byLetter[c.letter]) byLetter[c.letter] = []
      byLetter[c.letter].push(c.player)
    })
    const pairs = grouping.shuffle(Object.keys(byLetter).map(letter => ({
      letter,
      color: COLORS['ABCDEFGHJKLMNPQRSTUVWXYZ'.indexOf(letter) % COLORS.length],
      members: byLetter[letter].map(p => Object.assign({}, p, { icon: p.gender === 'M' ? '♂' : '♀' }))
    })))
    const matches = []
    for (let i = 0; i + 1 < pairs.length; i += 2) {
      matches.push({ left: pairs[i], right: pairs[i + 1], delay: (matches.length * 0.15) + 's' })
    }
    if (pairs.length % 2) {
      matches.push({ left: pairs[pairs.length - 1], right: null, delay: (matches.length * 0.15) + 's' })
    }
    this.setData({ matches, bye })
    wx.vibrateShort && wx.vibrateShort({ type: 'medium' })
  },

  copyMatches() {
    if (!this.data.matches.length) return
    const fmt = pair => pair.letter + '组 ' + pair.members.map(m => m.name).join('+')
    let text = '🏸 翻牌对阵\n' + this.data.matches
      .map((m, i) => '第' + (i + 1) + '场：' + fmt(m.left) + (m.right ? ' VS ' + fmt(m.right) : '（待定）'))
      .join('\n')
    if (this.data.bye) text += '\n轮空：' + this.data.bye.name
    wx.setClipboardData({
      data: text,
      success: () => wx.showToast({ title: '已复制，发群里吧', icon: 'none' })
    })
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
