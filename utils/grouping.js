/**
 * 随机分组
 * - parseNames/splitGroups：纯名字蛇形分组（旧模式保留）
 * - balancedGroups：带评分+性别的均衡分组
 *   目标：各组总评分接近、男女尽量混搭（混双优先）、同组评分不要差太多
 */

function parseNames(text) {
  const seen = {}
  return String(text || '')
    .split(/[\s,，、;；]+/)
    .map(s => s.trim())
    .filter(s => {
      if (!s || s.length > 12 || seen[s]) return false
      seen[s] = true
      return true
    })
}

function shuffle(arr, rand) {
  const a = arr.slice()
  const r = rand || Math.random
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(r() * (i + 1))
    const t = a[i]; a[i] = a[j]; a[j] = t
  }
  return a
}

function splitGroups(names, groupCount, rand) {
  const n = Math.max(1, Math.min(groupCount || 2, names.length || 1))
  const shuffled = shuffle(names, rand)
  const groups = []
  for (let i = 0; i < n; i += 1) groups.push([])
  shuffled.forEach((name, i) => {
    const round = Math.floor(i / n)
    const pos = i % n
    const idx = round % 2 === 0 ? pos : n - 1 - pos
    groups[idx].push(name)
  })
  return groups
}

/* ---------------- 评分 + 性别均衡分组 ---------------- */

function groupScore(groups) {
  /* 越小越好 */
  const sums = groups.map(g => g.reduce((s, p) => s + (p.rating || 5), 0))
  const avg = sums.reduce((a, b) => a + b, 0) / (sums.length || 1)
  let score = 0
  groups.forEach((g, i) => {
    /* 各组总评分接近 */
    score += Math.abs(sums[i] - avg) * 3
    const males = g.filter(p => p.gender === 'M').length
    const females = g.length - males
    /* 男女均衡：混双优先，单性别组重罚 */
    score += Math.abs(males - females) * 4
    if (g.length >= 2 && (males === 0 || females === 0)) score += 12
    /* 同组评分接近：组内极差 */
    if (g.length >= 2) {
      const rs = g.map(p => p.rating || 5)
      score += (Math.max.apply(null, rs) - Math.min.apply(null, rs)) * 1.5
    }
  })
  return score
}

/**
 * players: [{name, gender:'M'|'F', rating:1-10}]
 * 随机搜索 iterations 次取最优，带随机性所以每次抽结果不同但都均衡
 */
function balancedGroups(players, groupCount, iterations, rand) {
  const n = Math.max(1, Math.min(groupCount || 2, players.length || 1))
  const tries = iterations || 3000
  let best = null
  let bestScore = Infinity
  for (let t = 0; t < tries; t += 1) {
    const shuffled = shuffle(players, rand)
    const groups = []
    for (let i = 0; i < n; i += 1) groups.push([])
    shuffled.forEach((p, i) => groups[i % n].push(p))
    const s = groupScore(groups)
    if (s < bestScore) {
      bestScore = s
      best = groups
      if (s === 0) break
    }
  }
  return best
}

module.exports = { parseNames, shuffle, splitGroups, balancedGroups, groupScore }
