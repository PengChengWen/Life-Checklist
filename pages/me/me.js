const api = require('../../utils/api')
const { dateText, progress } = require('../../utils/life')
const guest = () => wx.getStorageSync('lcLife') || { birthday: '', years: 80 }

Page({
  data: { today: '', birthday: '', years: 80, busy: false },
  showProfile(profile) {
    const today = dateText()
    this.setData({ today, cloud: !!api.token(), count: api.local().length,
      birthday: profile.birthday, years: profile.years,
      stats: progress(profile.birthday, profile.years, today) })
  },
  async run(task) {
    if (this.data.busy) return
    this.setData({ busy: true })
    try { await task() } catch (err) {
      if (!api.token()) this.showProfile(guest())
      api.notify(err)
    } finally { this.setData({ busy: false, count: api.local().length }) }
  },
  onShow() {
    this.run(async () => {
      this.setData({ failed: true, cloud: !!api.token() })
      this.showProfile(api.token() ? await api.request('/me') : guest())
      this.setData({ failed: false })
    })
  },
  login() {
    this.run(async () => {
      this.showProfile(await api.login())
      this.setData({ failed: false })
      wx.showToast({ title: '登录成功' })
    })
  },
  logout() {
    this.run(async () => {
      try { await api.request('/session', 'DELETE') }
      finally {
        wx.removeStorageSync('lcToken')
        this.showProfile(guest())
        this.setData({ failed: false })
      }
    })
  },
  migrate() {
    wx.showModal({ title: '移入当前微信账号？',
      content: '本机的 ' + this.data.count + ' 条愿望（含示例）会加入云端，仅自己可见。成功后会从本机游客清单移除。',
      confirmText: '确认移入',
      success: r => {
        if (r.confirm) this.run(async () => {
          await api.migrate()
          wx.showToast({ title: '移入成功' })
        })
      }
    })
  },
  birthday(e) { this.setData({ birthday: e.detail.value }) },
  years(e) { this.setData({ years: e.detail.value }) },
  save() {
    this.run(async () => {
      const { birthday, years, cloud } = this.data
      if (!birthday || !Number.isInteger(+years) || +years < 1 || +years > 150)
        throw new Error('请选择生日并填写 1 至 150 岁')
      const p = { birthday, years: +years }
      if (cloud) await api.request('/me', 'PUT', p)
      else wx.setStorageSync('lcLife', p)
      this.showProfile(p)
      wx.showToast({ title: '已保存' })
    })
  }
})
