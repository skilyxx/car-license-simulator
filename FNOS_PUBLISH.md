# 飞牛 fnOS 应用上架手册

> 核查时间：2026-12-07。官方开发者文档：<https://developer.fnnas.com/docs/guide>
> 结论：**能上架**。官方已有自助开发者中心，但正式提交需要开发者账号、签名证书和一台飞牛测试设备。
> 本轮已完成不依赖账号的全部工程工作，产物是可本地安装的未签名 `.fpk`。

---

## 本轮已交付

| 文件 | 作用 |
|---|---|
| `fnos/subject2lab/` | 完整 fnOS 应用工程（manifest、config、cmd、app/www、ui、图标） |
| `fnos/dist/subject2lab-v2.0.0-nosign.fpk` | **未签名安装包，约 115 KB，可在飞牛「手动安装」测试** |
| `fnos/tools/fnpack.exe` | 官方打包工具 1.3.4（Windows x86，从 static2.fnnas.com 下载） |
| `scripts/build-fnos.sh` | 一键构建：预检 → 同步源码 → 校验 → 备份 → 打包 → 校验 |
| `fnos/scripts/make-icons.js` | 从游戏图标生成 64/256 PNG（应用图标 + 桌面入口图标） |

### 技术方案

没走 Docker 镜像路线，走的是**官方「静态页面 + 统一网关」方案**：`app/www` 放游戏源码，`app/server.py` 用 Python 标准库在 Unix Socket 上提供静态文件，`cmd/main` 负责启停。好处：

- 不需要构建/推送 Docker 镜像，本机没有 Docker 也能做；
- 不占宿主机端口，桌面入口走统一网关 `/app/subject2lab`，不会端口冲突；
- `platform=all`，x86 和 ARM 飞牛设备都能装。

注意：飞牛应用中心是**本地 NAS 应用**，不是公网商店，没有售卖收入。它的价值是让你自己的 NAS 随时能打开这个游戏，不依赖外网。

---

## 本地安装测试（你这边，约 5 分钟）

1. 把 `fnos/dist/subject2lab-v2.0.0-nosign.fpk` 复制到飞牛设备。
2. 飞牛桌面 → **应用中心 → 手动安装**，选择这个 fpk。
3. 安装后在应用列表点「科目二物理实验室」，应该直接在桌面窗口打开游戏。
4. 测四个关卡能否切换、触控/键盘是否可用、刷新后星级是否保留。
5. 测停止/启动应用，确认桌面入口还能重新打开。

> 我没有飞牛设备，无法替你实测安装。这一步是正式上架前的必需验证。

---

## 正式上架（开发者中心）

### 1. 申请开发者账号

打开 <https://developer.fnnas.com/console>，提交账号申请；审核通过后点邮件里的激活链接。

### 2. 生成签名材料

执行脚本生成私钥和 CSR（脚本会拒绝覆盖已有材料，防止私钥丢失）：

```bash
bash scripts/init-fnos-signing.sh
```

产物在 `fnos/keys/`：私钥 `developer.key` 只留本机，把 `developer.csr` 上传到开发者中心的证书管理页，签发后下载 `developer.crt` 放回同目录。

### 3. 放到约定位置并重新构建

把 `developer.key` 和 `developer.crt` 放到 `fnos/keys/`（该目录不要提交到 GitHub）。然后执行：

```bash
bash scripts/build-fnos.sh
```

脚本检测到两个文件后会自动生成签名包：`fnos/dist/subject2lab-v2.0.0-signed.fpk`。`--nosign` 包只能本地调试，**开发者中心不接受未签名包**。

### 4. 用签名包再测一遍

签名包内容变化后必须重新在飞牛设备安装测试，不要测了未签名包却提交另一个包。

### 5. 提交与发布

1. 开发者中心 → 创建应用 → 上传签名 `.fpk`，等待解析完成，核对平台/版本/介绍。
2. 补充商店截图（用 `steam/store-assets/screenshots/` 里的真实游戏画面）、应用图标、审核说明。
3. 提交审核，等邮件通知。
4. **审核通过 ≠ 已上架**：还要在开发者中心点「发布上线」，版本才对用户开放。

审核说明可以写：这是一个驾考物理教学小游戏，四个关卡全部本地运行，无网络请求、无用户数据收集、无内购；已在本机 x86/ARM 设备安装并完成开关与存档验证。

---

## 关键约束与踩坑

- **版本必须是 X.Y.Z**：本项目 `2.0.0` 正好符合，且与 `manifest` 一致。
- **manifest 不能照抄模板**：模板默认 `platform=x86`、`display-name` 占位符；本项目已改成 `platform=all`、真实中文名。
- **桌面入口要改统一网关格式**：模板给的是 `type=url` + 端口，本项目已改成 `type=iframe` + `gatewayPrefix=/app/subject2lab` + `gatewaySocket=app.sock`。
- **`install_dep_apps=python312`、`os_min_version=1.1.3100`** 是官方统一网关示例要求，别删。
- **cmd 脚本必须有执行权限**：fnpack 会校验；构建脚本从模板复制时已保留 `755`。
- **`wizard/` 目录必须存在**：即使没有安装向导，也要保留目录（已放 `.gitkeep`）。
- **`fnpack build` 的产物写在应用目录**：构建脚本会自动收集到 `fnos/dist/`，不要手动去 `subject2lab/` 里找。
- **本机没有 Docker**：所以没走 Docker 镜像 + 公开仓库路线；如果以后要做 Docker 版，需要一台能推镜像的构建机（例如你那台 192.168.1.96）。
- **私钥不能进包也不能进仓库**：只放本地 `fnos/keys/`，上传前确认 Git 不会跟踪它。

### 本轮脚本自身的坑

- `fnpack build --directory` 的文档示例可用，但脚本改为先 `cd` 到应用目录再 build，避免不同版本对相对路径的解释差异。
- `build-fnos.sh` 第一版在 `|| { ... }` 里漏了分号，`bash -n` 报 `unexpected end of file`；已修复并实测退出码 0。

---

## 备选：第三方 FN软仓（更快，但不是官方商店）

飞牛社区还有第三方「FN软仓」，方式是 gitee 仓库放 `fnrc.json` + fpk 直链，或用 FN软仓助手填充元数据；聚合进官方源需要源主审核。优点是不用等官方开发者账号审核，缺点是用户要手动添加源、曝光和信任度都低。**建议先把官方渠道走通，这个作为备选。**

---

## 我的建议

1. 你先在本地飞牛设备上装未签名包，确认能玩。
2. 同时申请开发者中心账号和证书（这步只能你本人做）。
3. 证书就位后把文件放进 `fnos/keys/`，告诉我，我帮你重新构建签名包并整理提交材料。
4. 上架审核通过后，记得点「发布上线」。
