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

global.getApp = () => ({ globalData: { top: 52, bar: 32 } })
global.getCurrentPages = () => [{ route: 'pages/add/add', options: { id: '8' } }]

test('protected pages redirect to login and return to original route after consent', async () => {
  let token = '', url, page, requests = 0
  global.Page = p => { page = p; page.setData = data => Object.assign(p.data, data) }
  global.wx = {
    getStorageSync: () => token,
    setStorageSync: (k, v) => { token = v },
    reLaunch: r => { url = r.url; if (r.complete) r.complete() },
    showToast() {},
    login: r => r.success({ code: 'test' }),
    request: r => {
      requests++
      assert.ok(r.url.endsWith('/login'))
      r.success({ statusCode: 200, data: { token: 'session' } })
    }
  }
  for (const name of ['index','square','me','add']) {
    const path = '../pages/' + name + '/' + name
    require(path)
    global.getCurrentPages = () => [{ route: 'pages/' + name + '/' + name, options: { id: '8' } }]
    if (page.onLoad) page.onLoad({ id: '8' })
    await page.onShow()
    assert.equal(decodeURIComponent(url), '/pages/login/login?next=/pages/' + name + '/' + name + (name === 'add' ? '?id=8' : ''))
    delete require.cache[require.resolve(path)]
  }
  require('../pages/login/login')
  page.onLoad({ next: url.split('next=')[1] })
  await page.login()
  assert.equal(requests, 0)
  page.toggle()
  await page.login()
  assert.equal(url, '/pages/add/add?id=8')
  assert.equal(requests, 1)
})

test('guest access is blocked, old data migrates only after login and 401 clears session', async () => {
  const db = { lifeChecklist: [{ id: 9, createTime: 100, title: '旅行', description: '海边', priority: 1 }] }
  let url
  global.wx = {
    getStorageSync: k => structuredClone(db[k] || ''),
    setStorageSync: (k, v) => { db[k] = structuredClone(v) },
    removeStorageSync: k => { delete db[k] },
    reLaunch: r => { url = r.url; r.complete() }
  }
  assert.equal(api.local().length, 0)
  await assert.rejects(api.add({ title: 'test' }))
  await assert.rejects(api.change(9))
  await assert.rejects(api.detail(9))
  assert.equal(db.lifeChecklist.length, 1)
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
  assert.ok(url.startsWith('/pages/login/login?next='))
})

test('edit form loads, resets, submits only editable fields', async () => {
  let page, sent
  const auth = 'test-session'
  const row = { title: '原始', description: '描述', priority: 2, public: false, status: 1 }
  global.Page = p => { page = p }
  global.wx = {
    getStorageSync: () => auth,
    setNavigationBarTitle() {},
    showToast() {},
    switchTab() {},
    request(r) {
      assert.ok(r.url.endsWith('/wishes/8'))
      if (r.method === 'GET') return r.success({ statusCode: 200, data: row })
      sent = { method: r.method, data: r.data }
      r.success({ statusCode: 204 })
    }
  }
  require('../pages/add/add')
  page.setData = patch => Object.assign(page.data, patch)
  page.onLoad({ id: '8' })
  await page.onShow()
  assert.equal(page.data.title, '原始')
  page.setData({ title: '修改' })
  page.onReset()
  assert.equal(page.data.title, '原始')
  page.setData({ title: ' 修改 ', priority: 0 })
  await page.onSubmit()
  assert.deepEqual(sent, { method: 'PUT', data: { title: '修改', description: '描述', priority: 0 } })
})

test('inspiration batches filter locally and add private wishes once', async () => {
  const templates = require('../pages/square/templates')
  assert.equal(new Set(templates.map(t => t.title)).size, 200)
  assert.ok(templates.every(t => t.title.length <= 50 && t.description && t.description.length <= 500))
  let page, pending
  const wishes = [], posts = []
  global.Page = p => { page = p; p.setData = patch => Object.assign(p.data, patch) }
  global.wx = {
    getStorageSync: () => 'token',
    showToast() {},
    request(r) {
      assert.ok(r.url.endsWith('/wishes'))
      if (r.method === 'GET') return r.success({ statusCode: 200, data: wishes })
      posts.push(r.data)
      pending = r
    }
  }
  require('../pages/square/square')
  await page.onShow()
  const event = dataset => ({ currentTarget: { dataset } })
  assert.equal(page.data.categories.length, 9)
  for (const category of page.data.categories) {
    page.filter(event({ category }))
    const ids = new Set(page.data.rows.map(t => t.id))
    assert.equal(ids.size, 8)
    page.shuffle()
    assert.equal(page.data.rows.length, 8)
    assert.ok(page.data.rows.every(t => !ids.has(t.id) && (category === '全部' || t.category === category)))
  }
  const { id, title, description } = page.data.rows[0]
  const tap = event({ id })
  const first = page.join(tap)
  await page.join(tap)
  assert.deepEqual(posts, [{ title, description, priority: 1 }])
  pending.fail()
  await first
  assert.equal(page.data.rows[0].added, false)
  const retry = page.join(tap)
  wishes.push(posts[1])
  pending.success({ statusCode: 201, data: wishes[0] })
  await retry
  assert.ok(page.data.rows[0].added)
  await page.onShow()
  await page.join(tap)
  assert.equal(posts.length, 2)
  wishes.pop()
  await page.onShow()
  assert.equal(page.data.rows[0].added, false)
})
