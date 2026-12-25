/**
 * Node 逻辑测试：node tests/run-tests.js
 * 覆盖：本地账单上限、删除墓碑、改日期待重试不被覆盖
 */
const assert = require('assert')

/* ---- mock wx storage ---- */
const store = {}
global.wx = {
  getStorageSync: k => store[k],
  setStorageSync: (k, v) => { store[k] = v },
  setTabBarBadge() {},
  removeTabBarBadge() {}
}

/* ---- 本地上限 500 ---- */
const bill = require('../utils/bill.js')
const many = []
for (let i = 0; i < 520; i += 1) many.push({ ts: 1000000 + i, total: 100 })
bill.replaceBills(many)
assert.strictEqual(bill.loadBills().length, 500)
console.log('本地上限 500 ok')

/* ---- sync：改日期云端失败不被覆盖 + 删除墓碑 ---- */
const cloud = require('../utils/cloud.js')
let remoteBills = []
let updateShouldFail = false
cloud.ready = () => true
cloud.listBills = () => Promise.resolve({ ok: true, bills: remoteBills.map(b => Object.assign({}, b)) })
cloud.deleteBill = ts => {
  remoteBills = remoteBills.filter(b => String(b.ts) !== String(ts))
  return Promise.resolve({ ok: true })
}
cloud.insertBills = list => {
  remoteBills = remoteBills.concat(list)
  return Promise.resolve({ ok: true })
}
cloud.updateBill = (ts, patch) => {
  if (updateShouldFail) return Promise.resolve({ ok: false, msg: '网络不通' })
  remoteBills = remoteBills.map(b => (String(b.ts) === String(ts) ? Object.assign({}, b, patch) : b))
  return Promise.resolve({ ok: true })
}
cloud.clearBills = () => { remoteBills = []; return Promise.resolve({ ok: true }) }

/* ---- 删除入口可见性：个人账单可管，团队账单仅管理员 ---- */
const account = require('../utils/account.js')
const perm = require('../utils/perm.js')
account.setCurrentTeam('')
perm.setTeamRole('', false)
assert.strictEqual(perm.canManageRecord({ teamCode: '' }), true, '个人账单本人可删')
account.setCurrentTeam('TEAM1')
perm.setTeamRole('TEAM1', false)
assert.strictEqual(perm.canManageRecord({ teamCode: 'TEAM1' }), false, '团队普通成员看不到删除')
perm.setTeamRole('TEAM1', true)
assert.strictEqual(perm.canManageRecord({ teamCode: 'TEAM1' }), true, '团队管理员可删')
account.setCurrentTeam('')
perm.setTeamRole('', false)
console.log('删除入口权限 ok')

/* ---- 背单词：每日新词额度、间隔复习、选义选项 ---- */
const vocab = require('../utils/vocab.js')
const { WORDS } = require('../utils/words.js')
assert.ok(WORDS.length >= 600, '词库至少600词: ' + WORDS.length)
WORDS.forEach(w => assert.ok(w[0] && w[2] && w[3], '词条字段齐全: ' + w[0]))
Object.keys(store).forEach(k => delete store[k])
const now0 = new Date('2026-12-25T10:00:00').getTime()
const q1 = vocab.buildQueue(now0)
assert.strictEqual(q1.length, 20, '首日20个新词')
assert.strictEqual(q1[0].word, 'Australia', 'WHV必备词优先')
vocab.grade(q1[0].idx, 'know', now0)
vocab.grade(q1[1].idx, 'fuzzy', now0)
vocab.grade(q1[2].idx, 'forgot', now0)
const st1 = vocab.stats(now0)
assert.strictEqual(st1.learned, 3)
assert.strictEqual(st1.todayNew, 3)
assert.strictEqual(st1.streak, 1)
assert.strictEqual(st1.queueLeft, 18, '17新词+1不认识重学')
/* 次日：模糊到期复习，认识的1天后也到期，新词额度重置 */
const now1 = now0 + 86400000
const q2 = vocab.buildQueue(now1)
assert.ok(q2.length >= 22, '次日含到期复习+20新词: ' + q2.length)
assert.ok(q2.some(w => w.idx === q1[1].idx), '模糊次日复习')
/* 认识多次间隔拉长 */
let c = vocab.grade(q1[0].idx, 'know', now1)
assert.strictEqual(c.level, 2)
assert.strictEqual(c.due, now1 + 3 * 86400000)
const opts = vocab.quizOptions(0, () => 0.42)
assert.strictEqual(opts.length, 4)
assert.ok(opts.includes(WORDS[0][2]), '选项含正确答案')
assert.strictEqual(new Set(opts).size, 4, '选项不重复')
Object.keys(store).forEach(k => delete store[k])
console.log('背单词 ok')

const sync = require('../utils/sync.js')

async function main() {
  /* 场景1：改日期云端保存失败 → 同步后本地新日期不被旧值覆盖，待重试留底 */
  Object.keys(store).forEach(k => delete store[k])
  remoteBills = [{ ts: 111, time: '2026-12-01 19:00', total: 100, people: 4 }]
  bill.replaceBills([{ ts: 111, time: '2026-12-05 19:00', total: 100, people: 4 }])
  updateShouldFail = true
  const r1 = await sync.patchOne(111, { time: '2026-12-05 19:00' })
  assert.strictEqual(r1.ok, false)
  assert.ok(sync.loadPendingPatches()['111'], '待重试应留底')
  await sync.sync()
  assert.strictEqual(bill.loadBills()[0].time, '2026-12-05 19:00', '新日期不应被云端旧值覆盖')
  assert.ok(sync.loadPendingPatches()['111'], '云端仍失败，待重试保留')

  /* 场景2：云端恢复 → 同步重试成功，待重试清掉，云端变新日期 */
  updateShouldFail = false
  await sync.sync()
  assert.strictEqual(remoteBills[0].time, '2026-12-05 19:00')
  assert.ok(!sync.loadPendingPatches()['111'], '重试成功应清掉待重试')
  console.log('改日期待重试 ok')

  /* 场景3：删除墓碑挡住复活 */
  Object.keys(store).forEach(k => delete store[k])
  remoteBills = [{ ts: 222, time: '2026-12-02 19:00', total: 100, people: 4 }]
  bill.replaceBills([{ ts: 222, time: '2026-12-02 19:00', total: 100, people: 4 }])
  cloud.deleteBill = () => Promise.resolve({ ok: false, msg: '网络不通' })
  bill.removeBill(222)
  await sync.removeOne(222)
  await sync.sync()
  assert.strictEqual(bill.loadBills().length, 0, '已删账单不应被拉回来')
  console.log('删除墓碑 ok')

  /* 场景5：月度报表与 CSV */
  const report = require('../utils/report.js')
  const bills = [
    { ts: 1, time: '2026-12-01 19:00', place: '洛克公园', people: 4, duration: 2, court: 12000, ballCount: 3, ball: 1800, water: 1200, total: 15000, participants: ['张三', '李四'] },
    { ts: 2, time: '2026-12-08 19:00', place: '洛克公园', people: 6, duration: 2, court: 12000, ballCount: 4, ball: 2400, water: 1800, total: 16200 },
    { ts: 3, time: '2026-11-20 19:00', place: '体育中心', people: 4, duration: 2, court: 10000, ballCount: 3, ball: 1800, water: 1200, total: 13000 }
  ]
  const r = report.monthlyReport(bills, '2026-12')
  assert.strictEqual(r.count, 2)
  assert.strictEqual(r.total, 31200)
  assert.strictEqual(r.people, 10)
  assert.strictEqual(r.perCapita, 3120)
  assert.strictEqual(r.topPlace, '洛克公园')
  assert.strictEqual(report.shiftYm('2026-12', 1), '2027-01')
  assert.strictEqual(report.shiftYm('2026-01', -1), '2025-12')
  const tr = report.trend(bills, 2, '2026-12')
  assert.deepStrictEqual(tr.map(x => x.total), [13000, 31200])
  assert.strictEqual(tr[1].pct, 100)
  const csv = report.toCSV(bills.filter(b => report.ymOf(b.time) === '2026-12'))
  assert.ok(csv.includes('2026-12-01 19:00,洛克公园,4,2,120.00,3,18.00,12.00,150.00,37.50,张三、李四'))
  assert.ok(report.reportText(r).includes('2026-12 羽毛球报表'))
  assert.strictEqual(report.yearlyReport(bills, 2026).total, 44200)
  assert.strictEqual(report.allReport(bills).count, 3)
  assert.strictEqual(report.yearTrend(bills, 2026).length, 12)
  assert.deepStrictEqual(report.allTrend(bills).map(x => x.label), ['2026'])
  console.log('月度报表 ok')

  /* 随机分组 */
  const grouping = require('../utils/grouping.js')
  assert.deepStrictEqual(grouping.parseNames('张三\n李四,王五、张三 赵六'), ['张三', '李四', '王五', '赵六'])
  const gs = grouping.splitGroups(['a','b','c','d','e','f','g'], 3, () => 0.5)
  assert.deepStrictEqual(gs.map(g => g.length).sort(), [2, 2, 3])
  assert.strictEqual(gs.flat().length, 7)
  /* 评分+性别均衡分组：8人(4男4女)分2组，应混双且总分接近 */
  const players = [
    { name: 'm1', gender: 'M', rating: 9 }, { name: 'm2', gender: 'M', rating: 7 },
    { name: 'm3', gender: 'M', rating: 5 }, { name: 'm4', gender: 'M', rating: 3 },
    { name: 'f1', gender: 'F', rating: 8 }, { name: 'f2', gender: 'F', rating: 6 },
    { name: 'f3', gender: 'F', rating: 4 }, { name: 'f4', gender: 'F', rating: 2 }
  ]
  for (let k = 0; k < 20; k += 1) {
    const bg = grouping.balancedGroups(players, 2)
    assert.strictEqual(bg.flat().length, 8)
    bg.forEach(g => {
      assert.strictEqual(g.filter(p => p.gender === 'M').length, 2)
      assert.strictEqual(g.filter(p => p.gender === 'F').length, 2)
    })
    const sums = bg.map(g => g.reduce((s, p) => s + p.rating, 0))
    assert.ok(Math.abs(sums[0] - sums[1]) <= 2, '总分接近: ' + sums)
  }
  console.log('随机分组 ok')

  /* Elo + K线 */
  const elo = require('../utils/elo.js')
  const ms = []
  for (let i = 0; i < 10; i += 1) {
    ms.push({ a: '强者', aScore: 21, b: '弱者', bScore: 10, playedAt: 1000 + i })
  }
  const { board } = elo.compute(ms)
  assert.strictEqual(board[0].name, '强者')
  assert.strictEqual(board[0].elo, 110)
  assert.strictEqual(board[1].elo, -110)
  assert.strictEqual(board[0].candles.length, 10)
  assert.strictEqual(board[0].candles[0].open, 0)
  assert.strictEqual(board[0].candles[0].close, 11)
  assert.ok(board[0].candles[9].close > board[0].candles[0].close)
  assert.strictEqual(board[0].streak, 10)
  assert.ok(elo.titleOf(0, 30).includes('羽神'))
  console.log('Elo K线 ok')

// 年度海报 / 通缉令
const poster = require('../utils/poster.js')
const _bills = [
  { time: '2026-03-01 20:00', total: 60000, court: 40000, ball: 15000, water: 5000, people: 6, ballCount: 8, duration: 2, place: '洛克公园' },
  { time: '2026-03-08 20:00', total: 50000, court: 35000, ball: 10000, water: 5000, people: 5, ballCount: 6, duration: 2, place: '洛克公园' }
]
const _as = poster.annualStats(_bills, [{ a: '阿强', aScore: 21, b: '小明', bScore: 10, win: 'a', playedAt: new Date('2026-03-01').getTime() }], [{ name: '鸽王', count: 3 }], 2026)
assert(_as.count === 2 && _as.totalText === '¥1100.00' && _as.champ.name === '阿强' && _as.champ.points === 11, 'annualStats')
assert(_as.pigeonKing.count === 3 && _as.bestMonth.month === 3, 'annualStats king/month')
const _w = poster.wantedStats([{ name: '鸽王', count: 3 }])
assert(_w.reward === 30 && _w.crimes.length === 4, 'wantedStats')
assert(poster.wantedStats([]) === null, 'wantedStats empty')
console.log('海报 ok')
const rankStore = require('../utils/store.js')
const _mm = rankStore.mergeMatches(
  [{ id: 'a', playedAt: 2 }, { id: 'b', playedAt: 1 }],
  [{ id: 'b', playedAt: 1 }, { id: 'c', playedAt: 3 }],
  ['c'])
assert(_mm.merged.length === 2 && _mm.toPush.length === 1 && _mm.toPush[0].id === 'a', 'mergeMatches')
const _mp = rankStore.mergePigeons(
  [{ id: '1', name: '甲', count: 5 }, { id: '2', name: '乙', count: 1 }],
  [{ id: '9', name: '甲', count: 3 }, { id: '8', name: '丙', count: 2 }],
  ['丙'])
assert(_mp.merged.length === 2 && _mp.merged.filter(p => p.name === '甲')[0].count === 5, 'mergePigeons')
console.log('排行榜合并 ok')
  console.log('全部通过')
}

main().catch(e => { console.error(e); process.exit(1) })
