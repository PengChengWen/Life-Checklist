const { baseURL } = require('../config')
const token = () => wx.getStorageSync('lcToken')
const local = () => wx.getStorageSync('lifeChecklist') || []
const notify = err => wx.showToast({ title: err.message || '请求失败，请重试', icon: 'none' })

function request(path, method = 'GET', data) {
  const auth = token()
  return new Promise((resolve, reject) => {
    wx.request({
      url: baseURL + path, method, data, timeout: 12000,
      header: { Authorization: auth ? 'Bearer ' + auth : '' },
      success(res) {
        if (auth !== token()) return reject(new Error('登录状态已变化'))
        if (res.statusCode === 401) wx.removeStorageSync('lcToken')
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

async function add(item) {
  if (token()) return request('/wishes', 'POST', item)
  const rows = local()
  const id = Math.max(wx.getStorageSync('nextId') || 1, ...rows.map(w => w.id + 1))
  rows.push({ ...item, id, status: 0, createTime: Date.now() })
  wx.setStorageSync('lifeChecklist', rows)
  wx.setStorageSync('nextId', id + 1)
}

async function detail(id) {
  if (token()) return request('/wishes/' + id)
  const row = local().find(w => w.id === id)
  if (!row) throw new Error('愿望不存在')
  return row
}

async function change(id, fields) {
  if (token()) return request('/wishes/' + id, fields ? 'PUT' : 'DELETE', fields)
  const rows = local()
  const i = rows.findIndex(w => w.id === id)
  if (i < 0) throw new Error('愿望不存在')
  if (!fields) rows.splice(i, 1)
  else if (fields.status !== undefined) {
    rows[i].status = fields.status
    rows[i].completeTime = fields.status ? Date.now() : 0
  } else {
    const { title, description, priority } = fields
    Object.assign(rows[i], { title, description, priority })
  }
  wx.setStorageSync('lifeChecklist', rows)
}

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
