const vocab = require('../../utils/vocab.js')

const TOPIC_ZH = {
  daily: '日常生活', work: '工作', travel: '旅行', economy: '钱', city: '城市',
  health: '健康食物', nature: '自然', society: '社交', sport: '运动',
  education: '学习', environment: '天气环境', technology: '科技', emotion: '情绪', thinking: '思考'
}

Page({
  data: {
    mode: 'card', /* card 卡片 / quiz 选义 */
    queue: [],
    pos: 0,
    cur: null,
    revealed: false,
    options: [],
    picked: '',
    stats: null,
    sessionDone: 0,
    finished: false
  },

  onLoad() {
    this.requeueCount = {}
    this.startSession(0)
  },

  onUnload() {
    if (this.audio) { this.audio.destroy(); this.audio = null }
  },

  startSession(extraNew) {
    const queue = vocab.buildQueue(Date.now(), extraNew)
    this.setData({
      queue,
      pos: 0,
      sessionDone: 0,
      finished: queue.length === 0,
      stats: vocab.stats(Date.now())
    })
    this.showCurrent()
  },

  showCurrent() {
    const { queue, pos } = this.data
    if (pos >= queue.length) {
      this.setData({ cur: null, finished: true, stats: vocab.stats(Date.now()) })
      return
    }
    const cur = Object.assign({}, queue[pos], { topicZh: TOPIC_ZH[queue[pos].topic] || queue[pos].topic })
    this.setData({
      cur,
      revealed: false,
      picked: '',
      options: this.data.mode === 'quiz' ? vocab.quizOptions(cur.idx) : []
    })
  },

  switchMode(e) {
    const mode = e.currentTarget.dataset.mode
    if (mode === this.data.mode) return
    this.setData({ mode }, () => this.showCurrent())
  },

  reveal() {
    if (!this.data.revealed) this.setData({ revealed: true })
  },

  /* 发音：有道词典音频。需小程序后台把 dict.youdao.com 加入
     downloadFile 合法域名后才能播放；未配置时明确提示，不假装可用。 */
  speak() {
    const cur = this.data.cur
    if (!cur) return
    if (!this.audio) {
      this.audio = wx.createInnerAudioContext()
      this.audio.onError(() => {
        wx.showToast({ title: '发音暂不可用，需后台配置音频域名', icon: 'none', duration: 2500 })
      })
    }
    this.audio.stop()
    this.audio.src = 'https://dict.youdao.com/dictvoice?audio=' +
      encodeURIComponent(cur.word.toLowerCase()) + '&type=2'
    this.audio.play()
  },

  grade(e) {
    const g = e.currentTarget.dataset.g
    this.applyGrade(g)
  },

  pickOption(e) {
    if (this.data.picked) return
    const m = e.currentTarget.dataset.m
    const right = m === this.data.cur.meaning
    this.setData({ picked: m, revealed: true })
    const that = this
    setTimeout(() => that.applyGrade(right ? 'know' : 'forgot'), 900)
  },

  applyGrade(g) {
    const cur = this.data.cur
    if (!cur) return
    vocab.grade(cur.idx, g, Date.now())
    const queue = this.data.queue.slice()
    /* 不认识：当天重学，排到队尾（每词每轮最多重排 2 次，防死循环） */
    if (g === 'forgot') {
      const n = this.requeueCount[cur.idx] || 0
      if (n < 2) {
        this.requeueCount[cur.idx] = n + 1
        queue.push(cur)
      }
    }
    this.setData({
      queue,
      pos: this.data.pos + 1,
      sessionDone: this.data.sessionDone + 1,
      stats: vocab.stats(Date.now())
    }, () => this.showCurrent())
  },

  learnMore() {
    this.requeueCount = {}
    this.startSession(10)
  }
})
