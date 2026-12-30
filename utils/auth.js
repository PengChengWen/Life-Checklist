const home = '/pages/index/index'
const token = () => wx.getStorageSync('lcToken')

function enter(page) {
  page.setData({ ...getApp().globalData, guest: !token() })
}

function endSession() {
  wx.removeStorageSync('lcToken')
  wx.reLaunch({ url: home })
}

function back() {
  if (getCurrentPages().length > 1) wx.navigateBack()
  else wx.switchTab({ url: home })
}
module.exports = { token, enter, endSession, back }
