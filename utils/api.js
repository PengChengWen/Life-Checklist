const { baseURL } = require('../config')
const { token, endSession } = require('./auth')
const guestKey = 'lcGuestWishes'
const legacyKey = 'lifeChecklist'
function stored(key) {
  const rows = wx.getStorageSync(key)
  return Array.isArray(rows) ? rows : []
}
const local = () => token() ? stored(legacyKey).concat(stored(guestKey)) : []
const notify = err => wx.showToast({ title: err.message || '请求失败，请重试', icon: 'none' })

function request(path, method = 'GET', data) {
  const auth = token()
  return new Promise((resolve, reject) => {
    if (!auth && path !== '/login') {
      return reject(new Error('请先登录'))
    }
    wx.request({
      url: baseURL + path, method, data, timeout: 12000,
      header: { Authorization: auth ? 'Bearer ' + auth : '' },
      success(res) {
        if (auth !== token()) return reject(new Error('登录状态已变化'))
        if (res.statusCode === 401 && auth) {
          endSession()
          return reject(new Error('登录已过期，已切换到本机清单'))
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

async function list() {
  return token() ? request('/wishes') : stored(guestKey)
}

async function add(item) {
  if (token()) return request('/wishes', 'POST', item)
  const rows = stored(guestKey)
  const now = Date.now()
  const id = rows.reduce((next, row) => Math.max(next, row.id + 1), now)
  const wish = { ...item, id, status: 0, createTime: now, completeTime: 0 }
  wx.setStorageSync(guestKey, [...rows, wish])
  return wish
}

function guestIndex(rows, id) {
  const index = rows.findIndex(row => row.id === id)
  if (index < 0) throw new Error('愿望不存在')
  return index
}

async function detail(id) {
  if (token()) return request('/wishes/' + id)
  const rows = stored(guestKey)
  return rows[guestIndex(rows, id)]
}

async function change(id, fields) {
  if (token()) return request('/wishes/' + id, fields ? 'PUT' : 'DELETE', fields)
  const rows = stored(guestKey)
  const index = guestIndex(rows, id)
  if (fields) {
    const wish = rows[index]
    Object.assign(wish, fields)
    if (fields.status !== undefined) wish.completeTime = fields.status ? Date.now() : 0
  } else rows.splice(index, 1)
  wx.setStorageSync(guestKey, rows)
}

async function migrate() {
  const auth = token()
  if (!auth) throw new Error('请先登录')
  await importRows(auth, legacyKey, 'local-')
  await importRows(auth, guestKey, 'guest-')
}

async function importRows(auth, key, prefix) {
  const rows = stored(key)
  // Retain each batch key across retries, including lost responses.
  while (rows.length) {
    if (token() !== auth) throw new Error('登录状态已变化')
    const items = rows.slice(0, 100)
    const source = prefix + items[0].createTime + '-' + items[0].id
    await request('/import', 'POST', { source, items })
    rows.splice(0, items.length)
    wx.setStorageSync(key, rows)
  }
}
module.exports = { token, local, request, login, list, add, detail, change, notify, migrate }
