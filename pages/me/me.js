const api = require('../../utils/api')
const auth = require('../../utils/auth')
const { dateText, progress } = require('../../utils/life')

Page({
  onShareAppMessage: require('../../utils/share'),
  data: { busy: false, ages: Array.from({ length: 150 }, (_, i) => (i + 1) + ' 岁') },
  showProfile({ birthday, years }) {
    const today = dateText()
    const stats = progress(birthday, years, today)
    if (stats) {
      stats.percent = Number(stats.percent)
      stats.days = String(stats.days).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    }
    const [y,m,d] = birthday.split('-')
    this.setData({ today, stats, years, birthday, ready: true, failed: false,
      birthdayText: birthday ? y + '年' + Number(m) + '月' + Number(d) + '日' : '' })
  },
  async run(task) {
    if (!api.token() || this.data.busy) return
    this.setData({ busy: true })
    try { await task() }
    catch (err) {
      this.setData({ failed: true })
      api.notify(err)
    } finally { this.setData({ busy: false, count: api.local().length }) }
  },
  onShow() { return this.refresh() },
  login() {
    wx.navigateTo({ url: '/pages/login/login' })
  },
  refresh() {
    auth.enter(this)
    if (this.data.guest) return
    return this.run(async () => {
      this.setData({ failed: false })
      this.showProfile(await api.request('/me'))
    })
  },
  logout() {
    if (this.data.busy) return
    wx.showModal({
      title: '退出登录？', content: '云端数据会保留，下次登录后可继续使用。',
      confirmText: '退出', confirmColor: '#ed3530',
      success: async r => {
        if (!r.confirm) return
        this.setData({ busy: true })
        try { await api.request('/session', 'DELETE') }
        catch (err) { if (api.token()) api.notify(new Error('网络异常，仅退出当前设备')) }
        finally {
          if (api.token()) auth.endSession()
        }
      }
    })
  },
  migrate() {
    wx.showModal({
      title: '移入当前微信账号？',
      content: '共 ' + this.data.count + ' 条本地愿望会移入云端，仅自己可见。成功后会从本机移除。',
      confirmText: '确认移入',
      success: r => {
        if (r.confirm) this.run(async () => {
          await api.migrate()
          wx.showToast({ title: '移入成功' })
        })
      }
    })
  },
  clearBirthday() {
    wx.showModal({ title: '清除出生日期？', content: '人生进度将暂停显示。',
      success: r => { if (r.confirm) this.save({ birthday: '' }) } })
  },
  birthday(e) { this.save({ birthday: e.detail.value }) },
  years(e) { this.save({ years: Number(e.detail.value) + 1 }) },
  save(patch) {
    return this.run(async () => {
      const { birthday, years } = this.data
      this.showProfile(await api.request('/me', 'PUT', { birthday, years, ...patch }))
      wx.showToast({ title: '已保存' })
    })
  }
})
