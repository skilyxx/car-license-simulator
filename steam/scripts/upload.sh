#!/usr/bin/env bash
# 上传 Steam 构建（Git Bash / macOS / Linux）
# 必需环境变量：
#   STEAM_APPID      你的真实 AppID
#   STEAM_DEPOT_ID   Steamworks 中配置的 Depot ID
#   STEAM_USER       Steamworks 账号（密码由 steamcmd 交互输入）
#   STEAMCMD         steamcmd.exe 路径（可选，默认 steamcmd）
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STEAM_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
APPID="${STEAM_APPID:-}"
DEPOT="${STEAM_DEPOT_ID:-}"
USERNAME="${STEAM_USER:-}"
STEAMCMD="${STEAMCMD:-steamcmd}"

fail() { echo "上传失败：$1" >&2; exit 1; }

echo "[1/5] 预检参数"
[[ "$APPID" =~ ^[0-9]+$ ]] || fail "请设置 STEAM_APPID"
[[ "$DEPOT" =~ ^[0-9]+$ ]] || fail "请设置 STEAM_DEPOT_ID"
[[ -n "$USERNAME" ]] || fail "请设置 STEAM_USER"
command -v "$STEAMCMD" >/dev/null 2>&1 || [[ -x "$STEAMCMD" ]] || fail "未找到 steamcmd：$STEAMCMD"

echo "[2/5] 检查构建产物"
UNPACKED="$STEAM_ROOT/dist/win-unpacked"
[[ -d "$UNPACKED" ]] || fail "找不到 dist/win-unpacked，请先执行 build.sh"
EXE="$(find "$UNPACKED" -maxdepth 1 -iname '*.exe' -print -quit || true)"
[[ -n "$EXE" ]] || fail "win-unpacked 中没有 exe"
APPFILE="$UNPACKED/steam_appid.txt"
[[ -f "$APPFILE" ]] || fail "exe 旁缺少 steam_appid.txt"
[[ "$(tr -d '[:space:]' < "$APPFILE")" == "$APPID" ]] || fail "exe 旁 AppID 与 STEAM_APPID 不一致，请重新构建"

echo "[3/5] 生成上传暂存目录（移除开发用 steam_appid.txt）"
STAGING="$STEAM_ROOT/dist/upload-staging"
rm -rf "$STAGING"
mkdir -p "$STAGING"
cp -R "$UNPACKED/." "$STAGING/"
rm -f "$STAGING/steam_appid.txt"

if command -v pwd >/dev/null 2>&1 && pwd -W >/dev/null 2>&1; then
  WIN_ROOT="$(cd "$STEAM_ROOT" && pwd -W)"
else
  WIN_ROOT="$STEAM_ROOT"
fi
WIN_ROOT="${WIN_ROOT//\\//}"
CONTENTROOT="$WIN_ROOT/dist/upload-staging"
OUTPUT="$WIN_ROOT/dist/buildoutput"
mkdir -p "$STEAM_ROOT/dist/buildoutput"
VDF="$STEAM_ROOT/dist/app_build_${APPID}.vdf"
sed -e "s|__APPID__|$APPID|g" \
    -e "s|__DEPOTID__|$DEPOT|g" \
    -e "s|__CONTENTROOT__|$CONTENTROOT|g" \
    -e "s|__OUTPUT__|$OUTPUT|g" \
    -e "s|__DESC__|Subject2 Physics Lab v2.0.0|g" \
    "$SCRIPT_DIR/app_build.vdf.template" > "$VDF"
echo "  VDF: $VDF"

echo "[4/5] 二次确认"
echo "  将把 $CONTENTROOT 上传到 AppID $APPID / Depot $DEPOT"
read -r -p "确认无误请输入 YES： " CONFIRM
[[ "$CONFIRM" == "YES" ]] || fail "已取消"

echo "[5/5] 上传（密码 / Steam Guard 由 steamcmd 交互输入）"
"$STEAMCMD" +login "$USERNAME" +run_app_build "$VDF" +quit

echo "上传结束。请到 Steamworks > SteamPipe > 生成版本，把 default 分支设为该构建。"
