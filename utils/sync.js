/**
 * 本地 ↔ 云端 同步
 *
 * 规则（简单但不会丢数据）：
 *   1. 打开页面：先把本地账单调出来显示（快）
 *   2. 后台拉云端：
 *      - 云端有、本地没有 → 补到本地
 *      - 本地有、云端没有 → 推到云端
 *      - 两边都有同一个 ts → 以云端为准
 *   3. 新增/删除/改日期：先改本地（立刻生效），再推云端（失败也不影响使用）
 *   4. 删除必须留「墓碑」（deletedTs）：光把本地删掉不够，
 *      下一次同步会把云端那条又拉回来；云端删除失败/还没删完时，
 *      本地那条还会被当成新账单重新推上云。墓碑在本地保留 30 天：
 *      同步时云端/本地只要命中墓碑就一律丢弃，并重试删云端，
 *      这样删掉的账单不会「复活」。
 *   5. 跨设备删除：记下上次同步时云端有哪些 ts（knownCloud）。
 *      本地有、云端没了、且上次同步时云端有 → 是别人在别的设备删的，
 *      本地跟着删，不许推回去；从没上过云的本地单才当新单推送。
 */

const bill = require('./bill.js')
const cloud = require('./cloud.js')

const LAST_SYNC_KEY = 'emiya_last_sync'
const DELETED_KEY = 'emiya_deleted_ts'
const KNOWN_CLOUD_KEY = 'emiya_known_cloud_ts'
const PENDING_PATCH_KEY = 'emiya_pending_patches'
const DELETED_KEEP_MS = 30 * 24 * 3600 * 1000

function lastSyncAt() {
  try {
    return Number(wx.getStorageSync(LAST_SYNC_KEY)) || 0
  } catch (e) {
    return 0
  }
}

function markSynced() {
  try {
    wx.setStorageSync(LAST_SYNC_KEY, Date.now())
  } catch (e) {}
}

/** 读墓碑表 { ts字符串: 删除时间戳 }，顺手清掉过期的 */
function loadDeleted() {
  let map = {}
  try {
    const raw = wx.getStorageSync(DELETED_KEY)
    if (raw && typeof raw === 'object') map = raw
  } catch (e) {}
  const cutoff = Date.now() - DELETED_KEEP_MS
  let changed = false
  Object.keys(map).forEach(k => {
    if (!(Number(map[k]) > cutoff)) {
      delete map[k]
      changed = true
    }
  })
  if (changed) saveDeleted(map)
  return map
}

function saveDeleted(map) {
  try {
    wx.setStorageSync(DELETED_KEY, map)
  } catch (e) {}
}

/** 给一单（或多单）立墓碑，先于任何云端请求执行 */
function markDeleted(tsList) {
  const map = loadDeleted()
  ;(Array.isArray(tsList) ? tsList : [tsList]).forEach(ts => {
    if (ts !== undefined && ts !== null && ts !== '') map[String(ts)] = Date.now()
  })
  saveDeleted(map)
  return map
}

function isDeleted(ts, map) {
  return !!(map || loadDeleted())[String(ts)]
}

/** 上次同步时云端存在的 ts 集合 { ts字符串: 1 } */
function loadKnownCloud() {
  try {
    const raw = wx.getStorageSync(KNOWN_CLOUD_KEY)
    if (raw && typeof raw === 'object') return raw
  } catch (e) {}
  return {}
}

function saveKnownCloud(tsList) {
  const map = {}
  ;(tsList || []).forEach(ts => { map[String(ts)] = 1 })
  try {
    wx.setStorageSync(KNOWN_CLOUD_KEY, map)
  } catch (e) {}
}

/** 待重试的云端修改 { ts字符串: { patch, at } }，如改日期云端保存失败时留底 */
function loadPendingPatches() {
  try {
    const raw = wx.getStorageSync(PENDING_PATCH_KEY)
    if (raw && typeof raw === 'object') return raw
  } catch (e) {}
  return {}
}

function savePendingPatches(map) {
  try {
    wx.setStorageSync(PENDING_PATCH_KEY, map)
  } catch (e) {}
}

function markPendingPatch(ts, patch) {
  const map = loadPendingPatches()
  map[String(ts)] = { patch: patch || {}, at: Date.now() }
  savePendingPatches(map)
}

function clearPendingPatch(ts) {
  const map = loadPendingPatches()
  if (map[String(ts)]) {
    delete map[String(ts)]
    savePendingPatches(map)
  }
}

/** 合并两边，返回 { merged, toPush }；命中墓碑的一律丢弃、不回推 */
function merge(local, remote, deletedMap, knownCloudMap) {
  const deleted = deletedMap || loadDeleted()
  const knownCloud = knownCloudMap || loadKnownCloud()
  const byTs = {}
  const merged = []

  ;(remote || []).forEach(r => {
    const k = String(r.ts)
    if (deleted[k]) return       /* 已删：云端残留也不拉回来 */
    byTs[k] = r
    merged.push(r)
  })

  const personal = []
  const toPush = []
  ;(local || []).forEach(l => {
    if (deleted[String(l.ts)]) return  /* 已删：本地残留不推回云端 */
    if (l.personal) {            /* 个人账单：留在本机，不推云端 */
      personal.push(l)
      return
    }
    const k = String(l.ts)
    if (byTs[k]) {               /* 云端已有，以云端为准 */
      if (l.participants && l.participants.length && !byTs[k].participants) {
        byTs[k].participants = l.participants
      }
      return
    }
    if (knownCloud[k]) return    /* 上次同步云端有、这次没了：已被别人在别的设备删掉，本地跟着删 */
    merged.push(l)
    toPush.push(l)
  })

  const all = merged.concat(personal)
  all.sort((a, b) => Number(b.ts) - Number(a.ts))
  return { merged: all, toPush }
}

/**
 * 双向同步，返回状态对象
 *   { ok, msg, pulled, pushed, total }
 */
function sync() {
  if (!cloud.ready()) {
    return Promise.resolve({ ok: false, code: 'NO_CONFIG', msg: '未配置云开发' })
  }

  const local = bill.loadBills()

  return cloud.listBills().then(r => {
    if (!r.ok) {
      return { ok: false, code: 'FAIL', msg: r.msg, local: local.length }
    }

    /* 合并前现读墓碑：同步进行中刚删的单也要拦住 */
    const deleted = loadDeleted()
    const remote = r.bills || []

    /* 云端还留着已删的单 → 重试删掉（失败也不影响本次合并，墓碑会挡住它） */
    const stale = remote.filter(b => deleted[String(b.ts)])
    const retryDelete = stale.length
      ? Promise.all(stale.map(b => cloud.deleteBill(b.ts)))
      : Promise.resolve([])

    /* 改日期等修改云端没存上 → 重试；重试前先把修改盖到云端副本上，
       免得合并时以云端旧值为准把本地改动冲掉 */
    const pending = loadPendingPatches()
    const pendingTs = Object.keys(pending).filter(ts => !deleted[ts])
    pendingTs.forEach(ts => {
      const row = remote.filter(b => String(b.ts) === ts)[0]
      if (row) Object.assign(row, pending[ts].patch)
      else clearPendingPatch(ts)   /* 云端已无此单（被删），待修改作废 */
    })
    const retryPatch = pendingTs.length
      ? Promise.all(pendingTs.map(ts =>
          cloud.updateBill(ts, pending[ts].patch).then(r => {
            if (r && r.ok) clearPendingPatch(ts)
          })))
      : Promise.resolve([])

    return Promise.all([retryDelete, retryPatch]).then(() => {
      const { merged, toPush } = merge(local, remote, deleted)
      const pulled = merged.length - local.length + toPush.length
      const aliveTs = remote
        .filter(b => !deleted[String(b.ts)])
        .map(b => b.ts)

      bill.replaceBills(merged)

      if (!toPush.length) {
        saveKnownCloud(aliveTs)
        markSynced()
        return { ok: true, pulled: Math.max(0, pulled), pushed: 0, total: merged.length }
      }

      /* 推送前先只记云端现有的；推成功了再把新单记进去，
         推失败时新单仍是「没上过云」，下次同步会重试推送而不是误判被删 */
      saveKnownCloud(aliveTs)
      return cloud.insertBills(toPush).then(u => {
        if (u.ok) {
          saveKnownCloud(aliveTs.concat(toPush.map(b => b.ts)))
          markSynced()
        }
        return {
          ok: u.ok,
          msg: u.ok ? '' : u.msg,
          pulled: Math.max(0, pulled),
          pushed: u.ok ? toPush.length : 0,
          total: merged.length
        }
      })
    })
  })
}

/** 新增一单后推云端（异步，不阻塞） */
function pushOne(rec) {
  if (rec && rec.personal) return Promise.resolve({ ok: true, skipped: true })
  if (!cloud.ready()) return Promise.resolve({ ok: false, code: 'NO_CONFIG' })
  return cloud.insertBill(rec)
}

/**
 * 删除后同步删云端。
 * 先立墓碑再发请求，返回云端删除结果 { ok, msg }；
 * 就算云端删失败，墓碑也会挡住它复活，下次同步自动重试。
 */
function removeOne(ts) {
  markDeleted(ts)
  if (!cloud.ready()) return Promise.resolve({ ok: true, skipped: true })
  return cloud.deleteBill(ts)
}

/** 改日期后同步改云端：先留底再发请求，失败下次同步自动重试且不被旧值覆盖 */
function patchOne(ts, patch) {
  markPendingPatch(ts, patch)
  if (!cloud.ready()) return Promise.resolve({ ok: true, skipped: true })
  return cloud.updateBill(ts, patch).then(r => {
    if (r && r.ok) clearPendingPatch(ts)
    return r
  })
}

/** 清空：本地 + 云端（先给本地所有单立墓碑，防云端清空失败后全部拉回来） */
function clearAll() {
  markDeleted(bill.loadBills().map(b => b.ts))
  bill.clearBills()
  if (!cloud.ready()) return Promise.resolve({ ok: true, skipped: true })
  return cloud.clearBills()
}

module.exports = {
  ready: cloud.ready,
  test: cloud.test,
  sync,
  pushOne,
  removeOne,
  patchOne,
  clearAll,
  lastSyncAt,
  markDeleted,
  isDeleted,
  loadDeleted,
  loadPendingPatches,
  merge
}
