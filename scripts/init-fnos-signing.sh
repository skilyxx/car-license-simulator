#!/usr/bin/env bash
# 生成飞牛应用签名材料：fnos/keys/developer.key 与 developer.csr
# 用法：bash scripts/init-fnos-signing.sh
# 安全约定：私钥只留本机，绝不上传开发者中心、不进 Git、不进 fpk。
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
KEYS="$ROOT/fnos/keys"

fail() { echo "生成失败：$1" >&2; exit 1; }

command -v openssl >/dev/null 2>&1 || fail "未找到 openssl"
mkdir -p "$KEYS"

if [[ -e "$KEYS/developer.key" || -e "$KEYS/developer.csr" ]]; then
  fail "签名材料已存在，拒绝覆盖（防止私钥丢失）；如需重签请先手动备份并移走旧文件"
fi

openssl req -new -newkey rsa:2048 -nodes \
  -keyout "$KEYS/developer.key" -out "$KEYS/developer.csr" \
  -subj "/CN=fnOS Development/O=fnOS/OU=P1" || fail "openssl 生成失败"

chmod 600 "$KEYS/developer.key"
echo "已生成："
echo "  私钥（只留本机）：$KEYS/developer.key"
echo "  证书请求（需上传）：$KEYS/developer.csr"
echo "下一步：把 developer.csr 上传到开发者中心的证书管理页，下载的 developer.crt 放回同目录。"
