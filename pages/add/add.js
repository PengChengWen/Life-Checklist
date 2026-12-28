const api = require('../../utils/api')
const auth = require('../../utils/auth')
Page({
  data: {
    editing: false, saving: false, isPublic: false,
    title: '', description: '', priority: 1, labels: ['低','中','高']
  },
  onLoad(options) {
    this.auth = api.token()
    if (options.id !== undefined) {
      this.id = Number(options.id)
      this.setData({ editing: true })
    }
  },
  onShow() {
    if (!auth.enter(this)) return
    if (this.auth !== api.token()) return auth.back()
    return this.loadWish()
  },
  back() { auth.back() },
  async loadWish() {
    if (this.data.loading) return
    this.setData({ loading: true, failed: false })
    try {
      if (this.auth !== api.token()) throw new Error('登录状态已变化，请返回清单')
      if (!this.data.editing || this.data.ready) {
        await api.request('/me')
      } else {
        if (!Number.isSafeInteger(this.id) || this.id < 1) throw new Error('愿望不存在')
        const w = await api.detail(this.id)
        this.original = { title: w.title, description: w.description, priority: w.priority, isPublic: !!w.public }
        this.setData(this.original)
      }
      this.setData({ ready: true })
    } catch (err) {
      this.setData({ failed: true })
      api.notify(err)
    } finally { this.setData({ loading: false }) }
  },
  onVisibility(e) { this.setData({ isPublic: e.detail.value }) },

  onInputTitle(e) {
    this.setData({
      title: e.detail.value
    })
  },

  onInputDescription(e) {
    this.setData({
      description: e.detail.value
    })
  },

  onPriorityChange(e) {
    this.setData({
      priority: parseInt(e.currentTarget.dataset.priority)
    })
  },

  async onSubmit() {
    const { title, description, priority } = this.data

    // 验证输入
    if (!title || title.trim() === '') {
      wx.showToast({
        title: '请输入愿望标题',
        icon: 'none',
        duration: 2000
      })
      return
    }

    if (!description || description.trim() === '') {
      wx.showToast({
        title: '请输入愿望描述',
        icon: 'none',
        duration: 2000
      })
      return
    }

    if (this.data.saving || this.data.loading || this.data.failed) return
    this.setData({ saving: true })
    const { editing, isPublic } = this.data
    try {
      const fields = { title: title.trim(), description: description.trim(), priority, public: isPublic }
      if (isPublic) {
          const ok = await new Promise(resolve => wx.showModal({
            title: '确认公开这条愿望？',
            content: '其他登录用户将看到完整标题和描述，请确认没有隐私信息。',
            confirmText: '确认公开',
            success: r => resolve(r.confirm),
            fail: () => resolve(false)
          }))
          if (!ok) return
      }
      if (this.auth !== api.token()) throw new Error('登录状态已变化，请返回清单')
      if (editing) await api.change(this.id, fields)
      else await api.add(fields)
      auth.back()
      wx.showToast({ title: editing ? '修改成功' : '添加成功' })
    } catch (err) {
      api.notify(err)
    } finally {
      this.setData({ saving: false })
    }
  },

  onReset() {
    if (this.data.saving) return
    if (this.data.editing) return this.setData(this.original)
    this.setData({
      title: '',
      description: '',
      isPublic: false,
      priority: 1
    })
  }
})
