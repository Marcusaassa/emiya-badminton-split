/**
 * 微信群接龙文本解析：粘贴接龙 → 参赛名单
 *
 * 认这种格式（编号行）：
 *   #接龙
 *   周六晚7点 洛克公园
 *   1. 张三
 *   2、李四 🌹
 *   3) 王五（带朋友）
 * 规则：只取编号行，去掉 🌹 等标记和括号备注，按名字去重。
 */

function parseJielong(text) {
  const names = []
  const seen = {}
  String(text || '').split(/\r?\n/).forEach(line => {
    const m = line.trim().match(/^\d{1,3}\s*[.、)）:：]\s*(.+)$/)
    if (!m) return
    let name = m[1]
      .replace(/[🌹🌸🌺💐]/g, '')
      .replace(/[（(].*?[)）]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!name || name.length > 20) return
    if (seen[name]) return
    seen[name] = true
    names.push(name)
  })
  return names
}

module.exports = { parseJielong }
