const api = require('../../utils/api')
const auth = require('../../utils/auth')

function icon(title) {
  if (/书|阅读|学|读|写/.test(title)) return 'book'
  if (/树|花|草|植|种|自然/.test(title)) return 'leaf'
  if (/山|海|旅行|露营|日出|徒步|去/.test(title)) return 'tent'
  return 'star'
}

Page({
  data: { rows: [], more: false },
  onShow() { return this.load(true) },
  async onPullDownRefresh() { await this.load(true); wx.stopPullDownRefresh() },
  onReachBottom() { if (this.data.more && !this.data.busy) this.load(false) },
  retry() { this.load(!this.data.rows.length) },
  read(e) {
    const id = this.data.rows[e.currentTarget.dataset.index].id
    this.setData({ expanded: this.data.expanded === id ? null : id })
  },
  actions(e) {
    const row = this.data.rows[e.currentTarget.dataset.index]
    wx.showActionSheet({
      itemList: ['查看完整愿望', '复制愿望文字'],
      success: r => {
        if (r.tapIndex === 0) wx.showModal({ title: row.title, content: row.description, showCancel: false })
        else wx.setClipboardData({ data: row.title + '\n' + row.description })
      }
    })
  },
  async load(reset) {
    if (!auth.enter(this)) return
    const seq = this.seq = (this.seq || 0) + 1
    const rows = reset ? [] : this.data.rows
    this.setData({ rows, failed: false, busy: true, more: false })
    try {
      const page = await api.request('/square' + (rows.length ? '?before=' + rows[rows.length - 1].id : ''))
      if (seq === this.seq) this.setData({
        ready: true, rows: rows.concat(page.map(r => ({ ...r, icon: icon(r.title) }))), more: page.length === 20
      })
    } catch (err) {
      if (seq === this.seq) this.setData({ failed: true })
    } finally { if (seq === this.seq) this.setData({ busy: false }) }
  }
})
