// 小造比价逻辑（移植自 XiaoZao 的整单应付/买点判断思路，纯本地计算）
// 金额单位：元。条件价（新客/拼团/需凑单等）单独列出，不参与最低价比较。

function num(v) {
  const n = parseFloat(v)
  return isNaN(n) || n < 0 ? 0 : n
}

function round2(n) {
  return Math.round(n * 100) / 100
}

// 一条报价的整单应付 = 展示价 - 优惠券 + 运费 + 凑单净支出
// 凑单净支出 = 凑单多花的钱 - 凑单商品对你的价值（不填按 0）
function offerTotal(offer) {
  const extra = Math.max(0, num(offer.extraSpend) - num(offer.extraValue))
  return round2(Math.max(0, num(offer.price) - num(offer.coupon)) + num(offer.shipping) + extra)
}

// offers: [{platform, price, coupon, shipping, extraSpend, extraValue, conditional}]
// historyPrice: 同款历史好价（元，可为 0 表示未知）
function compare(offers, historyPrice) {
  const rows = (offers || [])
    .filter(o => num(o.price) > 0)
    .map(o => Object.assign({}, o, { total: offerTotal(o) }))
  const normal = rows.filter(o => !o.conditional)
  const conditional = rows.filter(o => o.conditional)
  normal.sort((a, b) => a.total - b.total)
  conditional.sort((a, b) => a.total - b.total)
  const best = normal.length ? normal[0] : null
  const history = num(historyPrice)
  let gap = null
  let advice = ''
  if (best && history > 0) {
    gap = round2(best.total - history)
    if (gap <= 0) advice = '已到/低于历史好价，可以买'
    else if (gap <= history * 0.05) advice = '只比历史好价贵一点，急用可买，不急再等等'
    else advice = '比历史好价贵不少，不急建议等活动再比'
  } else if (best) {
    advice = '没有历史好价对照，先看整单应付最低的这家'
  }
  return { rows: normal.concat(conditional), best, conditional, gap, advice }
}

module.exports = { num, offerTotal, compare }
