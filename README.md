# 人生清单

原生微信小程序，后端使用 Go、Gin、GORM 和 MySQL。小程序项目根目录保持不变，后端位于 `backend/`，小程序打包时排除后端和测试目录。

## 开发联调

1. 在微信开发者工具中导入仓库根目录，使用项目配置的 AppID。
2. 当前 [config.js](config.js) 使用服务器的 HTTPS IP 地址。仅为开发联调，项目私有配置已关闭合法域名校验。不要在前端保存 AppSecret、数据库密码或服务器凭据。
3. 未登录时直接进入游客清单，可在本机增删改查、标记完成、浏览和添加愿望灵感。个人中心可主动进入登录页，也可取消。勾选协议并点击「微信一键登录」后返回个人中心。退出登录或会话过期会返回游客首页。
4. 游客清单与旧版数据分开保存。登录后显示云端清单，断网不会自动切换到游客模式。可在个人中心点击「移入本机愿望」确认迁移旧版和游客清单。按 100 条一批上传，原样重试不重复导入。仅在服务端确认成功后移除对应本机记录。
5. 在个人中心选择出生日期和目标年龄后自动保存。按自然日计算周岁、已度过天数和人生进度。目标年龄默认 80 岁，进度最多显示 100%。
6. 点击清单卡片编辑标题、描述、优先级。「恢复原值」可撤销尚未保存的修改。左侧圆圈切换完成状态，右侧更多菜单提供编辑、删除。
7. 愿望仅自己可见。「愿望灵感」从 pages/square/templates.js 的 8 类 200 条预设模板中随机展示 8 条。选择分类或换一批可刷新，点击 ＋ 以中优先级加入清单，已有同名愿望显示勾选。

## 分享小程序

在个人中心点击「分享小程序给好友」，或从任意页面右上角菜单转发给好友或群聊。游客也可分享。分享卡片使用固定插图，接收者打开自己的清单首页。

## 服务端

使用 Go 1.26 及以上版本。环境变量 `MYSQL_DSN` 使用 MySQL 驱动格式，示例为 `USER:PASSWORD@tcp(127.0.0.1:3306)/lfc?charset=utf8mb4&parseTime=true`。本地运行通过环境变量 `WX_SECRET` 传入对应小程序密钥。启动后自动维护 lc_users、lc_sessions、lc_wishes 和 lc_imports 四张表。

```sh
cd backend
go test -tags=nomsgpack ./...
go vet -tags=nomsgpack ./...
go run -tags=nomsgpack .
```

在仓库根目录用 Node.js 18 或更高版本运行 `node --test tests/frontend.test.js`。

### 已部署的服务

- systemd 单元为 `life-checklist.service`，程序位于 `/opt/life-checklist/server`，仅监听 `127.0.0.1:18276`。
- `/etc/life-checklist/db.env` 定义 MYSQL_DSN，`/etc/life-checklist/secret` 只存放微信密钥。两个文件仅 root 可读写，修改后执行 `systemctl restart life-checklist`。
- Nginx 在 HTTPS 站点中引入 `/opt/life-checklist/nginx.inc`。HTTP 上下文定义 `limit_req_zone $binary_remote_addr zone=lc_api:5m rate=6r/s;`。外部路径前缀为 `/life-api`，代理时去掉该前缀。
- 检查服务可执行 `systemctl status life-checklist` 和 `curl -fsS http://127.0.0.1:18276/health`。健康检查会访问数据库，wechatConfigured 仅表示密钥已配置。
- 更新时在 backend 目录用 `GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -tags=nomsgpack -o server .` 交叉编译（此命令使用 POSIX shell 语法）。上传为 server.new，赋予执行权限后原子替换并重启服务。

### 接口

除健康检查和登录外，请携带 `Authorization: Bearer <token>`。微信登录凭证由服务端兑换，登录会话有效期为 30 天，数据库只存储会话令牌摘要。

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | /health | 连通性检查 |
| POST | /login | 用 wx.login 的 code 换取会话 |
| DELETE | /session | 注销当前会话 |
| GET / PUT | /me | 读取或保存 birthday 和 years |
| GET / POST | /wishes | 查询自己的清单或创建愿望，仅本人可见 |
| GET / PUT / DELETE | /wishes/:id | 读取自己的愿望，按需更新 title、description、priority、status 或删除愿望 |
| POST | /import | 按 source 和 items 迁移游客数据 |

## 正式发布前

配置 HTTPS 域名，将其加入微信小程序 request 合法域名，在 config.js 中替换主机并保留 /life-api 前缀。恢复开发者工具域名校验，验证真实微信登录和双账号数据隔离。先更新后端再发布小程序。新版服务启动时清除历史公开标记，保留原愿望。旧 /square 路由应返回 404。
