const { baseURL } = require('../config')
const { token, requireLogin } = require('./auth')
const local = () => {
  const rows = wx.getStorageSync('lifeChecklist')
  return token() && Array.isArray(rows) ? rows : []
}
const notify = err => wx.showToast({ title: err.message || '请求失败，请重试', icon: 'none' })

function request(path, method = 'GET', data) {
  const auth = token()
  return new Promise((resolve, reject) => {
    if (!auth && path !== '/login') {
      requireLogin()
      return reject(new Error('请先登录'))
    }
    wx.request({
      url: baseURL + path, method, data, timeout: 12000,
      header: { Authorization: auth ? 'Bearer ' + auth : '' },
      success(res) {
        if (auth !== token()) return reject(new Error('登录状态已变化'))
        if (res.statusCode === 401 && auth) {
          wx.removeStorageSync('lcToken')
          requireLogin()
        }
        if (res.statusCode >= 200 && res.statusCode < 300) return resolve(res.data)
        reject(new Error((res.data && res.data.error) || '服务暂不可用'))
      },
      fail: () => reject(new Error('网络连接失败，请检查网络'))
    })
  })
}

async function login() {
  const code = await new Promise((resolve, reject) => wx.login({
    success: r => r.code ? resolve(r.code) : reject(new Error('未获取到微信登录凭证')),
    fail: () => reject(new Error('请检查微信登录状态'))
  }))
  const result = await request('/login', 'POST', { code })
  wx.setStorageSync('lcToken', result.token)
  return result.profile
}

const add = item => request('/wishes', 'POST', item)
const detail = id => request('/wishes/' + id)
const change = (id, fields) => request('/wishes/' + id, fields ? 'PUT' : 'DELETE', fields)

async function migrate() {
  const auth = token()
  if (!auth) throw new Error('请先登录')
  const rows = local()
  // Retain each batch key across retries, including lost responses.
  while (rows.length) {
    if (token() !== auth) throw new Error('登录状态已变化')
    const items = rows.slice(0, 100)
    const source = 'local-' + items[0].createTime + '-' + items[0].id
    await request('/import', 'POST', { source, items })
    rows.splice(0, items.length)
    wx.setStorageSync('lifeChecklist', rows)
  }
}
module.exports = { token, local, request, login, add, detail, change, notify, migrate }
