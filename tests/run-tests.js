/**
 * Node 逻辑测试：node tests/run-tests.js
 * 覆盖：接龙解析、本地账单上限、删除墓碑、改日期待重试不被覆盖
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

/* ---- 接龙解析 ---- */
const { parseJielong } = require('../utils/jielong.js')
assert.deepStrictEqual(
  parseJielong('#接龙\n周六晚7点 洛克公园\n1. 张三\n2、李四 🌹\n3) 王五（带朋友）\n4. 张三\n报名截止周五'),
  ['张三', '李四', '王五'])
assert.deepStrictEqual(parseJielong('没有编号的行\n随便聊聊'), [])
assert.deepStrictEqual(parseJielong(''), [])
console.log('接龙解析 ok')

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

  /* 场景4：接龙名单同步后保留（云端无此列） */
  Object.keys(store).forEach(k => delete store[k])
  remoteBills = [{ ts: 333, time: '2026-12-03 19:00', total: 100, people: 3 }]
  bill.replaceBills([{ ts: 333, time: '2026-12-03 19:00', total: 100, people: 3, participants: ['张三', '李四', '王五'] }])
  cloud.deleteBill = ts => {
    remoteBills = remoteBills.filter(b => String(b.ts) !== String(ts))
    return Promise.resolve({ ok: true })
  }
  await sync.sync()
  assert.deepStrictEqual(bill.loadBills()[0].participants, ['张三', '李四', '王五'])
  console.log('接龙名单保留 ok')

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
  assert.ok(report.reportText(r).includes('2026-12 羽毛球月报'))
  console.log('月度报表 ok')

  console.log('全部通过')
}

main().catch(e => { console.error(e); process.exit(1) })
