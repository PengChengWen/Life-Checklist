const api = require('../../utils/api')
const auth = require('../../utils/auth')
Page({
  data: { checklist: [], labels: ['低','中','高'], filters: ['全部','未完成','已完成'], filterStatus: -1 },
  onShow() { return this.loadChecklist() },
  async onPullDownRefresh() {
    await this.loadChecklist()
    wx.stopPullDownRefresh()
  },
  async loadChecklist() {
    if (!auth.enter(this)) return
    const seq = this.seq = (this.seq || 0) + 1
    this.setData({ failed: false })
    this.auth = api.token()
    try {
      const rows = await api.request('/wishes')
      if (seq !== this.seq) return
      this.rows = rows.sort((a,b) => a.status - b.status || b.priority - a.priority || b.createTime - a.createTime)
      const completedCount = rows.filter(w => w.status === 1).length
      this.setData({ ready: true, totalCount: rows.length, completedCount, pendingCount: rows.length - completedCount })
      this.showRows()
    } catch (err) {
      if (seq === this.seq) this.setData({ failed: true, ready: false })
      api.notify(err)
    }
  },
  showRows() {
    const status = this.data.filterStatus
    this.setData({ checklist: this.rows.filter(w => status === -1 || w.status === status) })
  },
  menu(e) {
    const row = this.rows.find(w => w.id === e.currentTarget.dataset.id)
    if (!row) return
    wx.showActionSheet({
      itemList: ['编辑愿望', row.public ? '撤回公开' : '公开到愿望广场', '删除愿望'],
      success: r => [this.editItem,this.togglePublic,this.deleteItem][r.tapIndex].call(this,e)
    })
  },
  onFilterChange(e) {
    this.setData({ filterStatus: Number(e.currentTarget.dataset.status) })
    this.showRows()
  },

  async update(id, fields) {
    if (this.busy) return
    if (api.token() !== this.auth) return this.loadChecklist()
    this.busy = true
    try {
      await api.change(id, fields)
      await this.loadChecklist()
    } catch (err) {
      api.notify(err)
      if (api.token() !== this.auth) this.loadChecklist()
    } finally { this.busy = false }
  },

  toggleStatus(e) {
    const row = this.rows.find(w => w.id === e.currentTarget.dataset.id)
    if (row) this.update(row.id, { status: 1 - row.status })
  },

  togglePublic(e) {
    const row = this.rows.find(w => w.id === e.currentTarget.dataset.id)
    if (!row || !this.auth) return
    if (row.public) return this.update(row.id, { public: false })
    wx.showModal({
      title: '公开到愿望广场？',
      content: '其他登录用户将看到标题和完整描述。请确认没有个人隐私信息。你可以随时撤回。',
      confirmText: '确认公开',
      success: r => { if (r.confirm) this.update(row.id, { public: true }) }
    })
  },

  deleteItem(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({ title: '删除愿望？', content: '删除后无法恢复。',
      success: r => { if (r.confirm) this.update(id) } })
  },


  editItem(e) {
    if (this.busy) return
    if (this.auth !== api.token()) return this.loadChecklist()
    wx.navigateTo({ url: '/pages/add/add?id=' + e.currentTarget.dataset.id })
  },

  goToAdd() {
    wx.navigateTo({
      url: '/pages/add/add'
    })
  },

  onShareAppMessage() {
    return {
      title: '人生清单 - 记录你这一生想要去做的事情',
      path: '/pages/index/index'
    }
  }
})
