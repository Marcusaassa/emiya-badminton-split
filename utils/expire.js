/**
 * 云开发到期倒计时
 *
 * 到期日写在 utils/config.js 的 expireAt
 * 剩 <= remindDays 天时开始提醒
 */

const cfg = require('./config.js')

function daysLeft() {
  if (!cfg.expireAt) return null
  const parts = String(cfg.expireAt).split('-')
  if (parts.length !== 3) return null
  const end = new Date(
    Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 23, 59, 59
  ).getTime()
  if (isNaN(end)) return null
  return Math.ceil((end - Date.now()) / 86400000)
}

/** 返回 { show, days, date, urgent, expired } */
function info() {
  const d = daysLeft()
  if (d === null) return { show: false, days: 0, date: cfg.expireAt || '' }

  const remind = Number(cfg.remindDays) || 30
  return {
    show: d <= remind,
    days: d,
    date: cfg.expireAt,
    urgent: d <= 7,
    expired: d <= 0
  }
}

/** 文案 */
function text() {
  const i = info()
  if (!i.show) return ''
  if (i.expired) return '云开发已到期，数据只存本机了'
  if (i.urgent) return '云开发还有 ' + i.days + ' 天到期，快续！'
  return '云开发还有 ' + i.days + ' 天到期'
}

module.exports = { daysLeft, info, text }
