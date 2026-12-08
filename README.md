# 科目二物理实验室 / Car License Simulator

**当前版本：v2.2.0**（网页版、Steam 桌面版与飞牛版同源；GitHub Pages 已同步全屏游戏大厅）

一个面向从未接受过驾培的人的交互式网页小游戏。它不让你死背点位，而是让你先看见车辆怎么走，再亲手开一遍，最后用物理叠加层解释「为什么会这样」。

在线体验：<https://skilyxx.github.io/car-license-simulator/>

## 游戏大厅（v2.2.0 起为默认首页）

打开页面先进入**全屏游戏大厅**，不再是网页表单：顶部是星级/成就/音效/视角资源栏，左侧是快捷功能列，中间是主视觉大卡片与四关宫格，右侧是竞赛/实战/实验台入口，底部是导航和「快速开始」。

点任意关卡卡片直接进入全屏操作区，`Esc` 或退出按钮回到大厅。顶部常驻键盘按键条（`W/A/S/D`、`C`、`空格`、`V`、`Esc`），竞技场内也有一条；视角按钮显示中文标签（追尾/第一人称/俯视），按 `V` 循环切换。四关卡片各带一张 SVG 场地示意图，右下「经典初级场 · 开始训练」是快速入口。

大厅里的星星、段位、成就与关卡星标都来自同一份本地存档。吉祥物是内联 SVG，背景是纯 CSS 赛道；中文使用内嵌的思源黑体子集（SIL OFL），完全离线，不依赖系统字体。

> v2.2.0 已同步到 GitHub Pages 与四个安装包；线上首页即为全屏游戏大厅，并包含本版的键盘提示、SVG 卡片配图与思源黑体子集。

## 自动发版（GitHub Actions）

源码推送到 `main` 会自动更新 GitHub Pages；推送 `v*` 标签（例如 `v2.2.0`）会触发 `.github/workflows/release.yml`：云端并行构建四个产物、校验版本一致性，然后用 `GITHUB_TOKEN` 自动创建 Release 并上传资产。本机不需要跳板机、PAT 或手工上传；旧脚本 `scripts/publish-release.py` 仅保留作应急手动补传。

## 项目目标

1. **把玄学点位还原成物理**：所有操作都能用「只有前轮会转向，后轮永远跟着车身走」这一条推出。
2. **降低驾校初学挫败感**：先理解再操作，撞线时告诉你是打早了还是回晚了，而不是直接判错。
3. **手机可玩、随时可练**：纯静态页面，支持触控与横屏竞赛模式。
4. **用游戏化维持练习动力**：星级、段位、通关结算与本地进度存档。

## 四个项目

- **转向实验室**：调前轮转角，观察 `R = L ÷ tan(δ)`。
- **倒车入库**：为什么后轮先进库才可控。
- **侧方停车**：幽灵车演示「前进去位会撞」。
- **直角转弯**：前后轮轨迹分离，看懂内轮差。

## 实战处置（独立模块）

顶部「🚨 实战处置」进入 `incidents.html`。12 个真实路况场景：高速弯内积水打滑、雨雪天前驱/后驱打滑、不超齐头车、上马路牙子、倒车、窄路非机动车道泊位、前后轮爆胎、即将追尾乘员避险、爆胎叫救援、墙角擦伤；另附可配置参数的「报保险还是自费」计算器。每个场景先做选择，再看到后果动画和原理讲解。纯静态、离线可用，手机适配。

## 三维视角（WebGL2 + WASM）

默认以**追尾视角**进入，画面由原生 WebGL2 实时渲染：程序化赛道、红白路缘、看台/灯塔/建筑、车辆模型、天空与距离雾。点顶部「🎥」或按 `V` 循环切换三种视角：

1. **追尾视角**：跟随车后的第三人称视角，参考赛车游戏构图。
2. **第一人称**：相机放在车头前缘，视野开阔，不遮挡画面。
3. **俯视**：回到原来的 Canvas2D 教学视角，显示转向圆心、转弯圆、前后轮轨迹等完整物理叠加层。

`render3d.js` 无任何第三方依赖，纯 WebGL2；`physics-wasm.js` 是由 `scripts/make-physics-wasm.py` 生成的 WASM 内核，负责转向积分 `theta += v·tan(δ)/L·dt`，加载失败时自动回退 JS 版本，结果一致。WebGPU 未作为默认后端：移动端与 Safari 支持尚未普及，WebGL2 能保证同一份包在网页、Electron、飞牛上都能跑。

## 操作

- 键盘：`W/A/S/D` 或方向键驾驶，`C` 回正，空格刹停，`R` 重来，`V` 切换视角。
- 手机：进入「竞赛模式」后，左侧是左右转向，右侧是前进/倒车/刹车，横屏体验最佳。
- 点击顶部「🏁 竞赛模式」进入全屏操作；`ESC` 退出。

## Steam 版（v2.2.0）

`steam/` 目录是把同一套游戏封装成桌面应用、准备上架 Steam 的完整工程。

- 免费上架、无广告、无内购；已预留成就与云存档接口。
- 加入手柄支持（Steam Deck 可用）：左摇杆/十字键转向、RT 前进、LT 倒车、X 回正、Y 重来、RB 下一关、Start 菜单。
- 桌面最小字号统一到 12px，默认窗口 1280×800，符合 Steam Deck 显示要求。
- 所有资源本地化，已移除外部统计脚本，可完全离线运行。

文档入口：

- [steam/STEAM_PUBLISH.md](steam/STEAM_PUBLISH.md)：从零注册 Steamworks 到上传构建、过审的完整清单
- [steam/STORE_ASSETS.md](steam/STORE_ASSETS.md)：商店页文案、标签、素材规格
- [steam/ACHIEVEMENTS.md](steam/ACHIEVEMENTS.md)：9 个成就的配置表与触发条件
- [CHANGELOG.md](CHANGELOG.md)：版本更新记录
- [DESIGN.md](DESIGN.md)：设计方案、交互逻辑与项目目标

## GitHub Releases（唯一产物渠道）

**所有构建产物都不进源码仓库**，统一发布到 GitHub Releases。v2.2.0 已上线：`https://github.com/skilyxx/car-license-simulator/releases/tag/v2.2.0`：

- `Subject2Lab-2.2.0-win-x64.zip`：Windows x64 便携版
- `Subject2Lab-2.2.0-linux-amd64.deb`：Linux x64 Debian 包
- `subject2lab-v2.2.0-nosign.fpk`：飞牛未签名测试包
- `subject2-physics-lab-html5-v2.2.0.zip`：itch.io / Game Jolt / Newgrounds 通用 HTML5 包

`GITHUB_TOKEN=<PAT> python scripts/publish-release.py` 会校验四个产物并上传到 Release；PAT 只需该仓库 Contents 读写权限，脚本不会把令牌写入仓库或资料库。

## 其他免费发布渠道

`scripts/package-itch.sh` 会把网页版打包成 itch.io / Game Jolt / Newgrounds 通用的 HTML5 上传包（约 54 KB，含三维渲染与实战处置模块，无外部依赖）。执行后见 `dist/itch/`，发布走 Releases，不提交到仓库。

- [ITCH_PUBLISH.md](ITCH_PUBLISH.md)：平台对比、itch.io 十分钟上架步骤、Microsoft Store / TapTap 后续路线。

## 飞牛 fnOS 应用

`fnos/` 是把同一套网页做成飞牛 NAS 应用的工程：Python 统一网关静态服务，不占端口，`platform=all`。

- `bash scripts/build-fnos.sh` → `fnos/dist/subject2lab-v2.2.0-nosign.fpk`（本地测试用，不能上架）。
- 正式上架需开发者账号与签名证书，见 [FNOS_PUBLISH.md](FNOS_PUBLISH.md)；证书就位后脚本自动产出签名包。
- 飞牛应用中心是本地 NAS 应用，没有售卖收入；适合自己 NAS 上随时打开。

## 本地运行

网页版：直接用浏览器打开 `index.html` 即可，不需要构建、不需要安装依赖。

Steam 版：先执行 `steam/scripts/build.sh`（Windows 用 `build.ps1`）生成 `steam/dist/win-unpacked`，双击其中的 exe 试玩；上架时按 `STEAM_PUBLISH.md` 走上传流程。
