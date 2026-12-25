# 光屿修图 Studio

面向摄影师和 Coser 的本地修图工作台。桌面界面参考像素蛋糕的精修工作流程，采用顶部工具栏、中央画布、右侧分类与折叠面板、底部照片胶片条。手机端使用可横向滑动的分类栏。

## 打开工作台

安装 Node.js 20 及以上版本后运行 `npm run dev`，打开终端显示的地址。AI 模型需要通过本地工作台地址加载，直接双击 HTML 无法保证模型可用。

## 精修工具

- 导入多张照片，在图库与胶片条之间选择图片。支持原图、分屏对比、缩放、抓手和构图参考线。
- 人像面板提供皮肤、面部重塑、眼睛、牙齿、妆容、头发和手部的局部调整。展开项目后点击「定位区域」，再点击画布定位。区域大小可调。
- 衣物和背景面板提供局部平滑、亮度或色彩等调整。Coser 面板集中展示妆面、假发、衣物和角色预设。
- 色彩面板提供亮度、对比度、高光、阴影、色温和 HSL 八色调整。
- 顶部工具栏提供居中裁剪、旋转、液化、污点修复与仿制图章。液化时拖动画布上的局部区域。图章先在局部面板选择来源，或按住 Alt 点击来源，再点击目标。
- 支持撤销、重做、历史记录和重置。Command/Ctrl+Z 撤销，Command/Ctrl+Shift+Z 重做，Command/Ctrl+O 导入，Command/Ctrl+K 搜索功能。

## 预设与批量处理

点击顶部预设入口打开推荐库，或在右下角保存个人预设。预设包含全局调整与局部区域参数，支持强度调节。个人预设可通过 JSON 文件导入和分享。

在胶片条勾选照片，选择已调好的照片，再点击同步调整。同步全局人像和色彩参数，保留各照片的局部区域与画笔记录。批量导出会生成包含 PNG 图片的 ZIP 文件。

## 桌面软件

```sh
npm install
npm run desktop
```

在对应系统上运行 `npm run build:desktop` 构建 macOS 或 Windows 安装包。正式分发需要配置平台签名。

## 手机 App

```sh
npm install
npm run build:web
npx cap add ios
npx cap add android
npm run mobile:sync
```

用 Xcode 打开 `ios/App/App.xcworkspace`，或用 Android Studio 打开 `android`。iOS 构建需要 macOS 和 Xcode，Android 构建需要 Android Studio 和 SDK。配置签名后可安装到设备。修改界面后运行 `npm run mobile:sync` 更新资源。

## 实现范围

当前使用本地画布和 MediaPipe 模型处理。液化使用局部像素变形，手动画笔修复使用邻近纹理复制。生成式 AI 修复、RAW 解码及云端项目同步尚未接入。照片与编辑历史保存在当前会话中，关闭前请导出。高分辨率批量导出会占用较多内存，建议分组处理。

## 参考

工作流程参考像素蛋糕公开的[操作指南](https://www.pixcakes.com/guide)、[预设说明](https://wiki.pixcakeai.com/guide/9393.html)和[预设分享说明](https://wiki.pixcakeai.com/guide/9394.html)。界面、示例插画和预设格式使用光屿自己的实现。

## 精修面板更新

人像面板按瑕疵、皮肤、面部、表情、牙齿、眼睛、妆容、头发、手脚和身体分组。人物可手动添加和定位，各自保留局部区域。局部面板支持画笔、线性渐变、径向渐变、亮度范围和颜色范围蒙版，可调整亮度、对比度、饱和度、色温、透明度及反转。

调色面板提供复合与 RGB 曲线。预设库支持分组、搜索及个人预设文件，曲线和蒙版也可保存到预设。照片胶片条支持星级、留用和排除旗标、色标、筛选及排序。快捷键 0 至 5 设置星级，P 留用，X 排除。

点击顶部「项目」可保存或打开本地项目文件。文件包含原始图片、编辑参数和照片标记。打开项目会将照片加入当前工作区。多人定位可由本地模型完成，局部位置也可以手动修正。尚无生成式修复模型。

## 人像细分参数

人像面板按祛除瑕疵、皮肤调整、面部重塑、表情管理、牙齿美化、眼睛增强、妆容调整、头发调整、手部美化、脚部美化和全身美型分组。每项支持数值输入和滑杆，部分左右参数可联动。点击「定位」查看区域，选择「定位区域」后在画布点击目标。可单独调整区域宽高。人物区域比例决定默认定位范围。

这些效果使用本地像素处理、面部关键点和人物分割结果。部分形变仍使用区域近似，肤色保护也使用亮度和饱和度规则。生成式修补和商业软件的专有算法尚未接入。

## 本地 AI 精修

在「人像」或「Coser」面板展开「AI 自动精修」。导入照片后会自动分析，也可以点击「分析 / 重新分析」。首次加载模型可能需要一些时间。

- 使用 MediaPipe Face Landmarker 定位多张脸及五官。人像细分滑杆会使用检测到的面部区域。
- 使用 Selfie Multiclass 分割背景、头发、身体皮肤、面部皮肤、衣物和其他区域。皮肤与头发的部分细分调整会结合分割蒙版。
- 单人近景额外使用 Hair Segmenter 保守补充头发区域。多人照片使用多类别分割。
- 「自然精修」提供皮肤柔化、局部瑕疵淡化和提亮。「自然轮廓」提供轻度轮廓形变。「Coser 色彩」提供头发、服装与唇色调整。
- 在「分割预览与修正」选择类别并显示分割。点击「涂抹分区」在画布上画出修正区域。「恢复原分区」画笔恢复模型原始分类。完成后结束画笔并隐藏分割预览。

模型在设备本地运行，项目已包含权重和运行组件。桌面版通过本机地址加载资源，手机构建会复制这些资源。手机端性能和 WebView 兼容性仍需在实际设备验证。

当前使用原始预训练权重，没有重新训练或微调。瑕疵淡化使用局部像素处理，尚无专门训练的痘痘检测或生成式修复模型。Coser 功能使用通用分割加手动修正，尚未训练假发、道具或复杂妆容专用模型。人体塑形及手脚定位仍需手动调整。照片效果需要用真实人像和 Coser 样片进一步评估。

### 模型来源

- [MediaPipe GitHub](https://github.com/google-ai-edge/mediapipe) 和 [Face Landmarker 文档](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker)
- [Image Segmenter 文档](https://developers.google.com/edge/mediapipe/solutions/vision/image_segmenter)，含 Selfie Multiclass 与 Hair Segmenter 分类说明
- 运行组件使用 `@mediapipe/tasks-vision` 0.10.21，模型来自 Google 官方模型存储。许可文本位于 `assets/ai/LICENSE-APACHE-2.0.txt`。分发前请同时核对上游模型卡与第三方许可要求。

权重文件 SHA-256

- face_landmarker.task · 64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff
- selfie_multiclass.tflite · c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0
- hair_segmenter.tflite · 2628cf3ce5f695f604cbea2841e00befcaa3624bf80caf3664bef2656d59bf84
