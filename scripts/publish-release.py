#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把构建产物上传到 GitHub Releases（源码仓库不放产物）。

用法：
    GITHUB_TOKEN=<PAT> python scripts/publish-release.py

需要的 PAT 权限：Fine-grained token，仅 skilyxx/car-license-simulator，
Contents: read/write。令牌只用于本机 -> 跳板机 -> GitHub API，脚本不打印令牌，
也不把令牌写入仓库或资料库。

上传资产（v2.2.0）：
    Subject2Lab-2.2.0-win-x64.zip
    Subject2Lab-2.2.0-linux-amd64.deb
    subject2lab-v2.2.0-nosign.fpk
    subject2-physics-lab-html5-v2.2.0.zip
"""

import glob
import json
import os
import posixpath
import re
import sys
import time

try:
    import paramiko
except ImportError:
    raise SystemExit("缺少 paramiko，请先执行：python -m pip install paramiko")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORKSPACE = os.path.dirname(ROOT)
CRED = os.path.join(WORKSPACE, ".workbuddy", "credentials.md")
REMOTE_DIR = "/home/yeon/subject2-release/v2.2.0"
REPO = "skilyxx/car-license-simulator"
TAG = "v2.2.0"
RELEASE_NAME = "科目二物理实验室 v2.2.0"
PROXY = "http://127.0.0.1:7897"
API = "https://api.github.com"

RELEASE_BODY = """科目二物理实验室 v2.2.0 —— 网页版、Steam 桌面版与飞牛 NAS 版同源。

本次更新
- 键盘提示常驻：大厅与竞技场都显示按键条（W/A/S/D 驾驶、C 回正、空格刹车、R 重来、V 视角、Esc 返回），视角按钮改为中文文字标签
- 关卡卡片配图：四关各加内联 SVG 场地示意图；快速开始改为「经典初级场 / 开始训练」大卡片；底部「关卡」按钮点击有滚动与反馈
- 字号与按钮整体放大，移动端不再溢出；内嵌思源黑体 Noto Sans SC 子集（SIL OFL 1.1），完全离线、license 合规
- GitHub Actions 自动发版：推送 v* 标签后云端构建四个产物并自动创建 Release，不再依赖本机跳板机或手工上传
- 继承 v2.1.0：全屏游戏大厅；v2.0.0：WebGL2 追尾/第一人称视角、WASM 物理内核；v1.1.0：12 个实战处置场景。四关规则不变

资产说明
- Subject2Lab-2.2.0-win-x64.zip：Windows x64 便携版，解压后运行 exe
- Subject2Lab-2.2.0-linux-amd64.deb：Linux x64 Debian/Ubuntu 安装包
- subject2lab-v2.2.0-nosign.fpk：飞牛 fnOS 未签名应用，仅本地调试
- subject2-physics-lab-html5-v2.2.0.zip：itch.io / 通用 HTML5 网页包

在线试玩：https://skilyxx.github.io/car-license-simulator/
说明：教学演示用途，真实驾驶与保险请以车辆手册、当地法规和保单为准。
"""


def fail(msg):
    raise SystemExit("发布 Releases 失败：" + msg)


def load_credentials():
    text = open(CRED, encoding="utf-8").read()
    def grab(label):
        m = re.search(r"[-*]\s*%s[：`\s]*([^\s`]+)" % re.escape(label), text)
        return m.group(1) if m else None
    host = os.environ.get("JUMP_HOST") or grab("地址") or "192.168.1.93"
    user = os.environ.get("JUMP_USER") or grab("用户") or "yeon"
    password = os.environ.get("JUMP_PASS") or grab("密码")
    if not password:
        fail("未解析到跳板机密码")
    return host, user, password


def collect_assets():
    candidates = [
        ("dist/itch/subject2-physics-lab-html5-v2.2.0.zip",
         "subject2-physics-lab-html5-v2.2.0.zip"),
        ("fnos/dist/subject2lab-v2.2.0-nosign.fpk",
         "subject2lab-v2.2.0-nosign.fpk"),
        ("steam/dist/Subject2Lab-2.2.0-x64.zip",
         "Subject2Lab-2.2.0-win-x64.zip"),
    ]
    # 按 TAG 精确取本次版本产物，避免 glob 命中历史版本旧包
    expected_deb = os.path.join(ROOT, "steam", "dist", "Subject2Lab-2.2.0-linux-amd64.deb")
    if not os.path.isfile(expected_deb):
        fail("未找到本次版本的 Linux deb 产物：%s（请先运行 steam/scripts/build.sh）" % expected_deb)
    candidates.append((os.path.relpath(expected_deb, ROOT), "Subject2Lab-2.2.0-linux-amd64.deb"))

    assets = []
    for rel, name in candidates:
        p = os.path.join(ROOT, *rel.split("/"))
        if not os.path.isfile(p) or os.path.getsize(p) == 0:
            fail("产物缺失或为空：%s" % p)
        assets.append((p, name, os.path.getsize(p)))
    return assets


def main():
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if not token:
        fail("请设置 GITHUB_TOKEN（Fine-grained PAT，仓库 Contents read/write）")
    assets = collect_assets()
    host, user, password = load_credentials()

    c = paramiko.SSHClient()
    c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    c.connect(host, username=user, password=password, timeout=20,
              look_for_keys=False, allow_agent=False)

    def run(cmd, t=120):
        _, out, err = c.exec_command(cmd, timeout=t)
        return (out.read().decode(errors="replace").strip(),
                err.read().decode(errors="replace").strip())

    # 令牌通过远端文件注入，避免出现在命令行里
    sftp = c.open_sftp()
    run("mkdir -p %s" % REMOTE_DIR)
    token_path = posixpath.join(REMOTE_DIR, ".token")
    with sftp.open(token_path, "w") as f:
        f.write(token)
    sftp.chmod(token_path, 0o600)

    def api(cmd, t=120):
        return run("S2_TOKEN=$(cat %s); export S2_TOKEN; %s" % (token_path, cmd), t)

    code, _ = api('curl -x %s -sS -o /dev/null -w "%%{http_code}" --max-time 30 '
                  '-H "Authorization: Bearer $S2_TOKEN" %s/user' % (PROXY, API), 60)
    if code != "200":
        sftp.remove(token_path); sftp.close(); c.close()
        fail("GitHub API 令牌校验失败（HTTP %s）" % code)
    print("[1/5] GitHub API 令牌校验通过")

    # 查找已有 release
    code, _ = api('curl -x %s -sS -o %s/release.json -w "%%{http_code}" --max-time 60 '
                  '-H "Authorization: Bearer $S2_TOKEN" %s/repos/%s/releases/tags/%s'
                  % (PROXY, REMOTE_DIR, API, REPO, TAG), 90)
    if code not in ("200", "404"):
        sftp.remove(token_path); sftp.close(); c.close()
        fail("查询 release 失败（HTTP %s）" % code)
    if code == "404":
        body = json.dumps({
            "tag_name": TAG,
            "name": RELEASE_NAME,
            "body": RELEASE_BODY,
            "draft": False,
            "prerelease": False,
        }, ensure_ascii=False)
        body_path = posixpath.join(REMOTE_DIR, "release-body.json")
        with sftp.open(body_path, "w") as f:
            f.write(body)
        out, err = api('curl -x %s -sS -X POST -o %s/release.json -w "%%{http_code}" '
                       '--max-time 60 -H "Authorization: Bearer $S2_TOKEN" '
                       '-H "Accept: application/vnd.github+json" '
                       '-H "Content-Type: application/json" '
                       '--data-binary @%s %s/repos/%s/releases'
                       % (PROXY, REMOTE_DIR, body_path, API, REPO), 90)
        if out.strip() not in ("201", "200"):
            sftp.remove(token_path); sftp.close(); c.close()
            fail("创建 release 失败（HTTP %s）" % out.strip())
        print("[2/5] 已创建 Release " + TAG)
    else:
        print("[2/5] 复用已有 Release " + TAG)

    upload_url = run("jq -r '.upload_url' %s/release.json | sed 's/{?name,label}//'" % REMOTE_DIR)[0]
    if not upload_url.startswith("https://"):
        sftp.remove(token_path); sftp.close(); c.close()
        fail("无法读取 upload_url：%s" % upload_url[:200])

    # 已存在的资产跳过，避免重复上传同名文件
    existing = set(run("jq -r '.assets[].name' %s/release.json" % REMOTE_DIR)[0].splitlines())
    if existing:
        print("  Release 已有资产：%s" % ", ".join(sorted(existing)))

    # 上传资产：代理对大文件偶发断流，逐项自动重试
    for local, name, size in assets:
        if name in existing:
            print("  跳过已存在：%s" % name)
            continue
        remote = posixpath.join(REMOTE_DIR, name)
        sftp.put(local, remote)
        print("  上传 %s (%.1f MB) ..." % (name, size / 1048576.0), end="", flush=True)
        out, err = api(
            'for i in 1 2 3 4; do '
            'code=$(curl -x %s -sS -X POST -o %s/up.json -w "%%{http_code}" --max-time 900 '
            '-H "Authorization: Bearer $S2_TOKEN" -H "Content-Type: application/octet-stream" '
            '--data-binary @%s "%s?name=%s"); '
            'if [ "$code" = "201" ] && jq -e .id %s/up.json >/dev/null 2>&1; then echo "ok attempt=$i"; break; fi; '
            'echo "attempt=$i http=$code" >&2; sleep 5; done; echo "FINAL:$code"'
            % (PROXY, REMOTE_DIR, remote, upload_url, name, REMOTE_DIR), 1800)
        last = out.splitlines()[-1].strip() if out.splitlines() else ""
        if last != "FINAL:201":
            print(" 失败 %s" % last)
            sftp.remove(token_path); sftp.close(); c.close()
            fail("资产上传失败：%s；%s" % (name, err[-300:]))
        print(" 完成")
    print("[3/5] 资产已全部就绪")

    # 复核资产列表
    api('curl -x %s -sS -o %s/verify.json --max-time 60 '
        '-H "Authorization: Bearer $S2_TOKEN" %s/repos/%s/releases/tags/%s'
        % (PROXY, REMOTE_DIR, API, REPO, TAG), 90)
    listed = run("jq -r '.assets[].name' %s/verify.json" % REMOTE_DIR)[0].splitlines()
    for _, name, _ in assets:
        if name not in listed:
            sftp.remove(token_path); sftp.close(); c.close()
            fail("复核失败：Release 中缺少 %s" % name)
    html_url = run("jq -r '.html_url' %s/verify.json" % REMOTE_DIR)[0]
    print("[4/5] 复核通过：%d 个资产齐全" % len(assets))

    # 清理令牌，产物保留在跳板机便于重试
    sftp.remove(token_path)
    sftp.close()
    c.close()
    print("[5/5] 令牌已从跳板机删除")
    print("Release 地址：%s" % html_url)


if __name__ == "__main__":
    main()
