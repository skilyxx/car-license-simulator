# GitHub Actions 自动发版说明

从 v2.2.0 起，发版不再依赖本机跳板机上传或 PAT。源码推送到 `main` 更新 GitHub Pages；推送 `v*` 标签触发云端构建四个产物并自动创建 Release。

## 发版步骤（两条命令）

先按顺序确认三处版本一致：`game.js` 的 `const VERSION`、`steam/package.json` 的 `version`、`fnos/subject2lab/manifest` 的 `version`。然后：

```bash
python scripts/publish-github.py "Release vX.Y.Z: 简短说明"
python scripts/tag-release.py
```

第二条脚本会先做 dry-run 式预检（远端源码版本、工作流存在、标签未冲突），确认后推送标签。`--dry-run` 可只预检不推送。

推送标签后到 Actions 页面查看进度：<https://github.com/skilyxx/car-license-simulator/actions>。正常约几分钟内完成，Release 下会有四个资产。

## 工作流做什么

`.github/workflows/release.yml` 在 tag push 时：

1. **版本一致性校验**：tag（去掉 `v`）必须等于 game.js / package.json / manifest 三处版本号，否则拒绝发版。
2. **四个并行构建 job**：
   - HTML5 zip：`scripts/package-itch.sh`（含字体与 OFL 许可证）
   - 飞牛 fpk：`scripts/build-fnos.py`（纯 Python，复现 fnpack 的 gzip+tar 容器与 app.tgz MD5 checksum，不再依赖 Windows `fnpack.exe`）
   - Windows x64 zip：`npm install` + `electron-builder --win --x64`
   - Linux deb：electron-builder `--dir` 产出 linux-unpacked，再由 `scripts/build-deb-local.py` 纯 Python 组装 `ar` + `control.tar.gz` + `data.tar.gz`（不依赖 `dpkg-deb` 或跳板机）
3. **Release job**：汇总四个产物（Windows zip 上传时改名为 `Subject2Lab-X.Y.Z-win-x64.zip`），从 CHANGELOG 对应版本段落生成说明，用内置 `GITHUB_TOKEN` 创建 Release 并上传，最后复核公网资产数必须为 4。

权限只需仓库 `contents: write`（工作流内已声明），不再需要 Personal Access Token。凭据文件 `.workbuddy/credentials.md` 只在本地脚本读取推送源码/标签时使用，永不入库。

## 常见问题

- **标签推错了**：远端标签不会被覆盖。确认新版本号后重新走发版步骤（不要复用已存在的 tag）。
- **某个构建 job 失败**：修复后推一个新标签版本；不建议在失败标签上反复重推，避免 Release 资产状态不一致。
- **想应急手工补传**：旧脚本 `scripts/publish-release.py` 保留，需要 PAT 与跳板机，正常流程用不到。

## 产物清单（以 v2.2.0 为例）

| 资产 | 说明 |
|---|---|
| `subject2-physics-lab-html5-v2.2.0.zip` | itch.io / 通用 HTML5 网页包 |
| `subject2lab-v2.2.0-nosign.fpk` | 飞牛 fnOS 未签名应用 |
| `Subject2Lab-2.2.0-win-x64.zip` | Windows x64 便携版 |
| `Subject2Lab-2.2.0-linux-amd64.deb` | Linux x64 Debian/Ubuntu 包 |
