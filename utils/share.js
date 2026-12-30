// 固定封面和首页路径，避免分享当前页截图或编辑中的愿望 ID。
module.exports = function onShareAppMessage() {
  return {
    title: '人生清单｜写下你想做的事，一件件去实现',
    path: '/pages/index/index',
    imageUrl: '/assets/plane.png'
  }
}
