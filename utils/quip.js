/**
 * 账单页的「一句话战报」
 * 随机挑一句，数字全部来自真实统计（pct 是编着玩的，图个乐）
 */

function pick(sum, mode) {
  const m = mode === 'year' ? '今年' : '这个月'
  const balls = sum.balls || 0
  const ballWord = balls > 0 ? '打坏了 ' + balls + ' 个球' : '球都还很新'
  const courts = sum.courts || 0
  const pct = sum.pct || 60

  const list = [
    '你很牛哦！' + m + '你一共打了 ' + sum.count + ' 场，花了 ' + sum.totalText + '，' + ballWord,
    '厉害了，' + m + '你上场 ' + sum.count + ' 次，霸气击败全国 ' + pct + '% 的球友',
    m + '你踩了 ' + courts + ' 片场地，' + ballWord + '，钱包掉了 ' + sum.totalText,
    '队长好！' + sum.count + ' 场球、' + courts + ' 片场地，这体力已经超过 ' + pct + '% 的人了',
    '统计显示：你 ' + m + '场均 ' + (sum.count ? (sum.avgPeople || 0) : 0) + ' 人，' + ballWord + '，很能打',
    '报告！' + m + '你为羽毛球贡献了 ' + sum.totalText + '，顺便消耗 ' + balls + ' 个球',
    '你 ' + m + '打了 ' + sum.count + ' 场，' + ballWord + '，甩开了全国 ' + pct + '% 的球友',
    '别的不说，' + sum.count + ' 场 ' + sum.totalText + '，这份热爱是实打实的'
  ]

  return list[Math.floor(Math.random() * list.length)]
}

module.exports = { pick }
