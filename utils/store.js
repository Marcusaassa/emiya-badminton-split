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
const cfg = require('./config.js')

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
  pushMatch(rec)
  return rec
}

function removeMatch(id) {
  write(MATCHES_KEY, loadMatches().filter(m => m.id !== id))
  markRankDeleted('matches', id)
  rankReq('matches?id=eq.' + encodeURIComponent(id), 'DELETE')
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
    pushPigeon(hit)
    return hit
  }
  const rec = { id: uid(), name: n, count: 1 }
  list.push(rec)
  write(PIGEONS_KEY, list)
  pushPigeon(rec)
  return rec
}

function bumpPigeon(id, delta) {
  const list = read(PIGEONS_KEY, [])
  const hit = list.filter(p => p.id === id)[0]
  if (!hit) return
  hit.count = Math.max(0, hit.count + delta)
  write(PIGEONS_KEY, list)
  pushPigeon(hit)
}

function removePigeon(id) {
  const hit = read(PIGEONS_KEY, []).filter(p => p.id === id)[0]
  write(PIGEONS_KEY, read(PIGEONS_KEY, []).filter(p => p.id !== id))
  if (hit) {
    markRankDeleted('pigeons', hit.name)
    const scope = rankScope()
    if (scope) rankReq('pigeons?team_code=eq.' + encodeURIComponent(scope) + '&name=eq.' + encodeURIComponent(hit.name), 'DELETE')
  }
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

/* ---------------- 排行榜云同步（matches / pigeons 表） ----------------
 * 按当前团队同步；没选团队时按个人账号同步。
 * 表还没建（404）时静默降级为纯本地，不影响使用。 */
const RANK_DELETED_KEY = 'emiya_rank_deleted'

function rankScope() {
  const team = account.currentTeam()
  if (team) return team
  const u = account.current()
  return u ? 'u:' + u.code : ''
}

function rankReq(path, method, data) {
  return new Promise(resolve => {
    if (!cfg.envId || !cfg.publicKey || typeof wx.request !== 'function') { resolve({ ok: false, status: 0 }); return }
    wx.request({
      url: 'https://' + cfg.envId + '.api.tcloudbasegateway.com/v1/rdb/rest/' + path,
      method: method || 'GET',
      header: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + cfg.publicKey,
        Prefer: 'return=representation,resolution=merge-duplicates'
      },
      data,
      timeout: cfg.timeout,
      success: res => resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, data: res.data }),
      fail: () => resolve({ ok: false, status: 0 })
    })
  })
}

function loadRankDeleted() {
  try { return wx.getStorageSync(RANK_DELETED_KEY) || { matches: [], pigeons: [] } }
  catch (e) { return { matches: [], pigeons: [] } }
}
function markRankDeleted(kind, key) {
  const d = loadRankDeleted()
  if (d[kind].indexOf(key) < 0) d[kind].push(key)
  try { wx.setStorageSync(RANK_DELETED_KEY, d) } catch (e) {}
}

function matchToRow(m, scope) {
  return {
    id: m.id, team_code: scope, a: m.a, a_score: m.aScore, b: m.b, b_score: m.bScore,
    win: m.win, played_at: m.playedAt || m.createdAt || 0, created_at: m.createdAt || 0
  }
}
function rowToMatch(r) {
  return {
    id: r.id, a: r.a, aScore: r.a_score, b: r.b, bScore: r.b_score, win: r.win,
    playedAt: Number(r.played_at) || 0, createdAt: Number(r.created_at) || 0
  }
}

/** 合并比分：并集，墓碑过滤。返回 {merged, toPush} */
function mergeMatches(local, remote, deletedIds) {
  const dead = {}
  ;(deletedIds || []).forEach(id => { dead[id] = 1 })
  const map = {}
  ;(remote || []).forEach(m => { if (!dead[m.id]) map[m.id] = m })
  const toPush = []
  ;(local || []).forEach(m => {
    if (dead[m.id]) return
    if (!map[m.id]) { map[m.id] = m; toPush.push(m) }
  })
  const merged = Object.keys(map).map(k => map[k])
    .sort((x, y) => (y.playedAt || y.createdAt) - (x.playedAt || x.createdAt))
  return { merged, toPush }
}

/** 合并鸽子：按名字取最大次数。返回 {merged, toPush} */
function mergePigeons(local, remote, deletedNames) {
  const dead = {}
  ;(deletedNames || []).forEach(n => { dead[n] = 1 })
  const map = {}
  ;(remote || []).forEach(p => { if (!dead[p.name]) map[p.name] = { id: p.id, name: p.name, count: p.count } })
  const toPush = []
  ;(local || []).forEach(p => {
    if (dead[p.name]) return
    if (!map[p.name]) { map[p.name] = p; toPush.push(p) }
    else if (p.count > map[p.name].count) { map[p.name] = Object.assign({}, map[p.name], { count: p.count }); toPush.push(map[p.name]) }
  })
  return { merged: Object.keys(map).map(k => map[k]), toPush }
}

/** 拉云端并合并回本地，本地独有的推上去。表不存在时 {ok:false,missing:true} */
function syncRanking() {
  const scope = rankScope()
  if (!scope) return Promise.resolve({ ok: false, msg: '未登录' })
  const enc = encodeURIComponent(scope)
  const dead = loadRankDeleted()
  return Promise.all([
    rankReq('matches?team_code=eq.' + enc + '&select=*&order=played_at.desc&limit=500'),
    rankReq('pigeons?team_code=eq.' + enc + '&select=*&limit=200')
  ]).then(([rm, rp]) => {
    if (rm.status === 404 || rp.status === 404) return { ok: false, missing: true, msg: '排行榜云表还没建' }
    if (!rm.ok || !rp.ok) return { ok: false, msg: '云同步失败' }
    const remoteMatches = (Array.isArray(rm.data) ? rm.data : []).map(rowToMatch)
    const remotePigeons = (Array.isArray(rp.data) ? rp.data : []).map(r => ({ id: r.id, name: r.name, count: r.count }))
    const mm = mergeMatches(loadMatches(), remoteMatches, dead.matches)
    const mp = mergePigeons(read(PIGEONS_KEY, []), remotePigeons, dead.pigeons)
    write(MATCHES_KEY, mm.merged)
    write(PIGEONS_KEY, mp.merged)
    const jobs = []
    if (mm.toPush.length) jobs.push(rankReq('matches', 'POST', mm.toPush.map(m => matchToRow(m, scope))))
    mp.toPush.forEach(p => jobs.push(rankReq('pigeons', 'POST', [{ id: p.id, team_code: scope, name: p.name, count: p.count }])))
    dead.matches.forEach(id => jobs.push(rankReq('matches?id=eq.' + encodeURIComponent(id), 'DELETE')))
    dead.pigeons.forEach(n => jobs.push(rankReq('pigeons?team_code=eq.' + enc + '&name=eq.' + encodeURIComponent(n), 'DELETE')))
    return Promise.all(jobs).then(() => ({ ok: true, matches: mm.merged.length, pigeons: mp.merged.length }))
  })
}

function pushMatch(m) {
  const scope = rankScope()
  if (!scope || !m) return
  rankReq('matches', 'POST', [matchToRow(m, scope)])
}
function pushPigeon(p) {
  const scope = rankScope()
  if (!scope || !p) return
  rankReq('pigeons', 'POST', [{ id: p.id, team_code: scope, name: p.name, count: p.count }])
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
  summary,
  syncRanking, mergeMatches, mergePigeons
}
