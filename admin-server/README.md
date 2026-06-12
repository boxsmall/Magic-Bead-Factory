# 后台云托管服务

这是后台管理台的云托管服务。它托管后台页面，并通过微信官方 HTTP API `tcb/invokecloudfunction` 调用云函数 `adminApi`，避免云托管容器访问 CloudBase 内部服务超时。

## 环境变量

- `ADMIN_TOKEN`：后台管理请求令牌，必须配置。
- `WECHAT_APPID`：小程序 AppID。
- `WECHAT_APPSECRET`：小程序 AppSecret。
- `WECHAT_CLOUD_ENV`：微信云开发环境 ID。
- `ADMIN_ORIGIN`：允许访问的后台来源。生产环境如需跨域访问必须显式配置；本地开发默认 `*`。
- `WECHAT_TLS_INSECURE`：仅排障时设置为 `true` 才会关闭微信 API TLS 证书校验，默认开启校验。

## 本地运行

```bash
npm install
npm start
```

## 接口

- `GET /`：跳转到后台页面。
- `GET /admin/index.html`：后台管理台。
- `GET /healthz`
- `GET /api/admin/snapshot`
- `GET /api/admin/debug`
- `GET /api/admin/tasks`
- `PATCH /api/admin/tasks/:taskId`
- `GET /api/admin/users`
- `GET /api/admin/users/:userId/detail`
- `PATCH /api/admin/users/:userId`
- `GET /api/admin/patterns`
- `GET /api/admin/palette`
- `POST /api/admin/palette`
- `GET /api/admin/safety`
- `POST /api/admin/safety`
- `PATCH /api/admin/safety/:id`
- `GET /api/admin/feedback`
- `POST /api/admin/feedback`
- `PATCH /api/admin/feedback/:id`
- `GET /api/admin/announcements`
- `POST /api/admin/announcements`
- `PATCH /api/admin/announcements/:id`
- `DELETE /api/admin/announcements/:id`
- `GET /api/admin/experience`
- `GET /api/admin/experience/summary`
- `PATCH /api/admin/experience/:id`
- `GET /api/admin/api-configs`
- `PATCH /api/admin/api-configs/:key`
- `GET /api/admin/logs`
- `DELETE /api/admin/logs`
- `GET /api/admin/cost`

所有 `/api/admin/*` 请求都需要请求头：

```text
Authorization: Bearer <ADMIN_TOKEN>
```

## 部署顺序

1. 部署云函数 `cloudfunctions/adminApi`，并配置环境变量 `ADMIN_TOKEN`。
2. 重新发布云托管服务 `admin-server`。
3. 在云托管服务环境变量中配置 `ADMIN_TOKEN`、`WECHAT_APPID`、`WECHAT_APPSECRET`、`WECHAT_CLOUD_ENV`。
4. 打开 `/admin/index.html`，API 地址填写云托管服务地址，例如 `https://express-gek3-263709-10-1437760081.sh.run.tcloudbase.com`。

`WECHAT_CLOUD_ENV` 必须填写云开发环境 ID，例如 `cloudbase-d1gz0uew1b1c921b3`，不要填写云托管环境名或对象存储 bucket 名称。

## 1.2.0 接入说明

- 新增公告管理页：`/admin/announcements.html`，对应集合 `app_announcements`。
- 新增体验监控页：`/admin/experience.html`，对应集合 `experience_events`。
- 用户反馈页已支持满意度评分、问题类型、文字、图片和联系方式。
- 工作台会读取 `feedback_items` 与 `experience_events`，展示今日反馈、待处理反馈和体验异常。
- 如果后台页面已更新但云端看不到新栏目，需要重新发布 `admin-server`，因为云托管使用的是 `admin-server/public/admin` 内的静态文件。
- 如果接口返回旧数据结构或找不到公告/体验接口，需要重新部署 `cloudfunctions/adminApi`。

## TLS 说明

当前服务默认校验 `api.weixin.qq.com` 的 TLS 证书。仅当云托管环境证书链异常且需要临时排障时，才设置 `WECHAT_TLS_INSECURE=true` 关闭校验。

## 当前暂缓能力

- 我的图纸删除并同步云端。
- 内容安全自动检测：已做最小接入，覆盖生成图片、用户昵称、头像、反馈文本和反馈图片。
- 图片质量检测。
- 微信分享卡片。
- 可用色号选择。
- 云端真实图片生成算法。
