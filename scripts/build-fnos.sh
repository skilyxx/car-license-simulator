#!/usr/bin/env bash
# 科目二物理实验室 —— 飞牛 fnOS 应用（.fpk）构建脚本
# 用法：bash scripts/build-fnos.sh
# 默认生成 --nosign 本地调试包；若 fnos/keys/ 下同时存在 developer.key 与 developer.crt，则生成正式签名包。
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
FNOS="$ROOT/fnos"
APP="$FNOS/subject2lab"
DIST="$FNOS/dist"
FNPACK="$FNOS/tools/fnpack.exe"
KEYS="$FNOS/keys"
PY="$(command -v python || command -v python3 || true)"

fail() { echo "构建失败：$1" >&2; exit 1; }

echo "[1/7] 预检"
[[ -n "$PY" ]] || fail "未找到 Python"
for f in index.html styles.css game.js render3d.js physics-wasm.js incidents.html incidents.css incidents.js assets/NotoSansSC-subset.woff2 assets/OFL.txt; do
  [[ -f "$ROOT/$f" ]] || fail "网页源文件缺失：$ROOT/$f"
done
VERSION="$(grep -oE "const VERSION = '[0-9]+(\.[0-9]+)+'" "$ROOT/game.js" | head -1 | grep -oE '[0-9]+(\.[0-9]+)+' || true)"
[[ -n "$VERSION" ]] || fail "无法读取版本号"
echo "  版本：$VERSION"

if [[ ! -f "$FNPACK" ]]; then
  echo "[2/7] 下载 fnpack 1.3.4"
  mkdir -p "$(dirname "$FNPACK")"
  curl -fL --retry 2 --connect-timeout 15 -o "$FNPACK" \
    "https://static2.fnnas.com/fnpack/fnpack-1.3.4-windows-amd64" || fail "fnpack 下载失败"
fi
[[ $(stat -c%s "$FNPACK" 2>/dev/null || echo 0) -gt 1000000 ]] || fail "fnpack 文件异常（过小）"

echo "[3/7] 同步网页源码并更新 manifest"
mkdir -p "$APP/app/www" "$DIST"
cp "$ROOT/index.html" "$ROOT/styles.css" "$ROOT/game.js" "$ROOT/render3d.js" "$ROOT/physics-wasm.js" "$ROOT/incidents.html" "$ROOT/incidents.css" "$ROOT/incidents.js" "$APP/app/www/"
mkdir -p "$APP/app/www/assets"
cp "$ROOT/assets/NotoSansSC-subset.woff2" "$ROOT/assets/OFL.txt" "$APP/app/www/assets/"
"$PY" - "$APP/manifest" "$VERSION" <<'PY'
import re, sys
path, version = sys.argv[1], sys.argv[2]
s = open(path, encoding='utf-8').read()
s = re.sub(r'^(version\s*=\s*).*$', lambda m: m.group(1) + version, s, flags=re.M)
open(path, 'w', encoding='utf-8', newline='\n').write(s)
print('  manifest 版本已设为', version)
PY

echo "[4/7] 校验配置与图标"
for f in config/privilege config/resource app/ui/config; do
  "$PY" -c 'import json,sys; json.load(open(sys.argv[1],encoding="utf-8"))' "$APP/$f" \
    || fail "JSON 配置不合法：$f"
done
for f in ICON.PNG ICON_256.PNG app/ui/images/icon_64.png app/ui/images/icon_256.png; do
  if [[ ! -s "$APP/$f" ]]; then
    echo "  缺少图标：$f，正在生成"
    (cd "$ROOT/steam" && env -u ELECTRON_RUN_AS_NODE npx electron "$FNOS/scripts/make-icons.js") \
      || fail "图标生成失败"
    break
  fi
done
for f in ICON.PNG ICON_256.PNG app/ui/images/icon_64.png app/ui/images/icon_256.png manifest cmd/main; do
  [[ -s "$APP/$f" ]] || fail "缺少必要文件：$f"
done

SIGNED=0
if [[ -f "$KEYS/developer.key" && -f "$KEYS/developer.crt" ]]; then
  SIGNED=1
  OUT="$DIST/subject2lab-v${VERSION}-signed.fpk"
else
  OUT="$DIST/subject2lab-v${VERSION}-nosign.fpk"
fi

BACKUP="$DIST/.backup.fpk"
if [[ -f "$OUT" ]]; then
  cp "$OUT" "$BACKUP"
  echo "  已备份旧包：$BACKUP"
fi
rollback() {
  if [[ -f "$BACKUP" ]]; then cp "$BACKUP" "$OUT"; else "$PY" -c 'import os,sys
if os.path.exists(sys.argv[1]): os.remove(sys.argv[1])' "$OUT" 2>/dev/null || true; fi
}

echo "[5/7] fnpack 打包"
if [[ "$SIGNED" -eq 1 ]]; then
  (cd "$APP" && "$FNPACK" build --key "$KEYS/developer.key" --cert "$KEYS/developer.crt") \
    || { rollback; fail "签名打包失败"; }
else
  (cd "$APP" && "$FNPACK" build --nosign) || { rollback; fail "未签名打包失败"; }
fi

echo "[6/7] 收集与校验产物"
FPK="$(find "$APP" -maxdepth 1 -iname '*.fpk' -print -quit 2>/dev/null || true)"
[[ -n "$FPK" && -s "$FPK" ]] || { rollback; fail "未找到生成的 .fpk"; }
[[ $(stat -c%s "$FPK") -gt 10000 ]] || { rollback; fail ".fpk 文件过小，可能打包不完整"; }
mv -f "$FPK" "$OUT"

echo "[7/7] 完成"
echo "  产物：$OUT"
echo "  大小：$(du -h "$OUT" | cut -f1)"
if [[ "$SIGNED" -eq 1 ]]; then
  echo "  签名：已使用 fnos/keys/ 下的开发者证书（可提交审核）"
else
  echo "  签名：未签名（仅本地调试安装，不能提交上架）"
fi
echo "  下一步：把 .fpk 放到飞牛设备的 应用中心 → 手动安装 测试。"
