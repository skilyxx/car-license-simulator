#!/usr/bin/env bash
# 科目二物理实验室 Steam 版构建脚本（Git Bash / macOS / Linux）
# 用法：STEAM_APPID=480 bash scripts/build.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STEAM_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
WEB_ROOT="$(cd "$STEAM_ROOT/.." && pwd)"
APPID="${STEAM_APPID:-480}"
# 本机直连 GitHub 不通，默认走 npmmirror；如需覆盖可自行设置环境变量
# 当前环境可能把 Electron 变成纯 Node（ELECTRON_RUN_AS_NODE=1），必须清掉
unset ELECTRON_RUN_AS_NODE
export ELECTRON_MIRROR="${ELECTRON_MIRROR:-https://npmmirror.com/mirrors/electron/}"
export ELECTRON_BUILDER_BINARIES_MIRROR="${ELECTRON_BUILDER_BINARIES_MIRROR:-https://npmmirror.com/mirrors/electron-builder-binaries/}"

fail() { echo "构建失败：$1" >&2; exit 1; }

echo "[1/9] 预检工具链"
command -v node >/dev/null 2>&1 || fail "未找到 node"
command -v npm >/dev/null 2>&1 || fail "未找到 npm"
[[ "$APPID" =~ ^[0-9]+$ ]] || fail "STEAM_APPID 必须是数字，当前为：$APPID"
for f in index.html styles.css game.js render3d.js physics-wasm.js incidents.html incidents.css incidents.js assets/NotoSansSC-subset.woff2 assets/OFL.txt; do
  [[ -f "$WEB_ROOT/$f" ]] || fail "网页源文件缺失：$WEB_ROOT/$f"
done

echo "[2/9] 同步网页源码到 Steam 工程"
mkdir -p "$STEAM_ROOT/web" "$STEAM_ROOT/web/assets"
cp "$WEB_ROOT/index.html" "$WEB_ROOT/styles.css" "$WEB_ROOT/game.js" "$WEB_ROOT/render3d.js" "$WEB_ROOT/physics-wasm.js" "$WEB_ROOT/incidents.html" "$WEB_ROOT/incidents.css" "$WEB_ROOT/incidents.js" "$STEAM_ROOT/web/"
cp "$WEB_ROOT/assets/NotoSansSC-subset.woff2" "$WEB_ROOT/assets/OFL.txt" "$STEAM_ROOT/web/assets/"

echo "[3/9] 写入 AppID（测试默认 480）"
printf '%s\n' "$APPID" > "$STEAM_ROOT/steam_appid.txt"

echo "[4/9] 离线化检查：禁止外部 URL / CDN"
if grep -RInE 'https?://|cdn\.' "$STEAM_ROOT/web" --include='*.html' --include='*.js' --include='*.css'; then
  fail "发现外部依赖，Steam 要求全部资源本地且可离线运行"
fi

echo "[5/9] 安装依赖"
cd "$STEAM_ROOT"
npm install --no-audit --no-fund

echo "[6/9] 生成图标与商店素材"
npx electron scripts/capture-assets.js || fail "素材生成失败，无法继续打包"

echo "[7/9] 打包 Windows x64"
npm run build:win || fail "Windows 包构建失败"

echo "[8/9] 打包 Linux x64 解包目录并组装 deb"
npm run build:linux || fail "Linux 解包目录构建失败"
python "$WEB_ROOT/scripts/build-deb-local.py" || fail "deb 组装失败"

echo "[9/9] 校验产物"
EXE="$(find "$STEAM_ROOT/dist/win-unpacked" -maxdepth 1 -iname '*.exe' -print -quit 2>/dev/null || true)"
[[ -n "$EXE" && -f "$EXE" ]] || fail "未找到生成的可执行文件"
EXEDIR="$(dirname "$EXE")"
[[ -f "$EXEDIR/steam_appid.txt" ]] || fail "steam_appid.txt 未复制到 exe 同目录"
[[ "$(tr -d '[:space:]' < "$EXEDIR/steam_appid.txt")" == "$APPID" ]] || fail "exe 旁 AppID 与构建参数不一致"
# Git Bash 的 /c/... 路径传给 Windows Node 会导致 MODULE_NOT_FOUND，
# 先切到工程目录再用 process.cwd() 取原生路径。
VERSION="$(cd "$STEAM_ROOT" && node -p "require(process.cwd() + '/package.json').version")" || fail "无法读取 package.json 版本号"
ZIP="$STEAM_ROOT/dist/Subject2Lab-${VERSION}-x64.zip"
DEB="$STEAM_ROOT/dist/Subject2Lab-${VERSION}-linux-amd64.deb"
[[ -s "$ZIP" ]] || fail "未找到本次构建版本的 Windows zip 产物：$ZIP"
[[ -s "$DEB" ]] || fail "未找到本次构建版本的 Linux deb 产物：$DEB"

echo "完成"
echo "  EXE: $EXE"
echo "  ZIP: $ZIP"
echo "  DEB: $DEB"
echo "  AppID: $APPID"
echo "下一步：产物通过 scripts/publish-release.py 上传到 GitHub Releases，不放进仓库。"
