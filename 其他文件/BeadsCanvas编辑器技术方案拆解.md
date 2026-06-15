# BeadsCanvas 编辑器拼豆图纸生成逻辑拆解

调研时间：2026-06-15

页面：
- https://www.beadscanvas.com/zh/editor

当前页面关键前端包：
- 编辑器主逻辑：`/_next/static/chunks/5522bb0061d03f75.js`
- 色表数据：`/_next/static/chunks/57c9de9fcc32e059.js`
- 导出与 PDF：`/_next/static/chunks/bfec4bf2ee34a5d5.js`
- 基础常量：`/_next/static/chunks/a09ca3decb80c5da.js`

说明：以下是基于当前线上前端包的行为拆解。它是压缩后的客户端代码，结论以可观察到的数据流和函数行为为准。

## 1. 总体技术栈

BeadsCanvas 是 Next.js + React 客户端编辑器。

页面 HTML 只负责加载应用壳和脚本，真正的图纸生成、编辑、导出都在浏览器端完成。核心依赖包括：

- Canvas 2D：图片读取、像素采样、编辑画布渲染、PNG 导出。
- React state：保存当前网格、画布尺寸、工具状态、选中颜色、撤销/重做栈。
- jsPDF：生成可打印 PDF。
- Server Actions / Next 后端引用：登录后保存和读取公开/私有图纸。
- localStorage：未登录保存前的临时状态恢复。

## 2. 色表与品牌方案

编辑器使用统一色表 `ALL_BEAD_COLORS`，字段结构和我们之前整理的库存页一致：

```text
id / name / hex / brand / symbol / material
```

当前色表包括 Mard、Perler、Artkal、Hama、Nabbi、Coco、Panpan、Kaka、Manman、DMC 等品牌/参考色表。

编辑器侧导出的常量名仍叫 `PERLER_COLORS`，但实际值来自 `ALL_BEAD_COLORS`，不是只有 Perler。

基础画板常量：

| 配置 | 值 |
| --- | --- |
| `DEFAULT_GRID_SIZE` | 29 |
| `BOARD_PRESETS.standard` | 29 x 29 |
| `BOARD_PRESETS.mini` | 28 x 28 |
| `BOARD_PRESETS.super` | 49 x 49 |
| `MAX_BOARD_DIMENSION` | 6 |

含义：用户可用 1-6 块板拼接，实际画布尺寸为 `layoutW * boardSize` × `layoutH * boardSize`。

## 3. 新建项目流程

编辑器有两种入口：

### 3.1 空白画布

用户选择：

- 板子预设：29、28、49。
- 横向板数：1-6。
- 纵向板数：1-6。
- 形状：矩形等。

生成结果是二维数组网格：

```text
grid[row][col] = colorId | ""
```

默认空白画布为 `29 x 29`。

### 3.2 图片转图纸

默认配置：

```text
targetWidth: 58
targetHeight: 58
brand: Mard
setId: all
useInventory: false
dithering: false
excludedColors: []
```

用户可控制：

- 目标宽高。
- 品牌。
- 色板套装。
- 是否只使用个人库存颜色。
- 是否开启 dithering。
- 手动排除某些已使用颜色。

## 4. 图片转拼豆核心算法

生成逻辑完全在浏览器端 Canvas 中完成。

流程：

1. 创建 `Image` 对象，设置 `crossOrigin = "Anonymous"`。
2. 图片加载后绘制到隐藏 Canvas。
3. 使用 `getImageData` 读取原图 RGBA 像素。
4. 根据目标网格尺寸，将原图切成 `targetWidth * targetHeight` 个采样块。
5. 对每个采样块计算平均 RGBA。
6. 如果平均 alpha 小于 128，该格置空。
7. 对候选色表中的每个颜色预先转换到 Lab。
8. 将采样块平均 RGB 转 Lab。
9. 用 Lab 欧氏距离找最近颜色。
10. 输出二维 `grid`，每格存品牌颜色 `id`。

候选颜色过滤顺序：

1. 当前选择品牌。
2. 排除用户手动排除的颜色。
3. 如果选择了套装，只保留该套装 `colorIds`。
4. 如果启用个人库存，只保留库存中的 `colorIds`。

### Dithering

开启 dithering 后，使用 Floyd-Steinberg 误差扩散：

```text
右侧     7/16
左下     3/16
正下     5/16
右下     1/16
```

误差来自当前采样块平均 RGB 与匹配色 RGB 的差值，然后扩散到后续格子的 RGB 缓冲区。

### 性能特点

它不是逐像素直接映射，而是先按目标格子做区域平均，再做最近色匹配。这样速度快、结果稳定，也更符合拼豆单格代表一个平均颜色的制作逻辑。

## 5. 编辑器功能

核心编辑工具：

| 工具 | 行为 |
| --- | --- |
| Pen | 单格上色 |
| Eraser | 擦除，支持橡皮大小 |
| Fill | 洪泛填充同色区域 |
| Replace | 全局/区域替换颜色 |
| Picker | 从已有格子取色 |
| Pan | 拖拽平移画布 |

交互状态：

- 支持缩放和平移。
- 支持显示/隐藏网格线。
- 支持显示/隐藏色号。
- 支持显示/隐藏标尺。
- 支持预览模式。
- 支持撤销/重做栈。
- 支持键盘快捷键：撤销、重做、笔、橡皮、填充、替换、取色、平移。

## 6. 导出方案

### 6.1 图纸 PNG

函数行为可概括为：

- 用 Canvas 重新绘制整张图纸。
- 每格 24px。
- 四周绘制行列编号。
- 绘制网格线。
- 每个拼豆用圆角小方块表示。
- 可叠加色号文字。
- 底部生成用色统计小卡片。
- 可显示品牌色板名称。
- 可加水印。
- 输出 `canvas.toDataURL("image/png")`。

导出文件名类似：

```text
pattern-standard-perler-时间戳.png
pattern-high-perler-时间戳.png
```

其中 high 导出需要 Pro 权限，内部通过 `exportScale: 2` 实现更高清。

### 6.2 成品预览 PNG

用 Canvas 按 40px 每格绘制纯色像素块，不显示网格和色号，更像完成后的视觉效果。

### 6.3 材料清单 PNG

统计每个 `colorId` 的数量，按数量降序输出：

```text
brand - id
name
count pcs
```

### 6.4 PDF

PDF 使用 jsPDF 生成，逻辑包括：

- 尝试加载 `/NotoSansSC-Bold.ttf` 以支持中文字体。
- 第一页输出标题和材料清单。
- 后续图纸页按 `29 x 29` 分块分页。
- 每个格子绘制边框、圆形色块和符号。
- 每页包含页码、行列块信息。
- 支持水印。

PDF 分页固定按 29 格切块，这和 standard pegboard 对齐。

## 7. 保存与登录逻辑

未登录时：

- 点击保存会把 `grid`、`size`、`activeBrand` 存到 `localStorage.temp_pattern_data`。
- 同时写入 `localStorage.pending_save_action = "true"`。
- 登录后恢复临时数据并继续保存。

已登录时：

- 通过 Next Server Action 调用 `savePattern` 保存。
- URL 带 `slug` 时调用 `getPattern` 读取图纸。
- 后端返回 `gridData` 后恢复编辑器网格和尺寸。

## 8. 对我们项目的借鉴点

### 可以直接借鉴

1. 图片转图纸用“目标格区域平均 + Lab 最近色”，比直接按缩放图逐点取色更稳。
2. Dithering 使用可选开关，不默认开启，避免初学用户看到噪点过多。
3. 候选色过滤顺序清晰：品牌 -> 套装 -> 库存 -> 手动排除。
4. 图纸导出和成品预览分开，满足“制作”和“展示”两个场景。
5. PDF 按实体板子尺寸分页，便于真实拼装。
6. 未登录保存动作先落 localStorage，再登录恢复，体验顺滑。

### 我们需要强化

1. 小程序端 Canvas / `getImageData` 兼容风险比 Web 更高，需要保留设备真机验证。
2. 大图或 6x6 超大板在小程序端可能要分片处理，不能一次性读写超大 Canvas。
3. BeadsCanvas 只做平均采样，没有看到人像/主体感知，和我们 1.3.0“自动人像识别当前阶段不做”的决策一致。
4. 中文色名不应强制生成；应保留品牌色号和来源英文名，中文名作为别名逐步补。
5. DMC 应放参考色表，不应进入拼豆库存主流程。

## 9. 推荐本地实现方案

建议我们的生成链路按下面拆：

```text
图片输入
  -> 裁剪/缩放参数
  -> 按目标格计算平均 RGBA
  -> 透明阈值过滤
  -> RGB -> Lab
  -> 候选色过滤
  -> 最近色匹配
  -> 可选 Floyd-Steinberg 误差扩散
  -> grid[row][col] = brandColorId
  -> 图纸预览 / 材料清单 / 分页导出
```

数据模型建议：

```text
PatternProject {
  width,
  height,
  brand,
  paletteSetId,
  grid,
  colorStats,
  sourceImageMeta,
  options: {
    dithering,
    transparentThreshold,
    excludedColorIds,
    useInventory
  }
}
```

导出建议：

- PNG 图纸：网格 + 色号 + 材料统计。
- PNG 成品预览：无网格纯视觉效果。
- PDF：按实体板尺寸分页。
- JSON：保留完整项目数据，方便二次编辑。

