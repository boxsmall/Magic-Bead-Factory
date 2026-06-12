# AI 拼豆图纸微信小程序

本项目是一个微信小程序和后台管理台，用于把用户图片生成拼豆图纸。当前主链路包括图片上传、裁剪编辑、AI 去背景、本地 Canvas 取样、Mard 参考色卡匹配、图纸预览、PNG 导出、我的图纸保存和云端同步。

## 目录

- `miniprogram/`：微信小程序前端。
- `cloudfunctions/`：云函数，包括去背景、数据库初始化、后台管理 API 和生成兜底函数。
- `admin/`：后台管理台静态页面源文件。
- `admin-server/`：后台云托管服务和部署用静态页面副本。
- `tests/`：本地 Node 测试。
- `scripts/preflight-check.js`：上线前本地检查脚本。

## 本地检查

上线前先执行：

```bash
npm run check
```

如果 PowerShell 禁止加载 `npm.ps1`，可改用：

```bash
cmd /c npm run check
```

该命令会检查：

- 关键项目文件是否存在。
- `cloudSetup`、`dbSetup`、`beadProcessor` 的数据库集合清单是否一致。
- 项目内 JavaScript 文件是否能通过 `node --check`。
- `tests/localPatternGenerator.test.js` 是否通过。

`npm test` 当前等同于 `npm run check`。

## 云函数部署

本轮代码修改后，至少需要重新部署：

- `cloudfunctions/dbSetup`
- `cloudfunctions/beadProcessor`
- `cloudfunctions/adminApi`
- `cloudfunctions/contentSecurity`
- 如果去背景服务有配置变化，再部署 `cloudfunctions/imageSegmenter`

部署后打开小程序或手动调用 `dbSetup`，确认云数据库包含：

- `generation_tasks`
- `user_patterns`
- `user_profiles`
- `app_announcements`
- `experience_events`
- `feedback_items`
- `api_configs`
- `palette_colors`
- `safety_items`
- `logs`

## 回归重点

- 上传图片、裁剪/缩放/旋转、AI 去背景、生成图纸。
- 对比描边关闭、轻微、明显三档结果。
- 三视图预览、PNG 导出、保存到我的图纸。
- 我的图纸打开、删除，并确认云端 `user_patterns` 同步删除。
- 后台同步、公告新增/更新/删除、日志清空、体验事件和反馈列表。

可按 [上线回归检查清单.md](./上线回归检查清单.md) 逐项记录验证结果。

更多部署步骤见 [云开发部署步骤.md](./云开发部署步骤.md)。
