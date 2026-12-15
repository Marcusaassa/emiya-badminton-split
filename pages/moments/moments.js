const account = require('../../utils/account.js')
const moment = require('../../utils/moment.js')

Page({
  data: {
    list: [],
    loading: true,
    tipShow: false,
    tipText: '',
    teamName: '',
    canPost: false,
    /* 发布面板 */
    showPost: false,
    picPath: '',
    caption: '',
    posting: false
  },

  onShow() {
    this.load()
  },

  load() {
    const u = account.current()
    const team = account.currentTeam()
    const teams = this.data.teams || []

    if (!u) {
      this.setData({ list: [], loading: false, canPost: false, tipShow: true, tipText: '先去「我的」登录' })
      return
    }

    this.setData({ loading: true, canPost: true })
    moment.list(team).then(r => {
      if (!r.ok) {
        this.setData({ loading: false, tipShow: true, tipText: r.msg })
        return
      }
      this.setData({ list: r.list, loading: false, tipShow: false })
    })

    /* 顶部显示团队名 */
    account.myTeams(u.code).then(r => {
      if (!r.ok) return
      const t = (r.teams || []).filter(x => x.code === team)[0]
      this.setData({ teamName: t ? t.name : '我的' })
    })
  },

  openPost() {
    if (!account.current()) {
      wx.showToast({ title: '先登录', icon: 'none' })
      return
    }
    this.setData({ showPost: true, picPath: '', caption: '' })
  },

  closePost() {
    this.setData({ showPost: false })
  },

  choosePic() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      success: res => {
        const f = res.tempFiles[0]
        if (!f) return
        this.compress(f.tempFilePath)
      },
      fail: () => {}
    })
  },

  /* 压缩到宽 720，控制体积 */
  compress(path) {
    wx.compressImage({
      src: path,
      quality: 55,
      success: r => this.setData({ picPath: r.tempFilePath }),
      fail: () => this.setData({ picPath: path })
    })
  },

  onCaption(e) {
    this.setData({ caption: e.detail.value || '' })
  },

  submit() {
    if (this.data.posting) return
    const p = this.data.picPath
    if (!p) {
      wx.showToast({ title: '先选张照片', icon: 'none' })
      return
    }

    const u = account.current()
    if (!u) return

    this.setData({ posting: true })
    wx.showLoading({ title: '上传中…' })

    wx.getFileSystemManager().readFile({
      filePath: p,
      encoding: 'base64',
      success: res => {
        const b64 = 'data:image/jpeg;base64,' + res.data
        if (b64.length > 900000) {
          wx.hideLoading()
          this.setData({ posting: false, tipShow: true, tipText: '图片太大了，换张小点的' })
          return
        }

        moment.add({
          teamCode: account.currentTeam(),
          userCode: u.code,
          userNick: u.nick,
          image: b64,
          caption: this.data.caption,
          takenAt: this.today()
        }).then(r => {
          wx.hideLoading()
          this.setData({ posting: false })
          if (!r.ok) {
            this.setData({ tipShow: true, tipText: r.msg })
            return
          }
          this.setData({ showPost: false, picPath: '', caption: '' })
          this.load()
          wx.showToast({ title: '记下来了', icon: 'none' })
        })
      },
      fail: () => {
        wx.hideLoading()
        this.setData({ posting: false, tipShow: true, tipText: '读图失败' })
      }
    })
  },

  today() {
    const d = new Date()
    const p = n => (n < 10 ? '0' : '') + n
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
  },

  preview(e) {
    const i = Number(e.currentTarget.dataset.i)
    const item = this.data.list[i]
    if (!item) return
    wx.previewImage({ urls: [item.image], current: item.image })
  },

  removeOne(e) {
    const that = this
    const i = Number(e.currentTarget.dataset.i)
    const item = this.data.list[i]
    if (!item) return
    wx.showModal({
      title: '删掉这张？',
      content: item.caption || '这条精彩时刻',
      confirmText: '删除',
      confirmColor: '#FF3B30',
      success(res) {
        if (!res.confirm) return
        moment.remove(item.id).then(r => {
          if (!r.ok) {
            that.setData({ tipShow: true, tipText: r.msg })
            return
          }
          that.load()
        })
      }
    })
  }
})
