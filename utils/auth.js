const home = '/pages/index/index'
const token = () => wx.getStorageSync('lcToken')
let redirecting = false

function destination(path) {
  return /^\/pages\/(index\/index|square\/square|me\/me|add\/add(?:\?id=[1-9]\d*)?)$/.test(path) ? path : home
}

function currentPath() {
  const stack = getCurrentPages()
  const page = stack[stack.length - 1]
  if (!page) return home
  const id = page.options && page.options.id
  return destination('/' + page.route + (page.route === 'pages/add/add' && id ? '?id=' + id : ''))
}

function requireLogin(next = currentPath()) {
  if (redirecting) return
  redirecting = true
  wx.reLaunch({
    url: '/pages/login/login?next=' + encodeURIComponent(destination(next)),
    complete: () => { redirecting = false }
  })
}

function enter(page) {
  page.setData(getApp().globalData)
  if (!token()) {
    page.setData({ ready: false })
    requireLogin()
    return false
  }
  return true
}

function back() {
  if (getCurrentPages().length > 1) wx.navigateBack()
  else wx.switchTab({ url: home })
}
module.exports = { home, token, destination, requireLogin, enter, back }
