/**
 * Elo 段位系统 + K线数据
 * 每人初始 1500 分，按时间顺序逐场结算；分差越大、赢得越多，涨分越多。
 * 每场生成一根蜡烛：open=赛前分 close=赛后分 high/low 按净胜分外扩。
 */

const START = 1500
const K = 32

function expected(ra, rb) {
  return 1 / (1 + Math.pow(10, (rb - ra) / 400))
}

function titleOf(elo) {
  if (elo >= 1800) return '👑 羽神'
  if (elo >= 1700) return '💎 王者'
  if (elo >= 1600) return '🔥 钻石'
  if (elo >= 1550) return '⭐ 铂金'
  if (elo >= 1500) return '🥇 黄金'
  if (elo >= 1450) return '🥈 白银'
  return '🥉 青铜'
}

/**
 * matches: [{a,aScore,b,bScore,playedAt,createdAt}]
 * 返回 { players: {name: {...}}, board: [按 elo 降序] }
 * player: {name, elo, games, wins, losses, draws, streak, form:['W','L'], candles:[{open,close,high,low,vol,at,opp,scoreText,win}]}
 */
function compute(matches) {
  const sorted = (matches || []).slice().sort((x, y) =>
    (x.playedAt || x.createdAt || 0) - (y.playedAt || y.createdAt || 0))
  const players = {}
  const get = name => {
    if (!players[name]) {
      players[name] = {
        name, elo: START, games: 0, wins: 0, losses: 0, draws: 0,
        streak: 0, form: [], candles: [], peak: START, low: START
      }
    }
    return players[name]
  }

  sorted.forEach(m => {
    const A = get(m.a)
    const B = get(m.b)
    const sa = Number(m.aScore) || 0
    const sb = Number(m.bScore) || 0
    const resultA = sa > sb ? 1 : sa < sb ? 0 : 0.5
    /* 净胜分放大系数：赢得越悬殊，分变动越大（封顶 1.8 倍） */
    const margin = 1 + Math.min(0.8, Math.abs(sa - sb) / 25)
    const deltaA = Math.round(K * margin * (resultA - expected(A.elo, B.elo)))
    const deltaB = Math.round(K * margin * ((1 - resultA) - expected(B.elo, A.elo)))

    const apply = (P, opp, delta, my, their, win) => {
      const open = P.elo
      P.elo = open + delta
      P.games += 1
      if (win === 'W') { P.wins += 1; P.streak = P.streak > 0 ? P.streak + 1 : 1 }
      else if (win === 'L') { P.losses += 1; P.streak = P.streak < 0 ? P.streak - 1 : -1 }
      else { P.draws += 1; P.streak = 0 }
      P.form.push(win)
      P.peak = Math.max(P.peak, P.elo)
      P.low = Math.min(P.low, P.elo)
      const spread = Math.max(2, Math.round(Math.abs(my - their) / 2))
      P.candles.push({
        open,
        close: P.elo,
        high: Math.max(open, P.elo) + spread,
        low: Math.min(open, P.elo) - spread,
        vol: my + their,
        at: m.playedAt || m.createdAt || 0,
        opp,
        scoreText: my + ':' + their,
        win,
        delta
      })
    }
    apply(A, m.b, deltaA, sa, sb, resultA === 1 ? 'W' : resultA === 0 ? 'L' : 'D')
    apply(B, m.a, deltaB, sb, sa, resultA === 0 ? 'W' : resultA === 1 ? 'L' : 'D')
  })

  const board = Object.keys(players).map(k => {
    const p = players[k]
    p.winRate = p.games ? Math.round((p.wins / p.games) * 100) : 0
    p.title = titleOf(p.elo)
    p.form5 = p.form.slice(-5)
    const last = p.candles[p.candles.length - 1]
    p.lastDelta = last ? last.delta : 0
    return p
  }).sort((x, y) => y.elo - x.elo || y.wins - x.wins)

  return { players, board }
}

module.exports = { START, compute, titleOf, expected }
