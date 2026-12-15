/**
 * 随机分组：洗牌后蛇形分配，保证各组人数最多差 1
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

/** names 分成 groupCount 组，蛇形分配更均衡 */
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

module.exports = { parseNames, shuffle, splitGroups }
