App({
  onLaunch() {
    const button = wx.getMenuButtonBoundingClientRect()
    const info = wx.getWindowInfo()
    this.globalData = {
      top: button.top || info.statusBarHeight + 6,
      bar: button.height || 32
    }
  }
})
