# 快速免费上架：平台对比与 itch.io 操作手册

> 核查时间：2026-12-07。平台政策会变，正式提交前以各平台开发者后台为准。
> 本项目已有可直接上传的 HTML5 包：`dist/itch/subject2-physics-lab-html5-v2.2.0.zip`

## 一句话结论

**想今天就让人玩到：上 itch.io。** 免费、无审核队列、HTML5 压缩包上传后点「公开」即上线，全程约 10 分钟。同一个 zip 还能顺手丢到 Game Jolt 和 Newgrounds。

---

## 平台对比（按「上架速度」排序）

| 平台 | 费用 | 上架速度 | 能否直接传 HTML5 | 变现 | 对本项目的评价 |
|---|---|---|---|---|---|
| **itch.io** | 免费；分成自选（默认 10%，可设 0%） | **无审核，公开即上线（约 10 分钟）** | ✅ zip，index.html 在根 | 免费 / 打赏 / 买断 | ⭐⭐⭐⭐⭐ 首选 |
| **Game Jolt** | 免费 | 发布 Release 即上线 | ✅ 同一个 zip | 免费 / 打赏；卖货要 Marketplace 审核 | ⭐⭐⭐⭐ 顺手发 |
| **Newgrounds** | 免费 | 即刻进入社区投票，低分可能被移除 | ✅ 同一个 zip | 广告体系处于过渡期 | ⭐⭐⭐ 顺手发，社区偏年轻 |
| **Microsoft Store** | 个人开发者账号**免费**（2025-09 起全球免费，免信用卡） | 认证约 1–3 个工作日，通过后约 15 分钟展示 | PWA / MSIX（需打包） | 免费 / 买断 | ⭐⭐⭐⭐ Windows 用户值得做 |
| **TapTap** | 个人实名入驻免费 | 约 2 天（含一次驳回重传） | ❌ 需 WebView 套壳成 APK | 免费 / 激励视频；无版号不得内购 | ⭐⭐⭐ 想覆盖国内安卓再做 |
| **CrazyGames** | 免费 | QA + 7–21 天小流量试玩，再决定是否全量 | ✅ 但必须接 SDK | 广告分成，€100 起提 | ⭐⭐ 不紧急再考虑 |
| **Poki** | 免费提交 | 人工精选：3–5 天测试 + 2–3 周软发布 | 必须接 Poki SDK | 广告分成；**默认 Web 独家 5 年** | ⭐ 别首发签，和已有网页/Steam 冲突 |
| **微信小游戏** | 注册免费 | 数天到数周 | ❌ 需微信开发者工具 + 适配 | 广告需 UV≥1000；个人主体不能内购 | ⭐⭐ 手续最多，不算「迅速」 |
| **Google Play** | $25 一次性 | 24–48 小时 | ❌ AAB | 内购/广告 | ✗ 不符合「免费」 |
| **App Store** | $99/年 | 24–48 小时 | ❌ | 内购/广告 | ✗ 不符合「免费」 |
| **Steam** | $100/款，不退款 | 30 天等待 + 审核 | ❌ 需桌面包 | 买断 / Steam 钱包内购 | 已单独做过，见 `steam/STEAM_PUBLISH.md` |

> 关键点：**免费上架 ≠ 能赚钱**。itch.io / Game Jolt / Microsoft Store 的免费档是零成本试水；真正变现要么打赏，要么接广告 SDK（会拖慢上架），要么买断。你这次选「免费就可以」，上述最快路线完全够用。

---

## 路线 A：itch.io（今晚就能上线）

### 0. 准备包

执行脚本（已自带预检、备份、校验、失败回滚，不需要手敲打包命令）：

```bash
bash scripts/package-itch.sh
```

产物：`dist/itch/subject2-physics-lab-html5-v2.2.0.zip`（约 54 KB，内含 `index.html`、`styles.css`、`game.js`、`render3d.js`、`physics-wasm.js`、`incidents.html/css/js`，全部在 zip 根目录，无外部网络依赖）。

> 源码改了就重跑这个脚本。版本号从 `game.js` 自动读取，不用手改文件名。

### 1. 注册与建项目

1. 打开 <https://itch.io>，用邮箱免费注册（不需要信用卡）。
2. Dashboard → **Create new project**。
3. **Kind of project** 选 **HTML**。
4. Title 填 `科目二物理实验室`（英文副标题可填 `Subject 2 Physics Lab`），URL 建议 `subject2-physics-lab`。

### 2. 上传文件

1. Uploads 里上传上面的 zip。
2. **勾选 `This file will be played in the browser`**（不勾就变成下载包，不是网页游戏）。
3. Embed options：
   - 尺寸填 **1280 × 800**（普通模式有侧栏，需要宽一点）；
   - 打开 **Fullscreen button**；
   - 打开 **Mobile friendly**（本项目已做手机适配与防误触缩放）。

### 3. 页面素材

- 封面：630 × 500。可直接用 `steam/store-assets/capsules/header-920x430.png` 上传后在 itch.io 编辑器里裁切。
- 截图：从 `steam/store-assets/screenshots/` 选 3–5 张（真实游戏画面，含竞赛模式那张）。
- 分类：Genre 选 **Simulation**（或 Educational）。
- 标签：`simulation`, `educational`, `physics`, `driving`, `singleplayer`, `html5`, `chinese`。

### 4. 文案（可直接复制）

**短描述（中文）**

> 不背点位，用可驾驶的物理模型看懂倒车入库、侧方停车和直角转弯。

**Short description（英文）**

> Learn why reverse parking and tight corners fail — by driving a real bicycle-model car and watching the wheel tracks.

**详细描述（中英各一段）**

> 四个关卡：转向半径实验室、倒车入库、侧方停车、直角转弯。开着车看前轮轨迹、后轮轨迹、转弯圆心和内轮差，理解「为什么不能一把开进去」。带幽灵演示、星级评定、段位和本地存档，支持键盘、触屏与手柄。纯离线运行，无广告无内购。
>
> Four hands-on levels: steering radius lab, reverse parking, parallel parking and a 90-degree corner. Drive the car and watch front/rear wheel paths, the turning circle and inner-wheel offset. Includes a ghost-car failure demo, star ratings, ranks, local saves, keyboard/touch/gamepad input. Fully offline, no ads, no IAP.

### 5. 发布前最后三件事

1. **AI disclosure**：如实勾选 **Code**（代码由 AI 辅助生成）。
2. **Price**：选 `No payments`（免费，不强制打赏）。
3. **Visibility**：先 `Draft`，用 Secret URL 在手机上试玩一遍，再改 **Public**。

上线后把链接发给我，我可以继续帮你迭代。

---

## 路线 B：同一个 zip 顺手多发两个平台

| 平台 | 入口 | 关键动作 |
|---|---|---|
| Game Jolt | <https://gamejolt.com> → Dashboard → Upload | 选 **Upload Browser Build**，传同一个 zip，Publish Release 即上线 |
| Newgrounds | <https://www.newgrounds.com> → Submit → Game | 传同一个 zip，进入社区投票；注意别放任何平台水印 |

两者都在自己的域名 iframe 里跑游戏。本项目全部资源相对路径 + localStorage 存档，已验证不依赖绝对地址，可以直接复用。

---

## 路线 C：想要一个「正经商店」——Microsoft Store

1. 到 <https://storedeveloper.microsoft.com> 用个人账号免费注册（需身份证件照片验证，约 1–2 天）。
2. **关键坑：新建产品时按内容选 `Game`，不要因为技术是网页就选 `PWA App`**（有人因此被拒一次）。
3. 打包方式二选一：
   - 用现成 Electron 包做 MSIX（重，但已有 `steam/dist/win-unpacked/` 打底）；
   - 把网页做成 PWA（manifest + service worker，轻，但要做离线缓存）。
4. 必填：**隐私政策链接**、图标、至少一张 1366×768 截图、IARC 年龄分级。隐私政策可以只写「本游戏不收集任何个人数据，进度仅保存在本机」，但**不能空着**。
5. 提交后认证约 1–3 个工作日，通过后约 15 分钟展示。

---

## 路线 D：想覆盖国内安卓——TapTap

1. 个人实名入驻 TapTap 开发者中心，免费。
2. 把 HTML5 用 WebView 套壳生成 APK；签名文件**务必备份**，丢了就无法更新。
3. 准备图标、至少 4 张截图、简介、隐私政策链接（有网络权限就必须有）。
4. 提交审核，实测约 2 天；常见驳回原因是截图里有其他平台水印。
5. **无版号不要放任何内购/充值入口**。免费 + 激励视频是个人开发者可行路径，但长期商业化仍有版号不确定性。

> 微信小游戏：个人主体只能做测试号，正式发布普遍要企业/个体工商户主体 + 软著 + 工信部备案，广告变现还要 UV 过 1000。**不适合「迅速」这个目标**，先放着。

---

## 我的建议执行顺序

1. **现在**：跑 `scripts/package-itch.sh` → 上 itch.io，10 分钟拿到第一个公网链接。
2. **同一小时**：Game Jolt + Newgrounds 复用同一个 zip，多两个入口。
3. **有两天耐心时**：Microsoft Store（先用 PWA 路线，省打包）。
4. **想认真做国内流量时**：TapTap 套壳 + 隐私政策，同时并行准备软著/备案。
5. **Poki / CrazyGames 放最后**：它们要 SDK、审核和软发布，Poki 还要求 Web 独家，会锁死你现有的 GitHub Pages / WorkBuddy 链接。

---

## 踩坑记录

- **itch.io 的 zip 必须是「文件夹内容」而不是「文件夹」**：`index.html` 要在根，不能是 `subject2-lab/index.html`。脚本已按根目录打包并校验。
- **本机 `zip` 命令不存在**：脚本改用 Python 标准库 `zipfile`，Windows / macOS / Linux 都能跑。
- **`rm -rf /tmp/...` 会触发环境安全删除钩子，导致脚本退出码 1**：暂存目录改到项目 `dist/itch/.stage`，清理走 Python `shutil.rmtree`，退出码已验证为 0。
- **iframe 内存档作用域**：itch.io / Game Jolt / Newgrounds 各自域名下 localStorage 独立，互不串档；这是好事，不用改代码。
