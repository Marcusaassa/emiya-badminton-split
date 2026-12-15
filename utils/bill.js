/**
 * 历史账单存取
 */

const BILL_KEY = 'emiya_bills'
/* 与云端 listBills 的 limit=500 对齐；单条账单很小，500 条远低于 storage 10MB 上限 */
const MAX_BILLS = 500

/* tabBar 上「账单」的位置 */
const BILL_TAB_INDEX = 1

function money(c) {
  return '¥' + (c / 100).toFixed(2)
}

function pad(n) {
  return n < 10 ? '0' + n : '' + n
}

function stamp(d) {
  const t = d || new Date()
  return (
    t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate()) +
    ' ' + pad(t.getHours()) + ':' + pad(t.getMinutes())
  )
}

function loadBills() {
  try {
    const list = wx.getStorageSync(BILL_KEY)
    return Array.isArray(list) ? list : []
  } catch (e) {
    return []
  }
}

function saveBills(list) {
  try {
    wx.setStorageSync(BILL_KEY, list.slice(0, MAX_BILLS))
  } catch (e) {
    // 忽略
  }
}

/* 数字指纹：同一单重复生成时不刷重复记录 */
function fingerprint(rec) {
  return [
    rec.duration, rec.specialHours, rec.people, rec.court, rec.ballCount,
    rec.ballPrice, rec.waterEach, rec.special, rec.place || ''
  ].join('|')
}

/* ts 用毫秒时间戳当主键，撞车就 +1，保证明细页一定能取到唯一的那一单 */
function uniqueTs(list) {
  let ts = Date.now()
  const used = {}
  list.forEach(b => { used[Number(b.ts)] = true })
  while (used[ts]) ts += 1
  return ts
}

/* 新增或更新，返回这条记录 */
function addBill(rec) {
  const list = loadBills()
  const fp = fingerprint(rec)

  if (list.length && list[0].fp === fp) {
    list[0].time = stamp()
    list[0].ts = uniqueTs(list.slice(1))
    saveBills(list)
    return list[0]
  }

  const ts = uniqueTs(list)
  const id = ts + '-' + Math.random().toString(36).slice(2, 7)
  const record = Object.assign({}, rec, {
    id,
    fp,
    ts,
    time: stamp()
  })
  list.unshift(record)
  saveBills(list)
  return record
}

function findBill(ts) {
  const list = loadBills()
  const key = String(ts)
  return list.filter(b => String(b.ts) === key || String(b.id) === key)[0] || null
}

function updateBill(ts, patch) {
  const list = loadBills()
  const key = String(ts)
  const i = list.findIndex(b => String(b.ts) === key || String(b.id) === key)
  if (i >= 0) {
    list[i] = Object.assign({}, list[i], patch)
    saveBills(list)
    return list[i]
  }
  return null
}

function removeBill(ts) {
  const key = String(ts)
  const list = loadBills().filter(b => String(b.ts) !== key && String(b.id) !== key)
  saveBills(list)
  return list
}

function clearBills() {
  saveBills([])
  return []
}

/* 整体替换（云端同步下来时用） */
function replaceBills(list) {
  const arr = Array.isArray(list) ? list.slice() : []
  arr.sort((a, b) => Number(b.ts) - Number(a.ts))
  saveBills(arr)
  return arr
}

/* 把单数显示成 tabBar 角标；非 tabBar 页面调用会失败，忽略即可 */
function syncBadge() {
  /* 角标只数当前空间（我的/当前团队）的账单，和列表口径一致，
     否则角标 25、列表 1 条，看着像丢账 */
  let team = ''
  try { team = require('./account.js').currentTeam() || '' } catch (e) {}
  const n = loadBills().filter(b => (b.teamCode || '') === team).length
  try {
    if (n > 0) {
      wx.setTabBarBadge({
        index: BILL_TAB_INDEX,
        text: n > 99 ? '99+' : String(n),
        fail() {}
      })
    } else {
      wx.removeTabBarBadge({ index: BILL_TAB_INDEX, fail() {} })
    }
  } catch (e) {
    // 忽略
  }
}

module.exports = {
  money,
  stamp,
  loadBills,
  addBill,
  findBill,
  updateBill,
  removeBill,
  clearBills,
  replaceBills,
  fingerprint,
  syncBadge
}
