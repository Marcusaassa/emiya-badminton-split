/** 年度海报 / 鸽王通缉令 数据计算（纯函数，可测） */
const report = require('./report.js')
const bill = require('./bill.js')
const elo = require('./elo.js')

function annualStats(bills, matches, pigeons, year) {
  const y = String(year || new Date().getFullYear())
  const agg = report.yearlyReport(bills || [], y)
  const yearMatches = (matches || []).filter(m => {
    const d = new Date(m.playedAt || m.createdAt || 0)
    return String(d.getFullYear()) === y
  })
  const { board } = elo.compute(yearMatches)
  const champ = board[0] || null
  const king = (pigeons || []).slice().sort((a, b) => b.count - a.count)[0] || null
  // 最烧钱的月份
  let bestMonth = null
  for (let m = 1; m <= 12; m += 1) {
    const ym = y + '-' + (m < 10 ? '0' + m : m)
    const r = report.monthlyReport(bills || [], ym)
    if (r.count && (!bestMonth || r.total > bestMonth.total)) {
      bestMonth = { month: m, count: r.count, total: r.total, totalText: r.totalText }
    }
  }
  return {
    year: y,
    count: agg.count,
    totalText: agg.totalText,
    perCapitaText: agg.perCapitaText,
    hours: Math.round(agg.hours * 10) / 10,
    balls: agg.balls,
    people: agg.people,
    topPlace: agg.topPlace || '—',
    matches: yearMatches.length,
    champ: champ ? { name: champ.name, points: champ.elo, wins: champ.wins, games: champ.games } : null,
    pigeonKing: king && king.count > 0 ? { name: king.name, count: king.count } : null,
    bestMonth
  }
}

function wantedStats(pigeons) {
  const king = (pigeons || []).slice().sort((a, b) => b.count - a.count)[0]
  if (!king || !king.count) return null
  const crimes = ['报名后人间蒸发', '开场前十分钟说来不了', '让全队等他一个人', '鸽完还在群里发红包']
  return {
    name: king.name,
    count: king.count,
    crimes: crimes.slice(0, Math.min(crimes.length, 1 + king.count)),
    reward: king.count * 10
  }
}

function billStats(rec) {
  if (!rec) return null
  const groups = (rec.groups || []).map(g => ({
    label: g.label, count: g.count, perHeadText: bill.money(g.perHead)
  }))
  return {
    time: rec.time || '',
    place: rec.place || '羽毛球场',
    people: rec.people || 0,
    duration: rec.duration || 2,
    courtText: bill.money(rec.court),
    ballText: (rec.ballCount || 0) + ' 个 × ' + bill.money(rec.ballPrice) + ' = ' + bill.money(rec.ball),
    waterText: bill.money(rec.waterEach) + ' × ' + (rec.people || 0) + ' 人 = ' + bill.money(rec.water),
    totalText: bill.money(rec.total),
    groups
  }
}

module.exports = { annualStats, wantedStats, billStats }
