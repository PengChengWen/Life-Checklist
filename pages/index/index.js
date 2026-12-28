const api = require('../../utils/api')
// pages/index/index.js
Page({
  data: {
    checklist: [],
    filterStatus: -1, // -1-全部，0-未完成，1-已完成
    empty: false,
    totalCount: 0,
    completedCount: 0,
    pendingCount: 0
  },

  onShow() {
    this.loadChecklist()
  },

  async onPullDownRefresh() {
    await this.loadChecklist()
    wx.stopPullDownRefresh()
  },

  async loadChecklist() {
    const version = this.version = (this.version || 0) + 1
    const auth = api.token()
    this.setData({ cloud: !!auth, loading: true, failed: false, checklist: [], empty: false,
      totalCount: 0, completedCount: 0, pendingCount: 0 })
    this.rows = []
    try {
      const rows = auth ? await api.request('/wishes') : api.local()
      if (version !== this.version) return
      this.auth = auth
      this.rows = rows
      const completedCount = rows.filter(w => w.status === 1).length
      this.setData({ totalCount: rows.length, completedCount, pendingCount: rows.length - completedCount })
      this.showRows()
    } catch (err) {
      if (version !== this.version) return
      api.notify(err)
      this.setData({ failed: true })
    } finally {
      if (version === this.version) this.setData({ loading: false })
    }
  },

  showRows() {
    const checklist = this.filterChecklist(this.rows, this.data.filterStatus)
      .map(w => ({ ...w, createTimeStr: this.formatTime(w.createTime) }))
    this.setData({ checklist, empty: !checklist.length })
  },

  formatTime(timestamp) {
    const date = new Date(timestamp)
    const now = new Date()
    const diff = now - date
    
    const minute = 60 * 1000
    const hour = 60 * minute
    const day = 24 * hour
    const month = 30 * day
    const year = 365 * day
    
    if (diff < minute) {
      return '刚刚'
    } else if (diff < hour) {
      return Math.floor(diff / minute) + '分钟前'
    } else if (diff < day) {
      return Math.floor(diff / hour) + '小时前'
    } else if (diff < month) {
      return Math.floor(diff / day) + '天前'
    } else if (diff < year) {
      return Math.floor(diff / month) + '个月前'
    } else {
      return Math.floor(diff / year) + '年前'
    }
  },

  filterChecklist(list, status) {
    if (status === -1) {
      return list.sort((a, b) => {
        // 按优先级和创建时间排序
        if (a.status !== b.status) {
          return a.status - b.status // 未完成的在前
        }
        if (a.priority !== b.priority) {
          return b.priority - a.priority // 优先级高的在前
        }
        return b.createTime - a.createTime // 新的在前
      })
    }
    return list.filter(item => item.status === status)
      .sort((a, b) => {
        if (a.priority !== b.priority) {
          return b.priority - a.priority
        }
        return b.createTime - a.createTime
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

  goMe() { wx.switchTab({ url: '/pages/me/me' }) },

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

