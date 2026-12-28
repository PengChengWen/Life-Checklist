const api = require('../../utils/api')
Page({
  data: { rows: [], more: false },
  onShow() { this.load(true) },
  async onPullDownRefresh() { await this.load(true); wx.stopPullDownRefresh() },
  onReachBottom() { if (this.data.more && !this.data.busy) this.load(false) },
  goMe() { wx.switchTab({ url: '/pages/me/me' }) },
  retry() { this.load(!this.data.rows.length) },
  async load(reset) {
    const seq = this.seq = (this.seq || 0) + 1
    const rows = reset ? [] : this.data.rows
    this.setData({ cloud: !!api.token(), rows, failed: false, busy: true, more: false })
    try {
      if (!api.token()) return
      const page = await api.request('/square' + (rows.length ? '?before=' + rows[rows.length - 1].id : ''))
      if (seq === this.seq) this.setData({ rows: rows.concat(page), more: page.length === 20 })
    } catch (err) {
      if (seq === this.seq) {
        api.notify(err)
        this.setData({ failed: true, cloud: !!api.token() })
      }
    } finally { if (seq === this.seq) this.setData({ busy: false }) }
  }
})
