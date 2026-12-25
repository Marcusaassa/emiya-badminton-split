/**
 * 背单词逻辑：每日新词 + 间隔复习（简化 FSRS/Leitner）
 * 进度只存本机 storage，不依赖云数据库。
 * 评分：know 认识 / fuzzy 模糊 / forgot 不认识
 * 认识按等级拉长间隔 1/3/7/14/30/60 天；模糊明天再见；不认识当天重学。
 */
const { WORDS } = require('./words.js')

const KEY = 'emiya_vocab_v1'
const NEW_PER_DAY = 20
const INTERVALS = [1, 3, 7, 14, 30, 60]
const DAY = 86400000

function dayKey(ts) {
  const d = new Date(ts)
  const p = n => (n < 10 ? '0' : '') + n
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
}

function load() {
  try {
    const s = wx.getStorageSync(KEY)
    if (s && s.cards) return s
  } catch (e) {}
  return { cards: {}, days: {} }
}

function save(state) {
  try { wx.setStorageSync(KEY, state) } catch (e) {}
}

function wordAt(i) {
  const w = WORDS[i]
  return { idx: i, word: w[0], ipa: w[1], meaning: w[2], example: w[3], exampleZh: w[4], topic: w[5] }
}

/* 今日队列：到期复习在前，新词补足每日额度（extraNew 可加学） */
function buildQueue(now, extraNew) {
  const state = load()
  const today = dayKey(now)
  const endOfToday = new Date(today + 'T23:59:59').getTime()
  const due = []
  Object.keys(state.cards).forEach(k => {
    const c = state.cards[k]
    if (c.due <= endOfToday) due.push(Number(k))
  })
  due.sort((a, b) => state.cards[a].due - state.cards[b].due)
  const learnedToday = (state.days[today] && state.days[today].new) || 0
  let quota = Math.max(0, NEW_PER_DAY - learnedToday) + (extraNew || 0)
  const fresh = []
  for (let i = 0; i < WORDS.length && quota > 0; i += 1) {
    if (!state.cards[i]) { fresh.push(i); quota -= 1 }
  }
  return due.concat(fresh).map(wordAt)
}

function grade(idx, g, now) {
  const state = load()
  const today = dayKey(now)
  const isNew = !state.cards[idx]
  const c = state.cards[idx] || { level: 0, reps: 0, lapses: 0, due: now }
  c.reps += 1
  c.last = now
  if (g === 'know') {
    c.level = Math.min(c.level + 1, INTERVALS.length)
    c.due = now + INTERVALS[c.level - 1] * DAY
  } else if (g === 'fuzzy') {
    c.level = Math.max(c.level, 1)
    c.due = now + DAY
  } else {
    c.level = 0
    c.lapses += 1
    c.due = now /* 当天重学，由页面重排到队尾 */
  }
  state.cards[idx] = c
  if (!state.days[today]) state.days[today] = { new: 0, review: 0 }
  if (isNew) state.days[today].new += 1
  else state.days[today].review += 1
  save(state)
  return c
}

function stats(now) {
  const state = load()
  const today = dayKey(now)
  const endOfToday = new Date(today + 'T23:59:59').getTime()
  let learned = 0
  let mastered = 0
  let dueToday = 0
  Object.keys(state.cards).forEach(k => {
    const c = state.cards[k]
    learned += 1
    if (c.level >= 4) mastered += 1
    if (c.due <= endOfToday) dueToday += 1
  })
  const d = state.days[today] || { new: 0, review: 0 }
  /* 连续天数：从今天（或昨天）往前数有学习记录的日子 */
  let streak = 0
  let cursor = now
  if (!state.days[dayKey(cursor)]) cursor -= DAY
  while (state.days[dayKey(cursor)]) { streak += 1; cursor -= DAY }
  const queueLeft = buildQueue(now).length
  return {
    total: WORDS.length,
    learned,
    mastered,
    dueToday,
    todayNew: d.new,
    todayReview: d.review,
    todayDone: d.new + d.review,
    streak,
    queueLeft
  }
}

/* 选义测验：给一个词生成 4 个中文释义选项（1 对 3 错，同主题优先） */
function quizOptions(idx, rand) {
  const r = rand || Math.random
  const me = wordAt(idx)
  const sameTopic = []
  const others = []
  for (let i = 0; i < WORDS.length; i += 1) {
    if (i === idx) continue
    if (WORDS[i][5] === me.topic) sameTopic.push(i)
    else others.push(i)
  }
  const pool = sameTopic.concat(others)
  const picks = []
  const usedMeanings = { [me.meaning]: true }
  const start = Math.floor(r() * pool.length)
  for (let k = 0; k < pool.length && picks.length < 3; k += 1) {
    const i = pool[(start + k * 37) % pool.length]
    const m = WORDS[i][2]
    if (!usedMeanings[m]) { usedMeanings[m] = true; picks.push(m) }
  }
  const options = picks.concat([me.meaning])
  for (let i = options.length - 1; i > 0; i -= 1) {
    const j = Math.floor(r() * (i + 1))
    const t = options[i]; options[i] = options[j]; options[j] = t
  }
  return options
}

module.exports = { buildQueue, grade, stats, quizOptions, wordAt, dayKey, NEW_PER_DAY, INTERVALS }
