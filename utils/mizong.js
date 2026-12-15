const LIST = [
  '咪总你辛苦了',
  '咪总今天也超棒',
  '咪总威武',
  '数据都记好了，咪总辛苦了',
  '咪总，账单已经替你算明白',
  '咪总辛苦了，记得拉伸一下',
  '又是咪总carry全场的一天',
  '咪总，这场的钱已经记上了',
  '咪总的汗水，账本记得清清楚楚',
  '账单好了，咪总早点休息'
]

/* 账单页底部那句憨憨的话 */
const BILL_LINES = [
  '也不知道俺算的对不对',
  '要是算错了，别打俺',
  '俺数学不好，你帮俺看看',
  '算错了跟我说，我改还不行吗',
  '钱算错了可以补，球打输了可不行',
  '有异议可以提，但俺不一定改',
  '俺尽力了，就这水平',
  '算错只能说明你今天太累了',
  '这账单，俺是按良心算的',
  '要是多收了，请俺喝瓶水就行'
]

function pick() {
  return LIST[Math.floor(Math.random() * LIST.length)]
}

function pickBill() {
  return BILL_LINES[Math.floor(Math.random() * BILL_LINES.length)]
}

module.exports = { pick, pickBill, LIST, BILL_LINES }
