/**
 * 数据层
 *
 * ⚠️ 开放云数据时只改这个文件，页面不用动：
 *   'emiya_bills'    → 云数据库 bills 集合
 *   'emiya_matches'  → 云数据库 matches 集合（比分记录）
 *   'emiya_pigeons'  → 云数据库 pigeons 集合（鸽子记录）
 *   权限建议：所有用户可读、仅创建者可写
 */

const bill = require('./bill.js')
const account = require('./account.js')

const MATCHES_KEY = 'emiya_matches'
const PIGEONS_KEY = 'emiya_pigeons'

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
}

function read(key, fallback) {
  try {
    const v = wx.getStorageSync(key)
    return Array.isArray(v) ? v : fallback
  } catch (e) {
    return fallback
  }
}

function write(key, val) {
  try {
    wx.setStorageSync(key, val)
  } catch (e) {}
}

/* ---------------- 比分记录（A vs B） ---------------- */
function loadMatches() {
  return read(MATCHES_KEY, [])
}

function addMatch(a, aScore, b, bScore, playedAt) {
  const na = String(a || '').trim()
  const nb = String(b || '').trim()
  if (!na || !nb) return null
  const sa = toNum(aScore)
  const sb = toNum(bScore)
  const list = loadMatches()
  const rec = {
    id: uid(),
    a: na,
    aScore: sa,
    b: nb,
    bScore: sb,
    win: sa > sb ? 'a' : sa < sb ? 'b' : 'draw',
    playedAt: playedAt || Date.now(),
    createdAt: Date.now()
  }
  list.unshift(rec)
  write(MATCHES_KEY, list)
  return rec
}

function removeMatch(id) {
  write(MATCHES_KEY, loadMatches().filter(m => m.id !== id))
}

/** 从比分记录里算胜场：返回 [{name, wins, games}]，按胜场排 */
function winBoard() {
  const map = {}
  loadMatches().forEach(m => {
    ;[m.a, m.b].forEach(n => {
      map[n] = map[n] || { name: n, wins: 0, games: 0 }
      map[n].games += 1
    })
    if (m.win === 'a') map[m.a].wins += 1
    if (m.win === 'b') map[m.b].wins += 1
  })
  return Object.keys(map)
    .map(k => map[k])
    .sort((x, y) => y.wins - x.wins || y.games - x.games)
}

/* ---------------- 鸽子记录（名字 + 次数） ---------------- */
function loadPigeons() {
  return read(PIGEONS_KEY, []).sort((a, b) => b.count - a.count)
}

function addPigeon(name) {
  const n = String(name || '').trim()
  if (!n) return null
  const list = read(PIGEONS_KEY, [])
  const hit = list.filter(p => p.name === n)[0]
  if (hit) {
    hit.count += 1
    write(PIGEONS_KEY, list)
    return hit
  }
  const rec = { id: uid(), name: n, count: 1 }
  list.push(rec)
  write(PIGEONS_KEY, list)
  return rec
}

function bumpPigeon(id, delta) {
  const list = read(PIGEONS_KEY, [])
  const hit = list.filter(p => p.id === id)[0]
  if (!hit) return
  hit.count = Math.max(0, hit.count + delta)
  write(PIGEONS_KEY, list)
}

function removePigeon(id) {
  write(PIGEONS_KEY, read(PIGEONS_KEY, []).filter(p => p.id !== id))
}

/* ---------------- 汇总（账单页顶部） ---------------- */
function toNum(v) {
  const n = Number(String(v == null ? 0 : v).replace(/[^\d.-]/g, ''))
  return isNaN(n) ? 0 : n
}

function inPeriod(timeStr, mode) {
  const t = String(timeStr || '')
  const now = new Date()
  const y = String(now.getFullYear())
  const m = y + '-' + (now.getMonth() + 1 < 10 ? '0' : '') + (now.getMonth() + 1)
  if (mode === 'year') return t.slice(0, 4) === y
  return t.slice(0, 7) === m
}

/**
 * mode: 'month' | 'year'
 * 总支出 / 三类分项 / 场次 / 每人次 / 用球
 */
function summary(mode) {
  /* 只看当前选中空间的账（团队 or 我自己） */
  const team = account.currentTeam()
  const bills = bill.loadBills()
    .filter(b => (b.teamCode || '') === team)
    .filter(b => inPeriod(b.time, mode))
  let total = 0
  let people = 0
  let balls = 0
  let court = 0
  let ballFee = 0
  let water = 0
  let courts = 0

  bills.forEach(b => {
    total += b.total || 0
    people += Math.max(1, b.people || 1)
    balls += toNum(b.ballCount)
    court += b.court || 0
    courts += toNum(b.courtCount) || 1
    ballFee += b.ball || 0
    water += b.water || 0
  })

  const perCapita = people ? Math.round(total / people) : 0
  const avgPeople = bills.length ? Math.round((people / bills.length) * 10) / 10 : 0
  /* 编着玩的“超过全国 xx%” —— 场次越多越高，封顶 99 */
  const pct = Math.min(99, 45 + bills.length * 7)
  return {
    count: bills.length,
    total,
    totalText: bill.money(total),
    perCapita,
    perCapitaText: bill.money(perCapita),
    people,
    balls: Math.round(balls * 10) / 10,
    ballCountText: String(Math.round(balls * 10) / 10),
    courts,
    avgPeople,
    pct,
    courtText: bill.money(court),
    ballFeeText: bill.money(ballFee),
    waterText: bill.money(water)
  }
}

module.exports = {
  uid,
  loadMatches,
  addMatch,
  removeMatch,
  winBoard,
  loadPigeons,
  addPigeon,
  bumpPigeon,
  removePigeon,
  summary
}
