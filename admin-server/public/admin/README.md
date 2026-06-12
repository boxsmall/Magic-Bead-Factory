# 神奇拼豆工厂后台管理台

这是项目内置的后台管理平台，入口为 `admin/index.html`。当前版本支持两种数据模式：

- 本地模式：导入云数据库 JSON 后在浏览器本地管理。
- 云端模式：配置云托管 `admin-server` API 地址和 `ADMIN_TOKEN` 后，同步和修改云端数据。

## 使用方式

1. 打开 `admin/index.html`。
2. 如果已经部署 `admin-server`，点击右上角“API 设置”，填写云托管 API 地址和 `ADMIN_TOKEN`。
3. 点击“同步云端”，从云数据库拉取最新数据。
4. 如果暂时不用云托管，也可以点击“导入云数据库 JSON”，导入从云开发数据库导出的集合数据。
5. 在左侧栏目进入对应页面处理数据。
6. 点击“导出全部数据”可备份当前后台数据。

## 云端服务架构

后台页面由 `admin-server` 云托管服务托管。数据库读写链路为：

```text
后台页面
→ admin-server 云托管服务
→ 微信官方 tcb/invokecloudfunction
→ cloudfunctions/adminApi
→ 云数据库
```

`admin-server` 需要配置环境变量：

- `ADMIN_TOKEN`：后台请求令牌，必须和 `adminApi` 一致。
- `WECHAT_APPID`：小程序 AppID。
- `WECHAT_APPSECRET`：小程序 AppSecret。
- `WECHAT_CLOUD_ENV`：云开发环境 ID，例如 `cloudbase-d1gz0uew1b1c921b3`。
- `ADMIN_ORIGIN`：允许访问后台的来源，测试阶段可留空。

`adminApi` 云函数需要配置环境变量：

- `ADMIN_TOKEN`：后台请求令牌，必须和 `admin-server` 一致。

后台页面配置的 API 地址应填写云托管服务根地址，例如：

```text
https://express-gek3-xxx.sh.run.tcloudbase.com
```

配置完成后，后台会请求：

```text
https://express-gek3-xxx.sh.run.tcloudbase.com/api/admin/snapshot
```

任务状态、用户会员、色卡、安全项、反馈、API 配置和日志操作都会写入云端数据库。

后台数据会保存在浏览器 `localStorage` 中。导入新 JSON 时会按任务 ID、用户 ID、色号等字段合并去重。

## 支持的数据集合

- `generation_tasks`：生成任务、失败重试、成本统计。
- `user_patterns`：用户保存的图纸文件。
- `user_profiles`：用户 openid、头像昵称、会员等级、生成次数、保存数量、封禁状态和后台备注。
- `palette_colors`：色卡颜色维护。
- `safety_items`：内容安全待处理记录。
- `feedback_items`：用户反馈记录。
- `app_announcements`：小程序公告配置，包含展示页面、展示规则、优先级和生效时间。
- `experience_events`：小程序和后台的体验事件、业务错误和待处理异常。
- `api_configs`：API 单价、日限额、启用状态。
- `logs`：后台操作日志。

## 页面功能

- 工作台：查看任务、用户、作品、成本和待处理事项。
- 生成任务：筛选任务、查看失败原因、标记重试、标记成功。
- 色卡管理：新增色号、查看色卡、导出色卡 JSON。
- 图纸文件：查看用户保存的图纸，导出作品数据。
- 内容安全：展示小程序内容安全检测写入的 `safety_items` 风险记录，也支持人工新增和处理。
- 用户反馈：查看满意度评分、问题类型、文字描述、反馈图片、联系方式，并标记处理状态。
- 公告管理：新建、编辑、启用、停用和删除小程序公告，配置展示页面、展示频率、优先级和有效期。
- 体验监控：查看体验事件、业务错误、Canvas/导出/生成失败记录，并标记已处理。
- 成本统计：按 API 配置估算去背景和云上传成本。
- 用户管理：查看用户、筛选用户、调整会员等级、封禁/解封、维护后台备注、查看用户任务和作品。
- API 配置：维护 API 单价、日限额和启用状态。
- 日志监控：查看和清理后台操作日志。

## 1.2.0 新增运营能力

- 小程序上传图片后进入图片编辑弹窗，确认后使用编辑结果生成拼豆图，避免原图和制图内容不一致。
- 结果页增加满意度评分和问题反馈入口，反馈支持文字、问题类型和最多 3 张图片。
- 开发者联系方式从 `api_configs` 的 `developer_contact` 配置读取，不写死在小程序前端。
- 小程序内公告由 `app_announcements` 管理，支持 `once`、`daily`、`every_launch` 展示规则。
- 体验事件写入 `experience_events`，用于追踪生成失败、Canvas 采样失败、PNG 导出失败、保存失败和后台同步失败。
- 后台工作台增加今日反馈、待处理反馈、体验异常等运营指标。

## 生产部署注意

1. 后台静态页修改后，需要重新发布 `admin-server`，否则云托管中的 `/admin/*.html` 仍是旧版本。
2. 云函数 `adminApi` 修改后，需要在微信开发者工具中重新“上传并部署：云端安装依赖”。
3. 数据库需要存在 `app_announcements`、`experience_events`、`feedback_items`、`api_configs` 等集合。
4. 小程序端如果读取公告集合，需要把 `app_announcements` 设置为客户端可读、不可写；运营写入仍通过后台管理端完成。
5. 微信体验分析 Web SDK 只建议在正式域名和生产环境开启；业务错误仍以 `experience_events` 为主。

## 当前边界

当前后台仍保留 JSON 导入/导出能力，方便备份和排查。正式运营时建议使用 HTTP 云函数模式，不要把云开发管理密钥放在前端页面中。

当前暂缓或未接入：

- PDF 图纸导出。
- 我的图纸删除并同步云端。
- 内容安全自动检测：已做最小接入，覆盖生成图片、用户昵称、头像、反馈文本和反馈图片。
- 图片质量检测。
- 微信分享卡片。
- 可用色号选择。
- 云端真实图片生成算法。
