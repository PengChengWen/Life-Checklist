const api = require('../../utils/api')
const auth = require('../../utils/auth')
const templates = require('./templates')
const batchSize = 8

Page({
  onShareAppMessage: require('../../utils/share'),
  data: {
    categories: ['全部', ...new Set(templates.map(t => t.category))],
    category: '全部', rows: [], ready: false
  },
  onShow() { return this.load() },
  async onPullDownRefresh() {
    try { await this.load(true) } finally { wx.stopPullDownRefresh() }
  },
  async load(refresh = false) {
    auth.enter(this)
    if (this.data.saving) return
    const seq = this.seq = (this.seq || 0) + 1
    const token = api.token()
    this.setData({ ready: false, failed: false })
    try {
      const wishes = await api.list()
      if (seq !== this.seq) return
      this.added = new Set(wishes.map(w => w.title))
      if (this.auth !== token) this.batch = null
      this.auth = token
      if (!this.batch || refresh) this.shuffle()
      else this.render()
    } catch (err) {
      if (seq === this.seq) this.setData({ failed: true })
    }
  },
  retry() { return this.load() },
  filter(e) {
    const category = e.currentTarget.dataset.category
    if (category === this.data.category) return
    this.setData({ category })
    this.shuffle()
  },
  shuffle() {
    const category = this.data.category
    const previous = new Set(this.batch || [])
    const pool = templates.filter(t => (category === '全部' || t.category === category) && !previous.has(t))
    this.batch = []
    while (pool.length && this.batch.length < batchSize) {
      const i = Math.floor(Math.random() * pool.length)
      this.batch.push(pool.splice(i, 1)[0])
    }
    this.setData({ expanded: null })
    this.render()
  },
  render() {
    const rows = this.batch.map(t => ({ ...t, added: this.added.has(t.title) }))
    this.setData({ rows, ready: true })
  },
  read(e) {
    const id = e.currentTarget.dataset.id
    this.setData({ expanded: this.data.expanded === id ? null : id })
  },
  async join(e) {
    if (!this.data.ready || this.data.saving) return
    if (api.token() !== this.auth) return this.load()
    const row = this.batch.find(t => t.id === e.currentTarget.dataset.id)
    if (!row || this.added.has(row.title)) return
    this.setData({ saving: row.id })
    try {
      await api.add({ title: row.title, description: row.description, priority: 1 })
      this.added.add(row.title)
      this.render()
      wx.showToast({ title: '已加入人生清单' })
    } catch (err) {
      api.notify(err)
    } finally { this.setData({ saving: null }) }
  }
})
