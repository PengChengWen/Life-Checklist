const api = require('../../utils/api')
const auth = require('../../utils/auth')

Page({
  data: { agreed: false, busy: false },
  onLoad(options) {
    try { this.next = auth.destination(decodeURIComponent(options.next || '')) }
    catch (_) { this.next = auth.home }
    if (auth.token()) this.resume()
  },
  resume() { wx.reLaunch({ url: this.next }) },
  toggle() { this.setData({ agreed: !this.data.agreed }) },
  terms(e) {
    const privacy = e.currentTarget.dataset.type === 'privacy'
    wx.showModal({
      title: privacy ? '隐私政策' : '用户协议',
      content: privacy
        ? '我们使用微信 OpenID 识别账号，在服务器保存愿望及你填写的生日和目标年龄。登录凭证保存在本机。生日仅用于人生进度。公开后其他登录用户可见愿望标题和描述。你可撤回公开、删除愿望或清除生日。退出登录会清除本机登录凭证。'
        : '登录后可以管理愿望、记录人生进度和浏览广场。请仅发布有权分享的内容，不要公开个人隐私、侵犯他人权益或发布违法信息。你可以随时撤回公开的愿望。',
      showCancel: false, confirmText: '知道了'
    })
  },
  async login() {
    if (this.data.busy) return
    if (!this.data.agreed) return api.notify(new Error('请先阅读并同意协议'))
    this.setData({ busy: true })
    try {
      await api.login()
      this.resume()
    } catch (err) { api.notify(err) }
    finally { this.setData({ busy: false }) }
  }
})
