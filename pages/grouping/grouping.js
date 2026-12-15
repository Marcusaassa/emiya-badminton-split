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
    flipCount: 8,
    flippedCount: 0,
    dealing: false,
    matches: [],
    bye: null
  },

  onMode(e) {
    this.setData({ mode: e.currentTarget.dataset.m, groups: [], deck: [], matches: [], bye: null })
  },

  /* 翻牌：先定人数 */
  stepFlip(e) {
    const d = Number(e.currentTarget.dataset.d) || 0
    this.setData({ flipCount: Math.max(4, Math.min(24, this.data.flipCount + d)) })
  },

  /* 动画随机出牌：洗牌后逐张发到桌上（背面朝上） */
  startFlip() {
    const n = this.data.flipCount
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
    const cards = []
    const pairCount = Math.floor(n / 2)
    for (let i = 0; i < pairCount; i += 1) cards.push(letters[i], letters[i])
    if (n % 2) cards.push('★')
    const deck = grouping.shuffle(cards).map((letter, i) => ({
      id: i,
      letter,
      flipped: false,
      dealt: false,
      color: letter === '★' ? '#FF9500' : COLORS[letters.indexOf(letter) % COLORS.length]
    }))
    this.setData({ deck, flippedCount: 0, matches: [], bye: null, groups: [], dealing: true })
    /* 逐张发牌动画 */
    deck.forEach((c, i) => {
      setTimeout(() => {
        const d = this.data.deck.slice()
        if (!d[i]) return
        d[i] = Object.assign({}, d[i], { dealt: true })
        this.setData({ deck: d, dealing: i < deck.length - 1 })
      }, 90 * i)
    })
  },

  /* 每人自己点一张翻开，全部翻完才匹配 */
  flipCard(e) {
    if (this.data.dealing) return
    const id = Number(e.currentTarget.dataset.id)
    const deck = this.data.deck.slice()
    const card = deck[id]
    if (!card || card.flipped) return
    deck[id] = Object.assign({}, card, { flipped: true })
    const flippedCount = deck.filter(c => c.flipped).length
    wx.vibrateShort && wx.vibrateShort({ type: 'light' })
    this.setData({ deck, flippedCount })
    if (flippedCount >= deck.length) {
      setTimeout(() => this.matchPairs(deck), 600)
    }
  },

  /* 同字母成搭档，搭档之间随机配对手 */
  matchPairs(deck) {
    const letters = []
    let bye = false
    deck.forEach(c => {
      if (c.letter === '★') { bye = true; return }
      if (letters.indexOf(c.letter) < 0) letters.push(c.letter)
    })
    const pairs = grouping.shuffle(letters).map(letter => ({
      letter,
      color: COLORS['ABCDEFGHJKLMNPQRSTUVWXYZ'.indexOf(letter) % COLORS.length]
    }))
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
    let text = '🏸 翻牌对阵\n' + this.data.matches
      .map((m, i) => '第' + (i + 1) + '场：' + m.left.letter + '组' +
        (m.right ? ' VS ' + m.right.letter + '组' : '（待定）'))
      .join('\n')
    if (this.data.bye) text += '\n★ 轮空一位'
    wx.setClipboardData({
      data: text,
      success: () => wx.showToast({ title: '已复制，发群里吧', icon: 'none' })
    })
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
