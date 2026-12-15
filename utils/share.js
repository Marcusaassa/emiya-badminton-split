/**
 * 账单导出 / 导入
 *
 * 导出码是「竖线分隔的纯文本」，不是一坨 base64：
 *   EMY1
 *   2026-11-26 11:45|体育中心3号场|13|2|2|2|114|3|6|1|||2:13:3508:138:100:3746
 *   字段：时间|地点|人数|时长|片数|小时|单价|球数|球价|水/人|特殊人数|特殊时长|分组
 *   分组：小时:人数:场地:球:水:每人，多组用 ; 隔开
 *
 * 金额全部由「片数×小时×单价」这些原始量重算，不存冗余数字，所以码很短。
 */

const HEAD = 'EMY1'
const BILLS = ['time', 'place', 'people', 'duration', 'courtCount', 'courtHours', 'courtPrice',
  'ballCount', 'ballPrice', 'waterEach', 'special', 'specialHours']

function num(v) {
  const n = Number(v)
  return isNaN(n) ? 0 : n
}

function encode(bills) {
  const lines = [HEAD]
  ;(bills || []).forEach(b => {
    const row = BILLS.map(k => {
      const v = b[k]
      return v === undefined || v === null ? '' : String(v)
    })
    const groups = (b.groups || []).map(g =>
      [g.label, g.count, g.court, g.ball, g.water, g.perHead].join(':')
    ).join(';')
    row.push(groups)
    lines.push(row.join('|'))
  })
  return lines.join('\n')
}

function decode(code) {
  const text = String(code || '').trim()
  if (!text) return { ok: false, msg: '把导入码粘进来' }

  const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  if (!lines.length || lines[0].indexOf(HEAD) !== 0) {
    return { ok: false, msg: '这不是导入码（应以 EMY1 开头）' }
  }
  if (lines.length < 2) return { ok: false, msg: '导入码里没有账单' }

  const bills = []
  for (let i = 1; i < lines.length; i += 1) {
    const parts = lines[i].split('|')
    if (parts.length < 10) continue

    const rec = {}
    BILLS.forEach((k, idx) => {
      const v = parts[idx] === undefined ? '' : parts[idx]
      rec[k] = (k === 'time' || k === 'place') ? v : num(v)
    })
    rec.place = rec.place || ''
    rec.duration = rec.duration || 2
    rec.courtCount = rec.courtCount || 1
    rec.courtHours = rec.courtHours || rec.duration
    rec.ballCount = rec.ballCount || 0
    rec.ballPrice = rec.ballPrice || 0
    rec.waterEach = rec.waterEach || 0

    /* 金额全部重算 */
    rec.court = Math.round(rec.courtCount * rec.courtHours * rec.courtPrice * 100)
    rec.ball = Math.round(rec.ballCount * rec.ballPrice * 100)
    rec.water = rec.waterEach * rec.people
    rec.total = rec.court + rec.ball + rec.water

    const gp = (parts[12] || '').split(';').filter(Boolean)
    rec.groups = gp.map(s => {
      const f = s.split(':')
      return {
        label: f[0] || '打 ' + rec.duration + ' 小时',
        count: num(f[1]),
        court: num(f[2]),
        ball: num(f[3]),
        water: num(f[4]),
        perHead: num(f[5])
      }
    })

    if (rec.time) bills.push(rec)
  }

  if (!bills.length) return { ok: false, msg: '没能解析出账单' }
  return { ok: true, bills }
}

/** 判断是不是同一单：时间 + 人数 + 总额（允许几分的误差） */
function sameBill(a, b) {
  if (String(a.time) !== String(b.time)) return false
  if (num(a.people) !== num(b.people)) return false
  return Math.abs(num(a.total) - num(b.total)) <= 3
}

/* ================= 纯数字码 =================
 *
 *  2 | 单数(2) | 默认配置(19) | 每单… | 校验(2)
 *
 *  默认配置 19 位：场地单价(5,分) 球价(4,分) 水/人(4,分) 时长(1) 片数(1) 小时(1) 特殊人数(2) 特殊时长(1)
 *  每单：年月日时分(10) 人数(2) 球数(2) 覆盖位(1)[若为 1 再跟 19 位配置] 组数(1)[每组 人数(2)+每人(5)]
 *
 *  大多数账单设置相同，所以只写一次，每单通常只要 15 位数字。
 */

const NUM_VER = '2'
const CONF_LEN = 19

function pad(v, w) {
  let s = String(Math.max(0, Math.round(num(v))))
  while (s.length < w) s = '0' + s
  return s.slice(-w)
}

function confOf(b) {
  /* 老账单可能没有 courtPrice / ballPrice 这几个字段，从总额反推 */
  const people = num(b.people) || 1
  const duration = num(b.duration) || 2
  const cc = num(b.courtCount) || 1
  const ch = num(b.courtHours) || duration

  let cp = num(b.courtPrice)
  if (!cp && num(b.court)) {
    cp = Math.round(num(b.court) / (cc * ch)) / 100
  }

  let bp = num(b.ballPrice)
  if (!bp && num(b.ball) && num(b.ballCount)) {
    bp = Math.round(num(b.ball) / num(b.ballCount)) / 100
  }

  let we = num(b.waterEach)
  if (!we && num(b.water)) {
    we = Math.round(num(b.water) / people)
  }

  return pad(Math.round(cp * 100), 5) +
    pad(Math.round(bp * 100), 4) +
    pad(we, 4) +
    pad(duration, 1) +
    pad(cc, 1) +
    pad(ch, 1) +
    pad(num(b.special), 2) +
    pad(num(b.specialHours), 1)
}

function timeOf(b) {
  const m = String(b.time || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/)
  if (m) return m[1].slice(2) + m[2] + m[3] + m[4] + m[5]
  return ''
}

function checksum(digits) {
  let s = 0
  for (let i = 0; i < digits.length; i += 1) s += Number(digits[i]) || 0
  return pad(s % 100, 2)
}

function encodeNums(bills) {
  const list = (bills || []).filter(b => timeOf(b))
  if (!list.length) return ''

  const baseConf = confOf(list[0])
  const baseArr = confDigits(baseConf)

  let body = ''
  let prevDate = ''

  list.forEach(b => {
    const t = timeOf(b)
    const date = t.substr(0, 6)
    const hm = t.substr(6, 4)

    /* 日期：和上一单同一天就只存 HHmm */
    if (date === prevDate) {
      body += '0' + hm
    } else {
      body += '1' + date + hm
    }
    prevDate = date

    body += pad(num(b.people), 2) + pad(num(b.ballCount), 2)

    /* 配置：和默认一样就写 0；否则写 1 + 3 位掩码 + 差异字段 */
    const conf = confOf(b)
    if (conf === baseConf) {
      body += '0'
    } else {
      const arr = confDigits(conf)
      let mask = 0
      let extra = ''
      arr.forEach((d, k) => {
        if (d !== baseArr[k]) {
          mask += Math.pow(2, k)
          extra += d
        }
      })
      body += '1' + pad(mask, 3) + extra
    }

    /* 分组：单组直接由人数推导，不存 */
    const groups = b.groups || []
    if (groups.length > 1) {
      body += pad(groups.length, 1)
      groups.forEach(g => {
        body += pad(num(g.count), 2) + pad(num(g.perHead), 5)
      })
    } else {
      body += '0'
    }
  })

  const head = NUM_VER + pad(list.length, 2) + baseConf
  const all = head + body
  return all + checksum(all)
}

/* 把 19 位配置拆成 8 个字段值 */
function confDigits(conf) {
  return [
    conf.substr(0, 5),
    conf.substr(5, 4),
    conf.substr(9, 4),
    conf.substr(13, 1),
    conf.substr(14, 1),
    conf.substr(15, 1),
    conf.substr(16, 2),
    conf.substr(18, 1)
  ]
}

function readConfArr(arr) {
  return {
    courtPrice: Number(arr[0]) / 100,
    ballPrice: Number(arr[1]) / 100,
    waterEach: Number(arr[2]),
    duration: Number(arr[3]) || 2,
    courtCount: Number(arr[4]) || 1,
    courtHours: Number(arr[5]) || 2,
    special: Number(arr[6]),
    specialHours: Number(arr[7])
  }
}

function decodeNums(raw) {
  const digits = String(raw || '').replace(/\D/g, '')
  if (!digits) return { ok: false, msg: '请输入数字码' }
  if (digits.length < 24) return { ok: false, msg: '数字码太短，可能没复制全' }
  if (digits[0] !== NUM_VER) return { ok: false, msg: '这个码不是最新版本的，请重新导出' }

  if (checksum(digits.slice(0, -2)) !== digits.slice(-2)) {
    return { ok: false, msg: '数字码有误（校验不通过），看看有没有抄错或漏位' }
  }

  let p = 0
  const take = n => {
    const s = digits.substr(p, n)
    if (s.length < n) throw new Error('short')
    p += n
    return s
  }

  let count = 0
  let baseArr = null
  try {
    p = 1
    count = Number(take(2))
    const conf = take(CONF_LEN)
    baseArr = confDigits(conf)
  } catch (e) {
    return { ok: false, msg: '数字码不完整' }
  }
  if (!count || count > 200) return { ok: false, msg: '单数不对' }

  const bills = []
  let prevDate = ''
  try {
    for (let i = 0; i < count; i += 1) {
      const dflag = take(1)
      let date
      if (dflag === '1') {
        date = take(6)
        prevDate = date
      } else {
        date = prevDate
      }
      if (!date) throw new Error('nodate')
      const hm = take(4)

      const people = Number(take(2))
      const ballCount = Number(take(2))

      const cflag = take(1)
      let arr = baseArr
      if (cflag === '1') {
        const mask = Number(take(3))
        arr = baseArr.slice()
        for (let k = 0; k < 8; k += 1) {
          if (Math.floor(mask / Math.pow(2, k)) % 2 === 1) {
            const w = CONF_WIDTH[k]
            arr[k] = take(w)
          }
        }
      }

      const conf = readConfArr(arr)
      const rec = Object.assign({}, conf)
      rec.time = '20' + date.substr(0, 2) + '-' + date.substr(2, 2) + '-' + date.substr(4, 2) +
        ' ' + hm.substr(0, 2) + ':' + hm.substr(2, 2)
      rec.place = ''
      rec.people = people
      rec.ballCount = ballCount
      rec.court = Math.round(rec.courtCount * rec.courtHours * rec.courtPrice * 100)
      rec.ball = Math.round(rec.ballCount * rec.ballPrice * 100)
      rec.water = rec.waterEach * people
      rec.total = rec.court + rec.ball + rec.water

      const ng = Number(take(1))
      const groups = []
      if (ng > 0) {
        for (let g = 0; g < ng; g += 1) {
          const gc = Number(take(2))
          const gp = Number(take(5))
          groups.push({
            label: '打 ' + rec.duration + ' 小时',
            count: gc,
            court: people ? Math.round(rec.court / people * gc) : 0,
            ball: people ? Math.round(rec.ball / people * gc) : 0,
            water: people ? Math.round(rec.water / people * gc) : 0,
            perHead: gp
          })
        }
      } else if (people > 0) {
        groups.push({
          label: '打 ' + rec.duration + ' 小时',
          count: people,
          court: Math.round(rec.court / people),
          ball: Math.round(rec.ball / people),
          water: rec.waterEach,
          perHead: Math.round(rec.total / people)
        })
      }
      rec.groups = groups

      if (people > 0) bills.push(rec)
    }
  } catch (e) {
    return { ok: false, msg: '数字码不完整，可能被截断' }
  }

  if (!bills.length) return { ok: false, msg: '没能解析出账单' }
  return { ok: true, bills }
}

const CONF_WIDTH = [5, 4, 4, 1, 1, 1, 2, 1]

/** 自动识别：数字码 or 文本码 */
function decodeAuto(raw) {
  const s = String(raw || '').trim()
  if (!s) return { ok: false, msg: '把导入码粘进来' }
  if (s.indexOf(HEAD) === 0) return decode(s)
  const digits = s.replace(/\D/g, '')
  if (digits.length >= 24 && /^[\d\s\-]+$/.test(s)) return decodeNums(s)
  return { ok: false, msg: '认不出这个码，检查一下有没有复制全' }
}

module.exports = { encode, decode, decodeNums, decodeAuto, encodeNums, sameBill, HEAD, NUM_VER }
