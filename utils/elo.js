/**
 * 积分系统（无初始分，正常记录）
 * 积分 = 累计净胜分（总得分 - 总失分），从 0 开始。
 * 每场生成一根蜡烛：open=赛前积分 close=赛后积分，影线按当场分差外扩。
 */

function titleOf(points, wins) {
  if (wins >= 30) return '👑 羽神'
  if (wins >= 20) return '💎 王者'
  if (wins >= 12) return '🔥 钻石'
  if (wins >= 8) return '⭐ 铂金'
  if (wins >= 5) return '🥇 黄金'
  if (wins >= 2) return '🥈 白银'
  return '🥉 青铜'
}

/**
 * matches: [{a,aScore,b,bScore,playedAt,createdAt}]
 * player: {name, elo(=积分), games, wins, losses, draws, scored, conceded,
 *          streak, form, candles:[{open,close,high,low,vol,at,opp,scoreText,win,delta}]}
 */
function compute(matches) {
  const sorted = (matches || []).slice().sort((x, y) =>
    (x.playedAt || x.createdAt || 0) - (y.playedAt || y.createdAt || 0))
  const players = {}
  const get = name => {
    if (!players[name]) {
      players[name] = {
        name, elo: 0, games: 0, wins: 0, losses: 0, draws: 0,
        scored: 0, conceded: 0, streak: 0, form: [], candles: [], peak: 0, low: 0
      }
    }
    return players[name]
  }

  sorted.forEach(m => {
    const A = get(m.a)
    const B = get(m.b)
    const sa = Number(m.aScore) || 0
    const sb = Number(m.bScore) || 0
    const apply = (P, opp, my, their) => {
      const open = P.elo
      const delta = my - their
      P.elo = open + delta
      P.games += 1
      P.scored += my
      P.conceded += their
      const win = my > their ? 'W' : my < their ? 'L' : 'D'
      if (win === 'W') { P.wins += 1; P.streak = P.streak > 0 ? P.streak + 1 : 1 }
      else if (win === 'L') { P.losses += 1; P.streak = P.streak < 0 ? P.streak - 1 : -1 }
      else { P.draws += 1; P.streak = 0 }
      P.form.push(win)
      P.peak = Math.max(P.peak, P.elo)
      P.low = Math.min(P.low, P.elo)
      const spread = Math.max(1, Math.round(Math.abs(delta) / 3))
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
    apply(A, m.b, sa, sb)
    apply(B, m.a, sb, sa)
  })

  const board = Object.keys(players).map(k => {
    const p = players[k]
    p.winRate = p.games ? Math.round((p.wins / p.games) * 100) : 0
    p.title = titleOf(p.elo, p.wins)
    p.form5 = p.form.slice(-5)
    const last = p.candles[p.candles.length - 1]
    p.lastDelta = last ? last.delta : 0
    return p
  }).sort((x, y) => y.elo - x.elo || y.wins - x.wins)

  return { players, board }
}

module.exports = { compute, titleOf }
