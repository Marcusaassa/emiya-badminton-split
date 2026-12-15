/**
 * 月度报表：按月汇总、近 N 月趋势、CSV 导出
 * 金额单位均为分（与账单存储一致）
 */

function pad(n) {
  return n < 10 ? '0' + n : '' + n
}

function ymOf(time) {
  const m = String(time || '').match(/^(\d{4})-(\d{2})/)
  return m ? m[1] + '-' + m[2] : ''
}

function currentYm(d) {
  const t = d || new Date()
  return t.getFullYear() + '-' + pad(t.getMonth() + 1)
}

function shiftYm(ym, delta) {
  const m = String(ym).match(/^(\d{4})-(\d{2})$/)
  if (!m) return currentYm()
  const t = new Date(Number(m[1]), Number(m[2]) - 1 + delta, 1)
  return currentYm(t)
}

function money(c) {
  return '¥' + ((Number(c) || 0) / 100).toFixed(2)
}

/** 通用汇总 */
function aggregate(list, label) {
  const r = {
    ym: label,
    count: list.length,
    total: 0, court: 0, ball: 0, water: 0,
    people: 0, balls: 0, hours: 0,
    places: {}
  }
  list.forEach(b => {
    r.total += b.total || 0
    r.court += b.court || 0
    r.ball += b.ball || 0
    r.water += b.water || 0
    r.people += Math.max(1, b.people || 1)
    r.balls += Number(b.ballCount) || 0
    r.hours += Number(b.duration) || 0
    const place = String(b.place || '').trim()
    if (place) r.places[place] = (r.places[place] || 0) + 1
  })
  r.perCapita = r.people ? Math.round(r.total / r.people) : 0
  r.avgPeople = r.count ? Math.round((r.people / r.count) * 10) / 10 : 0
  r.topPlace = Object.keys(r.places).sort((a, b) => r.places[b] - r.places[a])[0] || ''
  r.totalText = money(r.total)
  r.courtText = money(r.court)
  r.ballText = money(r.ball)
  r.waterText = money(r.water)
  r.perCapitaText = money(r.perCapita)
  return r
}

/** 某月汇总 */
function monthlyReport(bills, ym) {
  return aggregate((bills || []).filter(b => ymOf(b.time) === ym), ym)
}

/** 某年汇总 */
function yearlyReport(bills, year) {
  return aggregate((bills || []).filter(b => String(b.time || '').slice(0, 4) === String(year)), String(year))
}

/** 历史全部汇总 */
function allReport(bills) {
  return aggregate(bills || [], '全部')
}

/** 某年 12 个月趋势 */
function yearTrend(bills, year) {
  const out = []
  for (let m = 1; m <= 12; m += 1) {
    const ym = year + '-' + pad(m)
    const r = monthlyReport(bills, ym)
    out.push({ ym, label: m + '月', total: r.total, count: r.count, totalText: r.totalText })
  }
  const max = Math.max.apply(null, out.map(x => x.total).concat([1]))
  out.forEach(x => { x.pct = Math.round((x.total / max) * 100) })
  return out
}

/** 按年趋势（历史全部） */
function allTrend(bills) {
  const years = {}
  ;(bills || []).forEach(b => {
    const y = String(b.time || '').slice(0, 4)
    if (/^\d{4}$/.test(y)) years[y] = true
  })
  const out = Object.keys(years).sort().map(y => {
    const r = yearlyReport(bills, y)
    return { ym: y, label: y, total: r.total, count: r.count, totalText: r.totalText }
  })
  const max = Math.max.apply(null, out.map(x => x.total).concat([1]))
  out.forEach(x => { x.pct = Math.round((x.total / max) * 100) })
  return out
}

/** 近 months 个月趋势（含当月），带柱状图百分比 */
function trend(bills, months, endYm) {
  const end = endYm || currentYm()
  const out = []
  for (let i = months - 1; i >= 0; i -= 1) {
    const ym = shiftYm(end, -i)
    const r = monthlyReport(bills, ym)
    out.push({ ym, label: Number(ym.slice(5)) + '月', total: r.total, count: r.count, totalText: r.totalText })
  }
  const max = Math.max.apply(null, out.map(x => x.total).concat([1]))
  out.forEach(x => { x.pct = Math.round((x.total / max) * 100) })
  return out
}

function csvCell(v) {
  const s = String(v === undefined || v === null ? '' : v)
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

/** 账单导出 CSV（金额转元） */
function toCSV(bills) {
  const head = ['日期', '地点', '人数', '时长(小时)', '场地费(元)', '球数', '球费(元)', '水费(元)', '合计(元)', '人均(元)', '参赛名单']
  const rows = (bills || []).slice()
    .sort((a, b) => String(a.time).localeCompare(String(b.time)))
    .map(b => [
      b.time || '',
      b.place || '',
      b.people || '',
      b.duration || '',
      ((b.court || 0) / 100).toFixed(2),
      b.ballCount || '',
      ((b.ball || 0) / 100).toFixed(2),
      ((b.water || 0) / 100).toFixed(2),
      ((b.total || 0) / 100).toFixed(2),
      b.people ? ((b.total || 0) / b.people / 100).toFixed(2) : '',
      (b.participants || []).join('、')
    ].map(csvCell).join(','))
  return '﻿' + [head.join(',')].concat(rows).join('\n')
}

/** 可复制发群的报表文本 */
function reportText(r) {
  const lines = [
    '🏸 ' + r.ym + ' 羽毛球报表',
    '共 ' + r.count + ' 场 · 总支出 ' + r.totalText + ' · 每人次 ' + r.perCapitaText,
    '场地 ' + r.courtText + ' · 球 ' + r.ballText + '（' + r.balls + ' 个）· 水 ' + r.waterText,
    '累计 ' + r.people + ' 人次 · 场均 ' + r.avgPeople + ' 人 · 打了 ' + r.hours + ' 小时'
  ]
  if (r.topPlace) lines.push('常去：' + r.topPlace)
  return lines.join('\n')
}

module.exports = { ymOf, currentYm, shiftYm, aggregate, monthlyReport, yearlyReport, allReport, trend, yearTrend, allTrend, toCSV, reportText }
