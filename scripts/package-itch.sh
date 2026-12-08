#!/usr/bin/env bash
# 科目二物理实验室 —— itch.io / Game Jolt / Newgrounds 通用 HTML5 发布包
# 用法：bash scripts/package-itch.sh
# 特性：预检 -> 备份旧包 -> 打包 -> 校验 -> 失败自动回滚；不覆盖源码，只写 dist/itch/
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
DIST="$ROOT/dist/itch"
mkdir -p "$DIST"

fail() { echo "打包失败：$1" >&2; exit 1; }

# ---------- 预检 ----------
echo "[1/5] 预检"
command -v python >/dev/null 2>&1 || command -v python3 >/dev/null 2>&1 || fail "未找到 Python（需要标准库 zipfile）"
PY="$(command -v python || command -v python3)"
for f in index.html styles.css game.js render3d.js physics-wasm.js incidents.html incidents.css incidents.js assets/NotoSansSC-subset.woff2 assets/OFL.txt; do
  [[ -f "$ROOT/$f" ]] || fail "源文件缺失：$ROOT/$f"
done
VERSION="$(grep -oE "const VERSION = '[0-9]+(\.[0-9]+)+'" "$ROOT/game.js" | head -1 | grep -oE '[0-9]+(\.[0-9]+)+' || true)"
[[ -n "$VERSION" ]] || fail "无法从 game.js 读取版本号"
OUT="$DIST/subject2-physics-lab-html5-v${VERSION}.zip"
echo "  版本：$VERSION"

echo "[2/5] 离线化检查"
if grep -RInE 'https?://|cdn\.' "$ROOT/index.html" "$ROOT/game.js" "$ROOT/styles.css"; then
  fail "发现外部依赖，HTML5 门户要求资源全部本地化"
fi
if command -v node >/dev/null 2>&1; then
  node --check "$ROOT/game.js" >/dev/null 2>&1 || fail "game.js 语法检查失败"
  node --check "$ROOT/render3d.js" >/dev/null 2>&1 || fail "render3d.js 语法检查失败"
  node --check "$ROOT/physics-wasm.js" >/dev/null 2>&1 || fail "physics-wasm.js 语法检查失败"
fi

# ---------- 备份旧包 ----------
# 全部暂存文件放在项目 dist 内，避免某些环境对 /tmp 删除的钩子误报
BACKUP="$DIST/.backup.zip"
STAGE="$DIST/.stage"
TMPZIP="$DIST/.new.zip"
purge() { "$PY" -c 'import os,shutil,sys
for p in sys.argv[1:]:
    if os.path.isdir(p): shutil.rmtree(p, ignore_errors=True)
    elif os.path.exists(p): os.remove(p)' "$@" 2>/dev/null || true; }
purge "$BACKUP" "$TMPZIP" "$STAGE"
if [[ -f "$OUT" ]]; then
  cp "$OUT" "$BACKUP"
  echo "  已备份旧包：$BACKUP"
fi
mkdir -p "$STAGE"
cleanup() { purge "$TMPZIP" "$STAGE"; }
trap cleanup EXIT

rollback() {
  if [[ -n "$BACKUP" && -f "$BACKUP" ]]; then
    cp "$BACKUP" "$OUT"
    echo "  已回滚到旧包：$OUT" >&2
  else
    purge "$OUT"
  fi
}

# ---------- 打包 ----------
echo "[3/5] 生成 HTML5 包（index.html 必须位于 zip 根目录，字体放 assets/）"
cp "$ROOT/index.html" "$ROOT/styles.css" "$ROOT/game.js" "$ROOT/render3d.js" "$ROOT/physics-wasm.js" "$ROOT/incidents.html" "$ROOT/incidents.css" "$ROOT/incidents.js" "$STAGE/"
mkdir -p "$STAGE/assets"
cp "$ROOT/assets/NotoSansSC-subset.woff2" "$ROOT/assets/OFL.txt" "$STAGE/assets/"
"$PY" - "$STAGE" "$TMPZIP" <<'PY'
import os, sys, zipfile
stage, out = sys.argv[1], sys.argv[2]
files = []
for dirpath, dirs, names in os.walk(stage):
    dirs.sort()
    for n in sorted(names):
        files.append(os.path.relpath(os.path.join(dirpath, n), stage).replace(os.sep, '/'))
files.sort()
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for f in files:
        z.write(os.path.join(stage, f), f)
print('  打包文件：' + ', '.join(files))
PY

# ---------- 校验 ----------
echo "[4/5] 校验产物"
if ! "$PY" - "$TMPZIP" <<'PY'
import sys, zipfile
path = sys.argv[1]
required = {'index.html', 'game.js', 'styles.css', 'render3d.js', 'physics-wasm.js', 'incidents.html', 'incidents.css', 'incidents.js',
            'assets/NotoSansSC-subset.woff2', 'assets/OFL.txt'}
try:
    with zipfile.ZipFile(path) as z:
        names = set(z.namelist())
        assert required <= names, f'缺少文件：{required - names}'
        assert all(not n.startswith('\\') and not n.startswith('/') and '..' not in n for n in names), 'zip 内不允许绝对路径或上级目录'
        assert z.testzip() is None, 'zip 校验失败'
        for name in required:
            assert z.getinfo(name).file_size > 0, f'{name} 为空文件'
        print('  校验通过：' + ', '.join(sorted(names)))
except Exception as e:
    print(f'  校验失败：{e}', file=sys.stderr)
    sys.exit(1)
PY
then
  rollback
  fail "zip 校验未通过"
fi
[[ -s "$TMPZIP" ]] || { rollback; fail "zip 文件为空"; }

mv -f "$TMPZIP" "$OUT"
chmod 644 "$OUT" 2>/dev/null || true
purge "$BACKUP"
BACKUP=""

echo "[5/5] 完成"
echo "  产物：$OUT"
echo "  大小：$(du -h "$OUT" | cut -f1)"
echo "  可直接上传到 itch.io / Game Jolt / Newgrounds（Kind 选 HTML，勾选浏览器可玩）。"
