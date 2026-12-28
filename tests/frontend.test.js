const { test } = require('node:test')
const assert = require('node:assert/strict')
const { progress } = require('../utils/life')
const api = require('../utils/api')

test('calendar age, leap year, and capped progress', () => {
  assert.deepEqual(progress('2000-02-29', 80, '2001-02-28'), { age: 0, days: 365, percent: '1.25' })
  assert.equal(progress('2000-02-29', 80, '2001-03-01').age, 1)
  assert.equal(progress('2000-01-01', 20, '2025-01-01').percent, '100.00')
  assert.equal(progress('', 80), null)
})

test('guest storage, migration retry and session expiry', async () => {
  const db = {}
  global.wx = {
    getStorageSync: k => structuredClone(db[k] || ''),
    setStorageSync: (k, v) => { db[k] = structuredClone(v) },
    removeStorageSync: k => { delete db[k] }
  }
  let app
  global.App = obj => { app = obj }
  require('../app')
  app.onLaunch()
  assert.equal(api.local().length, 8)
  db.lifeChecklist = []
  app.onLaunch()
  assert.equal(api.local().length, 0)
  await api.add({ title: '旅行', description: '海边', priority: 1 })
  await api.change(9, { status: 1 })
  assert.equal(api.local()[0].status, 1)
  const before = await api.detail(9)
  const edit = { title: '看海', description: '看日落', priority: 0 }
  await api.change(9, edit)
  assert.deepEqual(await api.detail(9), { ...before, ...edit })
  await assert.rejects(api.detail(999))
  db.lcToken = 'session'
  let body
  wx.request = req => { body = req.data; req.fail() }
  await assert.rejects(api.migrate())
  assert.equal(api.local().length, 1)
  wx.request = req => {
    assert.deepEqual(req.data, body)
    assert.equal(req.header.Authorization, 'Bearer session')
    req.success({ statusCode: 204 })
  }
  await api.migrate()
  assert.equal(api.local().length, 0)
  wx.request = req => req.success({ statusCode: 401 })
  await assert.rejects(api.request('/me'))
  assert.equal(api.token(), '')
})

test('edit form loads, resets, confirms publication and submits only editable fields', async () => {
  let page, sent, confirm = false
  const auth = 'test-session'
  const row = { title: '原始', description: '描述', priority: 2, public: false, status: 1 }
  global.Page = p => { page = p }
  global.wx = {
    getStorageSync: () => auth,
    setNavigationBarTitle() {},
    showToast() {},
    navigateBack: r => r.success(),
    showModal: r => r.success({ confirm }),
    request(r) {
      assert.ok(r.url.endsWith('/wishes/8'))
      if (r.method === 'GET') return r.success({ statusCode: 200, data: row })
      sent = { method: r.method, data: r.data }
      r.success({ statusCode: 204 })
    }
  }
  require('../pages/add/add')
  page.setData = patch => Object.assign(page.data, patch)
  await page.onLoad({ id: '8' })
  assert.equal(page.data.title, '原始')
  page.setData({ title: '修改' })
  page.onReset()
  assert.equal(page.data.title, '原始')
  page.setData({ title: ' 修改 ', isPublic: true, priority: 0 })
  await page.onSubmit()
  assert.equal(sent, undefined)
  confirm = true
  await page.onSubmit()
  assert.deepEqual(sent, { method: 'PUT', data: { title: '修改', description: '描述', priority: 0, public: true } })
})
