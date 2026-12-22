const shopping = require('../../utils/shopping.js')

const PLATFORMS = ['淘宝/天猫', '京东', '拼多多', '其他']
const STORE_KEY = 'emiya_shopping_records'

function blankOffer(platformIdx) {
  return { platformIdx, price: '', coupon: '', shipping: '', extraSpend: '', extraValue: '', conditional: false }
}

Page({
  data: {
    platforms: PLATFORMS,
    product: '',
    historyPrice: '',
    offers: [blankOffer(0), blankOffer(1), blankOffer(2)],
    result: null,
    records: []
  },

  onLoad() {
    this.loadRecords()
  },

  loadRecords() {
    let records = []
    try { records = wx.getStorageSync(STORE_KEY) || [] } catch (e) {}
    this.setData({ records })
  },

  onProduct(e) { this.setData({ product: e.detail.value }) },
  onHistory(e) { this.setData({ historyPrice: e.detail.value }) },

  onOfferField(e) {
    const { idx, field } = e.currentTarget.dataset
    const offers = this.data.offers.slice()
    offers[idx] = Object.assign({}, offers[idx], { [field]: e.detail.value })
    this.setData({ offers })
  },

  onPlatform(e) {
    const idx = e.currentTarget.dataset.idx
    const offers = this.data.offers.slice()
    offers[idx] = Object.assign({}, offers[idx], { platformIdx: Number(e.detail.value) })
    this.setData({ offers })
  },

  toggleConditional(e) {
    const idx = e.currentTarget.dataset.idx
    const offers = this.data.offers.slice()
    offers[idx] = Object.assign({}, offers[idx], { conditional: !offers[idx].conditional })
    this.setData({ offers })
  },

  addOffer() {
    if (this.data.offers.length >= 6) {
      wx.showToast({ title: '最多比 6 家', icon: 'none' })
      return
    }
    this.setData({ offers: this.data.offers.concat(blankOffer(3)) })
  },

  removeOffer(e) {
    const idx = e.currentTarget.dataset.idx
    if (this.data.offers.length <= 1) return
    const offers = this.data.offers.slice()
    offers.splice(idx, 1)
    this.setData({ offers })
  },

  doCompare() {
    const offers = this.data.offers.map(o => ({
      platform: PLATFORMS[o.platformIdx],
      price: o.price, coupon: o.coupon, shipping: o.shipping,
      extraSpend: o.extraSpend, extraValue: o.extraValue,
      conditional: o.conditional
    }))
    const r = shopping.compare(offers, this.data.historyPrice)
    if (!r.best && !r.conditional.length) {
      wx.showToast({ title: '先填至少一家价格', icon: 'none' })
      return
    }
    this.setData({ result: r })
  },

  saveRecord() {
    const r = this.data.result
    if (!r || !r.best) {
      wx.showToast({ title: '先比价再保存', icon: 'none' })
      return
    }
    const now = new Date()
    const pad = n => (n < 10 ? '0' + n : '' + n)
    const rec = {
      id: Date.now(),
      product: this.data.product || '未命名商品',
      bestPlatform: r.best.platform,
      bestTotal: r.best.total,
      gap: r.gap,
      advice: r.advice,
      time: now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate())
    }
    const records = [rec].concat(this.data.records).slice(0, 50)
    try { wx.setStorageSync(STORE_KEY, records) } catch (e) {}
    this.setData({ records })
    wx.showToast({ title: '已保存', icon: 'success' })
  },

  deleteRecord(e) {
    const id = e.currentTarget.dataset.id
    const records = this.data.records.filter(r => r.id !== id)
    try { wx.setStorageSync(STORE_KEY, records) } catch (err) {}
    this.setData({ records })
  },

  fillDemo() {
    this.setData({
      product: '示例商品（模拟）',
      historyPrice: '1899',
      offers: [
        { platformIdx: 0, price: '2299', coupon: '100', shipping: '0', extraSpend: '', extraValue: '', conditional: false },
        { platformIdx: 1, price: '2199', coupon: '0', shipping: '0', extraSpend: '', extraValue: '', conditional: false },
        { platformIdx: 2, price: '2099', coupon: '0', shipping: '0', extraSpend: '', extraValue: '', conditional: false },
        { platformIdx: 2, price: '1699', coupon: '0', shipping: '0', extraSpend: '', extraValue: '', conditional: true }
      ],
      result: null
    }, () => this.doCompare())
  }
})
