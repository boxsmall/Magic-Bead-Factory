# Pinbead 创作工作台拼豆图纸生成逻辑拆解

调研时间：2026-06-15

页面：
- https://pinbead.com/create
- https://pinbead.com/workbench.html

当前关键前端包：
- 入口页主包：`/assets/index-CVXTIKxk.js`
- 工作台主包：`/assets/workbench-xRO7i0z5.js`
- 上传弹窗：`/assets/image-upload-modal-Bf2Wbqvd.js`
- 待处理上传缓存：`/assets/pending-upload-BIrFWcL8.js`
- 鉴权与主转换 API：`/assets/auth-C8ftvJLz.js`
- 色板数据：`/assets/palettes-DTPMhhag.js`
- Mard 291 色板：`/assets/mard291Palette-C-Z7-ZI2.js`

说明：以下结论基于当前线上页面 HTML 和压缩后的前端脚本。前端能确认请求参数、页面状态和数据结构；普通图纸转换的具体像素算法在 Pinbead 后端执行，只能从入参、出参和特殊分支推断技术方案。

## 1. 总体架构

Pinbead 的 `/create` 不是实际编辑器，而是创作入口页。真正的图纸生成与编辑集中在 `/workbench.html`。

整体技术栈判断：

- Vite 打包的原生前端应用，不是 Next.js 页面。
- Canvas 2D 用于图片预处理、裁剪、透明检测、上传前压缩、图纸预览、图纸编辑和导出绘制。
- IndexedDB 用于跨页面暂存上传图片，默认 10 分钟过期。
- localStorage 用于保存工作台设置、服务地址覆盖、绘制偏好和部分恢复状态。
- 普通照片转图纸依赖后端接口 `/api/converter/process`。
- 部分特殊模式会走独立服务：本地千刀/GPU 服务或 direct-board 云服务。
- 登录后可保存到账号，并通过上传签名把原图上传到对象存储。

## 2. 页面入口关系

`/create` 页面提供三个主入口：

1. 上传图片生成图纸。
2. 像素图对齐入口。
3. 空白板工作台，跳转 `/workbench.html?source=blank`。

入口页只负责打开上传弹窗或跳转工作台。页面中明确保留了注释：Workbench 已拆分到 `/workbench.html`，说明生成器已经从首页应用中独立出来。

## 3. 上传弹窗流程

上传弹窗负责把用户图片整理成工作台可消费的 pending upload。

默认配置：

```text
gridSize: 78
paletteKey: mard291
colorLimit: 0
colorAuto: false
```

可选板型：

| 值 | 文案含义 |
| --- | --- |
| 48 | 迷你板 |
| 54 | 小板 |
| 78 | 中板 |
| 104 | 大板 |

可选色板：

| key | 含义 |
| --- | --- |
| `bead221` | 221 色基础色板 |
| `mard291` | Mard 291 色板 |
| `professionalReference` | 专业参考色板 |
| `classic` | 经典色板 |
| `mini` | 迷你色板 |

颜色数量控制：

- 范围是 0 到 48。
- `0` 表示全部颜色。
- 也提供 `auto` 自动颜色数量选项。

裁剪比例：

- 自由比例。
- 1:1。
- 4:3。
- 3:4。

上传处理逻辑：

1. 用户点击上传按钮或拖拽图片。
2. 弹窗进入图片预览与裁剪步骤。
3. 用户选择裁剪比例、板型、色板和颜色数量。
4. 前端用 Canvas 绘制裁剪结果。
5. 前端通过小范围采样判断是否存在透明像素。
6. 如果需要保留透明，则输出 PNG。
7. 如果不需要透明，则输出 JPEG。
8. 大图会被压缩：透明或 PNG 场景保留更高尺寸，普通 JPEG 会压到较小边界。
9. 处理后的文件写入 IndexedDB。
10. 跳转到 `/workbench.html`。

pending upload 使用 IndexedDB 保存，过期时间约 10 分钟。这样做的目的很明确：避免把大图片塞进 URL，也避免刷新或跨页面跳转时丢失图片。

## 4. 工作台默认状态

工作台核心配置默认值如下：

```text
gridSize: 96
gridHeight: 96
boardTiling: null
gridAspectLock: true
cropMode: none
cropZoom: 1
ditheringMode: off
paletteKey: mard291
colorLimit: 0
colorAuto: false
quantizeMode: ""
colorSelection: ""
edgeStrength: 0
imageAdjust:
  brightness: 0
  contrast: 0
  saturation: 0
  sharpen: 0
  smooth: 0
denoise: off
faceCropMode: ""
imageStyle: ""
cleanLevel: 1
```

实际上传入口默认给的是 78，但工作台内部默认值是 96。进入工作台后会根据 pending upload、URL 参数或用户选择覆盖。

工作台支持的板型仍然围绕 48、54、78、104 展开。代码里还出现了网格尺寸边界：

```text
min grid: 8
max grid: 2048
default board tile: 104
direct-board max colors: 64
```

## 5. 内容预设

工作台提供内容类型预设。不同预设会改动锐化、平滑、降噪、量化和选色策略。

| 预设 | 主要倾向 |
| --- | --- |
| generic | 通用默认 |
| person | 人像，偏平滑与空间量化 |
| animal | 动物，增强锐化，使用 Lab/kmeans 选色倾向 |
| object | 物体，偏 logo 风格 |
| plant | 植物，提高饱和度 |
| landscape | 风景，轻度降噪 |
| cartoon | 卡通，轻度降噪、空间量化、锐化和平滑 |
| anime | 动漫，中度降噪、空间量化、平滑更强 |
| pixel | 像素图，走 direct-board 风格 |

这里能看出 Pinbead 不只是简单“缩图 + 最近色”，而是在普通后端转换前，把不同图片类型转成一组参数，让后端用不同策略处理。

## 6. 普通图纸生成接口

普通模式调用：

```text
POST /api/converter/process
Content-Type: application/json
```

请求体有两种形态：

```text
首次转换：
{
  image: "data:image/...",
  options: {...}
}

复用已上传图片：
{
  imageId: "...",
  options: {...}
}
```

前端会把 HTMLImageElement 绘制到 Canvas，最长边压到约 2000，再转成 dataURL。若检测到透明像素则使用 PNG，否则使用 JPEG，JPEG 质量约 0.86。

options 主要字段：

```text
gridSize
gridHeight
cropMode
cropZoom
cropOffsetX
cropOffsetY
boardTiling
palette
backgroundMode
backgroundTolerance
imageAdjust
resizeMode
colorLimit
colorSelection
partitionOptions
ditheringMode
quantizeMode
denoise
imageStyle
cleanLevel
clarityLevel
sizeAdaptive
faceSelect
contentPreset
edgeStrength
edgeThreshold
faceCropParams
```

返回后前端取：

```text
response.data.pattern
response.data.imageId
```

`imageId` 会被缓存在 WeakMap 中。后续只改参数、不换图片时，前端会复用 `imageId`，减少重复上传原图。若后端返回 409，前端会清掉旧 `imageId` 并重新提交 base64 图片。

错误处理上，前端专门识别：

```text
converter_busy
converter_duplicate_inflight
converter_wait_timeout
```

这些错误会统一提示“当前使用人数较多，请稍后再试”。这说明普通转换接口有排队、去重或并发控制。

## 7. 特殊生成路线

### 7.1 千刀/GPU 本地服务

当 `imageStyle` 是 `qiandao` 时，工作台不会走普通 `/api/converter/process`，而是调用本地服务。

默认服务地址：

```text
http://127.0.0.1:7900/qiandao
```

可通过 localStorage 覆盖：

```text
pindou_qiandao_url
```

请求方式是 `FormData`，字段包括：

```text
file
colors
board
fit_mode
crop_center_x
crop_center_y
crop_zoom
preset=qiandao
background_clean_luma
background_clean_chroma
brightness
contrast
saturation
sharpen
smooth
denoise
palette_json
```

界面文案里出现“本地 4090 GPU 渲染 3-8 秒”，说明这是给高性能本地服务预留的专业处理路线，不是普通用户浏览器端算法。

### 7.2 direct-board 云服务

当 `imageStyle` 是 `direct-board` 时，工作台调用 direct-board 服务。

默认接口：

```text
/direct-board/v1/patterns/direct-board
```

可通过 localStorage 覆盖：

```text
pindou_direct_board_url
```

请求逻辑：

1. 根据原图宽高和目标板尺寸计算目标宽高。
2. 使用 `createImageBitmap` 与 Canvas 生成新的 PNG 文件。
3. `target_colors` 限制到最多 64。
4. 通过 query 参数传：

```text
board={width}x{height}
target_colors={n}
sample_method=dominant
```

5. 图片本体通过 `FormData` 的 `image` 字段上传。
6. 前端维护一个最多 24 条的缓存，避免重复请求。

direct-board 更像是“像素风图片按板面直转”，并且使用 dominant sample，而不是普通照片的复杂转换路线。

## 8. 输出数据模型

工作台内部统一使用 `pattern` 对象：

```text
width
height
totalCells
beadCount
pixels
colors
```

`pixels` 是一维数组，长度等于 `width * height`。每个元素是颜色对象或空值。

保存或导出项目时，会转成更完整的项目格式：

```text
format
version
id
name
createdAt
source: pindou
grid:
  width
  height
palette:
  name
  colors
cells:
  encoding: rle-index
  data
tiling
materials
beadCount
```

其中 `cells` 使用 RLE index 编码，说明它不是直接把每个格子的完整颜色对象写入文件，而是用颜色索引压缩保存。

## 9. 编辑器能力

工作台不是只生成预览图，它还包含完整编辑能力。可观察到的能力包括：

- 输出模式切换：拼豆图、图纸/符号图、原图参考。
- 网格线颜色和粗细设置。
- 画笔、拖拽、选区、套索、复制、粘贴。
- 撤销、重做。
- 颜色替换与颜色数量缩减。
- 混豆模式。
- 材料统计。
- 参考图与生成图对照。
- 重新上传图片。
- 下载图纸菜单。

这些能力说明 Pinbead 的产品定位不是“一次性生成图片”，而是“生成后继续修图、修色、导出、保存”的工作台。

## 10. 空白板流程

空白板入口是：

```text
/workbench.html?source=blank
```

前端会创建空白 pattern，并生成类似：

```text
blank-{width}x{height}.png
```

的内部文件名。空白板默认也使用 `mard291` 色板。背景可以是透明或白色，后续用户通过编辑工具手动画图。

## 11. 保存与账号体系

保存到“我的”需要登录。未登录时会提示先登录或注册。

保存接口：

```text
POST /api/patterns
```

保存的数据来自当前 `pattern` 和项目元信息。

如果有原图，保存成功后还会继续走原图上传流程：

1. 请求 `/api/uploads/signature` 获取上传签名。
2. 加载 COS JS SDK。
3. 把原图上传到对象存储。
4. 调用 `/api/patterns/{id}/original-image` 绑定原图。

已保存图纸可通过：

```text
/api/users/me/patterns?limit=100
```

读取。

## 12. 用户操作流程拆解

### 12.1 图片生成图纸

1. 用户进入 `/create`。
2. 点击上传图片生成图纸。
3. 选择或拖入图片。
4. 在弹窗中预览图片。
5. 裁剪图片，可选择自由比例、正方形、横向或竖向比例。
6. 选择板型：48、54、78、104。
7. 选择色板：221 色、Mard 291、专业参考、经典或迷你。
8. 选择颜色数量：全部、自动或手动限制。
9. 确认后，前端把图片裁剪并压缩。
10. 图片被写入 IndexedDB pending upload。
11. 页面跳转到 `/workbench.html`。
12. 工作台读取 pending upload 并显示原图与生成区域。
13. 用户继续调整尺寸、裁剪、内容预设、抖动、降噪、锐化、平滑、颜色数量等参数。
14. 点击或触发生成。
15. 普通模式调用 `/api/converter/process`。
16. 特殊模式调用本地千刀服务或 direct-board 服务。
17. 返回 `pattern` 后，工作台更新拼豆预览、图纸视图和材料统计。
18. 用户用编辑工具手动修色、替换颜色、框选调整。
19. 用户导出图片、图纸或保存到账号。

### 12.2 空白板创作

1. 用户进入 `/create`。
2. 点击空白板。
3. 跳转 `/workbench.html?source=blank`。
4. 工作台创建空白 pattern。
5. 用户选择颜色并手动画格。
6. 可继续使用选区、复制、粘贴、撤销、重做和材料统计。
7. 最后导出或登录保存。

### 12.3 像素图对齐

入口页和上传弹窗里都能看到 pixel-align 入口。上传弹窗在像素对齐模式下会跳转：

```text
/pixel-align.html?source=image
```

本次重点拆解的是 `/create` 到 `/workbench.html` 的图纸生成链路，pixel-align 独立页面没有继续深挖。根据命名和入口行为，它更像是针对已有像素图的对齐、裁剪或板面适配工具，而不是普通照片转换器。

## 13. 可借鉴点

对我们的小程序/后台方案有参考价值的点：

1. 上传前先做浏览器端压缩和透明检测，减少后端压力。
2. 大图片不要用 URL 参数传递，使用 IndexedDB 或本地临时存储承接跨页面流程。
3. 生成接口支持 `imageId` 复用，参数调整时避免重复上传原图。
4. 内容预设不要只是 UI 标签，要落到锐化、平滑、降噪、量化、选色等具体参数。
5. 图纸结果统一成 `pattern.width / height / pixels / colors / beadCount`，便于预览、编辑、导出和保存复用。
6. 保存项目时使用索引和 RLE 编码，减少存储体积。
7. 普通生成、像素图直转、本地高质量服务可以拆成三条路线，而不是塞进一个接口。
8. 生成后的手动编辑能力很关键，用户需要修色、替换颜色和撤销重做。

## 14. 与 BeadsCanvas 的主要差异

BeadsCanvas 更偏浏览器端单页编辑器，图片转拼豆主要在前端 Canvas 内完成。

Pinbead 更偏“前端工作台 + 后端转换服务”：

- 前端负责上传预处理、参数组织、编辑器交互和导出。
- 普通照片转换由后端 `/api/converter/process` 完成。
- 特殊风格可以走本地 GPU 或 direct-board 云服务。
- 对并发、重复请求和等待超时有明确处理。
- 登录保存和原图对象存储链路更完整。

因此，如果参考 Pinbead，重点不是照搬某个最近色算法，而是参考它的工作台架构：上传暂存、参数化生成、结果编辑、项目保存、原图关联和多转换路线。
