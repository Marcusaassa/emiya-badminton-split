const bill = require('../../utils/bill.js')
const sync = require('../../utils/sync.js')
const account = require('../../utils/account.js')
const perm = require('../../utils/perm.js')
const jielong = require('../../utils/jielong.js')
const KEY = 'emiya_split_v2'

const DURATION_MIN = 1
const DURATION_MAX = 99

/* 时长选择器数据源：1 小时 … 99 小时 */
const DURATION_RANGE = []
for (let i = DURATION_MIN; i <= DURATION_MAX; i += 1) {
  DURATION_RANGE.push(i + ' 小时')
}

/* ---------------- 工具 ---------------- */
function toNum(v) {
  const n = parseFloat(String(v).replace(/[^\d.-]/g, ''))
  return isFinite(n) && n > 0 ? n : 0
}

function money(c) {
  return '¥' + (c / 100).toFixed(2)
}

function clampDuration(v) {
  let d = Math.round(v)
  if (!d) d = 2
  if (d < DURATION_MIN) d = DURATION_MIN
  if (d > DURATION_MAX) d = DURATION_MAX
  return d
}

/* 把 totalCents 按权重分完，总和严格相等 */
function splitCents(totalCents, weights) {
  const n = weights.length
  if (!n) return []
  const sumW = weights.reduce((a, b) => a + b, 0)
  if (totalCents <= 0 || sumW <= 0) return weights.map(() => 0)

  const raw = weights.map(w => (totalCents * w) / sumW)
  const base = raw.map(x => Math.floor(x))
  const rest = totalCents - base.reduce((a, b) => a + b, 0)
  const order = raw
    .map((x, i) => ({ i, f: x - Math.floor(x) }))
    .sort((a, b) => b.f - a.f)

  for (let k = 0; k < rest; k += 1) {
    base[order[k % n].i] += 1
  }
  return base
}

const DEFAULTS = {
  people: '4',
  duration: '2',
  ballCount: '3',
  ballPrice: '6',
  waterPer: '3',
  courtCount: '2',
  courtHours: '2',
  courtPrice: '114',
  place: ''
}

/* 各字段合理区间：超出就跑回默认值，避免手滑输成天文数字 */
const LIMITS = {
  people: [1, 999],
  duration: [1, 99],
  courtCount: [1, 9],
  courtHours: [1, 24],
  courtPrice: [0, 9999],
  ballCount: [0, 99],
  ballPrice: [0, 999],
  waterPer: [0, 99]
}

Page({
  data: Object.assign({}, DEFAULTS, {
    isAdmin: false,
    teamLabel: '我的',
    durationNum: 2,
    durationRange: DURATION_RANGE,
    specialHours: 1,
    specialHourOptions: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    ballSubtotal: '¥0.00',
    courtSubtotal: '¥0.00',
    hasSpecial: true,
    specialCount: '1',
    grandTotal: '¥0.00',
    groups: [],
    hint: '',
    hintShow: false,
    focusField: '',
    restored: false,
    dollMsg: '',
    dollPop: false,
    participants: [],
    participantsText: ''
  }),

  onLoad() {
    let restored = false
    try {
      const saved = wx.getStorageSync(KEY)
      if (saved && typeof saved === 'object') {
        const patch = {}
        Object.keys(DEFAULTS).forEach(k => {
          if (saved[k] !== undefined && saved[k] !== null) patch[k] = saved[k]
        })
        if (typeof saved.hasSpecial === 'boolean') patch.hasSpecial = saved.hasSpecial
        if (saved.specialCount !== undefined) patch.specialCount = saved.specialCount
        if (saved.specialHours !== undefined) patch.specialHours = saved.specialHours
        /* 场地费改版：第一次加载固定成 2 片 / 2 小时 / 114，之后按用户填的来 */
        if (!saved.courtInit2) {
          patch.courtCount = '2'
          patch.courtHours = '2'
          patch.courtPrice = '114'
        }
        /* 存的值太离谱就退回默认值 */
        Object.keys(LIMITS).forEach(k => {
          if (patch[k] === undefined) return
          const n = parseFloat(String(patch[k]).replace(/[^\d.-]/g, ''))
          const lo = LIMITS[k][0]
          const hi = LIMITS[k][1]
          if (!isFinite(n) || n < lo || n > hi) patch[k] = DEFAULTS[k]
        })

        this.setData(patch)
        restored = true
      }
    } catch (e) {
      // 读缓存失败就用默认值
    }
    this.setData({ restored })
    this.compute()
  },

  onShow() {
    // 历史账单现在是 tabBar 第二页，用角标显示单数
    bill.syncBadge()

    const t = account.currentTeam()
    this.setData({
      isAdmin: perm.isAdmin(),
      teamLabel: t || '我的'
    })
  },

  /* 文本输入不 setData，避免光标跳 */
  onInput(e) {
    const k = e.currentTarget.dataset.k
    this.data[k] = e.detail.value
    this.save()
    this.compute()
  },

  onSwitch(e) {
    this.setData({ hasSpecial: e.detail.value })
    this.save()
    this.compute()
  },

  /* 输入框聚焦高亮（球数量 / 球单价） */
  onFocus(e) {
    this.setData({ focusField: e.currentTarget.dataset.f || '' })
  },

  onBlur() {
    this.setData({ focusField: '' })
  },

  /* 只打几小时：1–9，不能超过总时长 */
  onPickSpecialHours(e) {
    this.applySpecialHours(Number(e.currentTarget.dataset.h))
  },

  /* 点句子里那个数字：弹 1–9 让用户选 */
  onOpenHourPicker() {
    if (this.data.durationNum <= 1) {
      wx.showToast({ title: '整场只有 1 小时，不用分', icon: 'none' })
      return
    }
    const max = Math.min(9, this.data.durationNum - 1)
    if (max <= 1) {
      // 只有 1 个选项时不弹框，直接生效
      this.applySpecialHours(1)
      return
    }
    const itemList = []
    for (let i = 1; i <= max; i += 1) itemList.push('只打 ' + i + ' 小时')
    wx.showActionSheet({
      itemList,
      success: res => this.applySpecialHours(res.tapIndex + 1)
    })
  },

  applySpecialHours(h) {
    const next = Math.max(1, Math.min(9, Number(h) || 1))
    if (this.data.durationNum > 1 && next >= this.data.durationNum) {
      wx.showToast({ title: '要短于总时长 ' + this.data.durationNum + ' 小时', icon: 'none' })
      return
    }
    // 选了时长就等于要分组，顺手把开关打开，避免点了没反应
    if (!this.data.hasSpecial) this.setData({ hasSpecial: true })
    this.setData({ specialHours: next })
    this.save()
    this.compute()
  },

  /* 片数步进：1–9 */
  onStepCourt(e) {
    const step = Number(e.currentTarget.dataset.d) || 0
    let v = Math.round(toNum(this.data.courtCount)) || 1
    v += step
    if (v < 1) v = 1
    if (v > 9) v = 9
    this.setData({ courtCount: String(v) })
    this.save()
    this.compute()
  },

  /* ---------------- 计算 ---------------- */
  compute() {
    const d = this.data

    /* 打球时长现在就是「场地费」里填的小时数 */
    const duration = clampDuration(toNum(d.courtHours) || 2)
    d.duration = String(duration) // 归一化，保证 save() 存到干净值

    /* 只打几小时：1–9，且必须短于总时长 */
    let specialHours = Math.round(toNum(d.specialHours))
    if (!specialHours || specialHours < 1) specialHours = 1
    if (specialHours > 9) specialHours = 9
    if (duration > 1 && specialHours >= duration) specialHours = duration - 1
    d.specialHours = specialHours

    const n = Math.round(toNum(d.people))
    let special = d.hasSpecial && duration > 1 ? Math.round(toNum(d.specialCount)) : 0
    if (special > n) special = n
    const normal = Math.max(0, n - special)

    const courtCents = Math.round(toNum(d.courtCount) * toNum(d.courtHours) * toNum(d.courtPrice) * 100)
    const ballCountNum = toNum(d.ballCount)
    const ballPriceCents = Math.round(toNum(d.ballPrice) * 100)
    const ballCents = Math.round(ballCountNum * ballPriceCents)
    const waterEach = Math.round(toNum(d.waterPer) * 100)
    const waterCents = waterEach * n

    const grand = courtCents + ballCents + waterCents

    /* 每人权重：打满全场记 duration，提前走的按 specialHours 记 */
    const weights = []
    for (let i = 0; i < normal; i += 1) weights.push(duration)
    for (let i = 0; i < special; i += 1) weights.push(specialHours)

    const courtShare = splitCents(courtCents, weights)
    const ballShare = splitCents(ballCents, weights.map(() => 1))

    const groups = []
    const recGroups = []

    const pushGroup = (label, key, from, count) => {
      if (count <= 0) return
      let c = 0
      let b = 0
      for (let i = from; i < from + count; i += 1) {
        c += courtShare[i] || 0
        b += ballShare[i] || 0
      }
      const courtPH = Math.round(c / count)
      const ballPH = Math.round(b / count)
      const perHead = courtPH + ballPH + waterEach

      groups.push({
        key,
        label,
        count,
        perHead: money(perHead),
        detail:
          '场地 ' + money(courtPH) +
          ' · 球 ' + money(ballPH) +
          ' · 水 ' + money(waterEach)
      })
      recGroups.push({
        label,
        count,
        court: courtPH,
        ball: ballPH,
        water: waterEach,
        perHead
      })
    }

    pushGroup('打 ' + duration + ' 小时', 'g2', 0, normal)
    pushGroup('打 ' + specialHours + ' 小时', 'g1', normal, special)

    /* 提示 */
    let hint = ''
    let hintShow = false
    const rawSpecial = Math.round(toNum(d.specialCount))
    if (n === 0) {
      hint = '先填几个人吧'
      hintShow = false
    } else if (d.hasSpecial && duration <= 1) {
      hint = '整场只有 1 小时，不用区分提前走的同学'
      hintShow = true
    } else if (d.hasSpecial && rawSpecial > n) {
      hint = '提前走的人比总人数还多，已按总人数算'
      hintShow = true
    } else if (d.hasSpecial && special > 0 && normal > 0) {
      hint =
        '场地费按 ' + duration + ' : ' + specialHours + ' 分摊，球费和水费人人一样'
      hintShow = true
    }

    /* 给“生成账单”用的原始数据 */
    this.lastRecord = n > 0
      ? {
          place: String(d.place || '').trim(),
          duration,
          specialHours,
          people: n,
          normal,
          special,
          court: courtCents,
          courtCount: toNum(d.courtCount),
          courtHours: toNum(d.courtHours),
          courtPrice: toNum(d.courtPrice),
          ballCount: ballCountNum,
          ballPrice: ballPriceCents,
          ball: ballCents,
          waterEach,
          water: waterCents,
          total: grand,
          groups: recGroups,
          participants: (this.data.participants || []).slice()
        }
      : null

    this.setData({
      durationNum: duration,
      specialHours,
      ballSubtotal: money(ballCents),
      courtSubtotal: money(courtCents),
      grandTotal: money(grand),
      groups,
      hint,
      hintShow
    })
  },

  /* 粘贴群接龙 → 自动填人数和名单 */
  importJielong() {
    wx.showModal({
      title: '粘贴接龙',
      editable: true,
      placeholderText: '把群里的接龙整段粘贴到这里',
      confirmText: '导入',
      success: res => {
        if (!res.confirm) return
        const names = jielong.parseJielong(res.content)
        if (!names.length) {
          wx.showToast({ title: '没认出名单，检查接龙格式', icon: 'none' })
          return
        }
        this.setData({
          people: String(names.length),
          participants: names,
          participantsText: names.join('、')
        })
        this.compute()
        wx.showToast({ title: '已导入 ' + names.length + ' 人', icon: 'none' })
      }
    })
  },

  clearParticipants() {
    this.setData({ participants: [], participantsText: '' })
    this.compute()
  },

  /* ---------------- 生成账单：存下来 + 跳到明细页 ---------------- */
  genBill() {
    if (!this.lastRecord) {
      wx.showToast({ title: '先填人数', icon: 'none' })
      return
    }
    const me = account.current()
    const team = account.currentTeam()
    const payload = Object.assign({}, this.lastRecord)
    if (me) {
      payload.userCode = me.code
      payload.memberCode = me.code
    }
    payload.teamCode = team
    payload.personal = !team

    const record = bill.addBill(payload)
    bill.syncBadge()

    /* 有云同步就顺手推上去，失败不影响使用 */
    sync.pushOne(record)

    wx.navigateTo({ url: '/pages/bill/bill?ts=' + record.ts })
  },

  noop() {},

  /* 点玩偶给点反应 */
  onTapDoll() {
    const list = [
      '咪总在呢！',
      '今天也要好好打球',
      '别戳我啦～',
      '这账我替你算好了',
      '记得交场地费哦',
      '轻点，会疼的',
      '要不要再来一场？',
      '我一点都不累！'
    ]
    const msg = list[Math.floor(Math.random() * list.length)]
    this.setData({ dollMsg: msg, dollPop: true })
    if (wx.vibrateShort) wx.vibrateShort({ type: 'light' })

    clearTimeout(this._dollPopTimer)
    this._dollPopTimer = setTimeout(() => this.setData({ dollPop: false }), 620)
    clearTimeout(this._dollMsgTimer)
    this._dollMsgTimer = setTimeout(() => this.setData({ dollMsg: '' }), 2400)
  },

  noop() {},

  /* ---------------- 复制 ---------------- */
  copyResult() {
    const d = this.data
    const n = Math.round(toNum(d.people))
    if (!n) {
      wx.showToast({ title: '先填人数', icon: 'none' })
      return
    }

    /* 打球时长现在就是「场地费」里填的小时数 */
    const duration = clampDuration(toNum(d.courtHours) || 2)
    const courtCents = Math.round(toNum(d.courtCount) * toNum(d.courtHours) * toNum(d.courtPrice) * 100)
    const ballCount = toNum(d.ballCount)
    const ballCents = Math.round(ballCount * Math.round(toNum(d.ballPrice) * 100))
    const waterEach = Math.round(toNum(d.waterPer) * 100)
    const total = courtCents + ballCents + waterEach * n

    const lines = []
    lines.push('Emiya专属记账平台 ❤')
    const place = String(d.place || '').trim()
    if (place) lines.push('地点：' + place)
    lines.push('共 ' + n + ' 人 · ' + duration + ' 小时')
    lines.push(
      '场地 ' + money(courtCents) +
      ' · 球 ' + ballCount + ' 个 ' + money(ballCents) +
      ' · 水 ' + money(waterEach) + '/人'
    )
    lines.push('————————')
    this.data.groups.forEach(g => {
      lines.push(g.label + ' ' + g.count + ' 人：每人 ' + g.perHead)
    })
    lines.push('————————')
    lines.push('合计 ' + money(total))

    wx.setClipboardData({ data: lines.join('\n') })
  },

  resetAll() {
    wx.showModal({
      title: '清空重来',
      content: '恢复成默认数字？（历史账单不会被删）',
      confirmText: '清空',
      confirmColor: '#FF3B30',
      success: res => {
        if (!res.confirm) return
        try {
          wx.removeStorageSync(KEY)
        } catch (e) {
          // 忽略
        }
        wx.reLaunch({ url: '/pages/index/index' })
      }
    })
  },

  /* ---------------- 记住上次填写 ---------------- */
  save() {
    const d = this.data
    const payload = {}
    Object.keys(DEFAULTS).forEach(k => {
      payload[k] = d[k]
    })
    payload.courtInit = 1
    payload.courtInit2 = 1
    payload.hasSpecial = d.hasSpecial
    payload.specialCount = d.specialCount
    payload.specialHours = d.specialHours
    try {
      wx.setStorageSync(KEY, payload)
    } catch (e) {
      // 忽略
    }
  }
})
