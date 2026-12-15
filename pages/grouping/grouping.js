const grouping = require('../../utils/grouping.js')

const COLORS = ['#007AFF', '#34C759', '#FF9500', '#AF52DE', '#FF2D55', '#5AC8FA', '#FFCC00', '#8E8E93']
const LAST_KEY = 'emiya_grouping_names'

Page({
  data: {
    text: '',
    count: 0,
    groupCount: 2,
    rolling: false,
    flash: '',
    groups: []
  },

  onLoad() {
    try {
      const text = wx.getStorageSync(LAST_KEY) || ''
      if (text) this.setData({ text, count: grouping.parseNames(text).length })
    } catch (e) {}
  },

  onText(e) {
    const text = e.detail.value
    this.setData({ text, count: grouping.parseNames(text).length })
  },

  step(e) {
    const d = Number(e.currentTarget.dataset.d) || 0
    const groupCount = Math.max(2, Math.min(8, this.data.groupCount + d))
    this.setData({ groupCount })
  },

  draw() {
    const names = grouping.parseNames(this.data.text)
    if (names.length < this.data.groupCount) {
      wx.showToast({ title: '人数不够分 ' + this.data.groupCount + ' 组', icon: 'none' })
      return
    }
    try { wx.setStorageSync(LAST_KEY, this.data.text) } catch (e) {}
    this.setData({ rolling: true, groups: [] })

    /* 抽签动画：名字快速闪动，逐渐变慢 */
    let ticks = 0
    const total = 18
    const tick = () => {
      ticks += 1
      const pick = names[Math.floor(Math.random() * names.length)]
      this.setData({ flash: pick })
      if (ticks < total) {
        setTimeout(tick, 40 + ticks * 14)
      } else {
        const groups = grouping.splitGroups(names, this.data.groupCount)
          .map((members, i) => ({
            title: '第 ' + (i + 1) + ' 组',
            color: COLORS[i % COLORS.length],
            members,
            delay: (i * 0.12) + 's'
          }))
        this.setData({ rolling: false, flash: '', groups })
        wx.vibrateShort && wx.vibrateShort({ type: 'medium' })
      }
    }
    tick()
  },

  copyResult() {
    if (!this.data.groups.length) return
    const text = '🏸 分组结果\n' + this.data.groups
      .map(g => g.title + '：' + g.members.join('、'))
      .join('\n')
    wx.setClipboardData({
      data: text,
      success: () => wx.showToast({ title: '已复制，发群里吧', icon: 'none' })
    })
  }
})
