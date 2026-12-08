#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从跳板机推送 v* 标签，触发 GitHub Actions 云端构建并发 Release。

用法：
    python scripts/tag-release.py            # 读取 game.js 版本，推送 v{VERSION}
    python scripts/tag-release.py --dry-run  # 只预检，不推送

前提：源码已通过 scripts/publish-github.py 推送到 main，且 tag 版本与源码一致。
脚本自身不含任何密码或令牌；凭据从工作区 .workbuddy/credentials.md 读取。
推送失败会删除刚创建的本地标签，不改写远端分支。
"""

import argparse
import os
import re
import sys

try:
    import paramiko
except ImportError:
    raise SystemExit("缺少 paramiko，请先执行：python -m pip install paramiko")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORKSPACE = os.path.dirname(ROOT)
CRED = os.path.join(WORKSPACE, ".workbuddy", "credentials.md")
REMOTE = "/home/yeon/subject2-lab-push"
REPO = "git@github.com:skilyxx/car-license-simulator.git"


def fail(msg):
    raise SystemExit("推送标签失败：" + msg)


def read_version():
    text = open(os.path.join(ROOT, "game.js"), encoding="utf-8").read()
    m = re.search(r"const VERSION = '([\d.]+)'", text)
    if not m:
        fail("无法从 game.js 读取版本号")
    return m.group(1)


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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="只预检不推送")
    args = ap.parse_args()
    version = read_version()
    tag = "v" + version
    print("目标标签：%s" % tag)

    # 本地预检：版本号分布一致
    pkg = os.path.join(ROOT, "steam", "package.json")
    pver = re.search(r'"version"\s*:\s*"([\d.]+)"', open(pkg, encoding="utf-8").read())
    mf = os.path.join(ROOT, "fnos", "subject2lab", "manifest")
    mver = re.search(r"^version\s*=\s*([\d.]+)", open(mf, encoding="utf-8").read(), re.M)
    if not pver or not mver or pver.group(1) != version or mver.group(1) != version:
        fail("版本不一致：game.js=%s package.json=%s manifest=%s" %
             (version, pver.group(1) if pver else "?", mver.group(1) if mver else "?"))
    wf = os.path.join(ROOT, ".github", "workflows", "release.yml")
    if not os.path.isfile(wf) or os.path.getsize(wf) == 0:
        fail("缺少 .github/workflows/release.yml，推送标签不会触发发版")
    print("[1/4] 本地预检通过：三处版本均为 %s，工作流存在" % version)

    host, user, password = load_credentials()
    c = paramiko.SSHClient()
    c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    c.connect(host, username=user, password=password, timeout=20,
              look_for_keys=False, allow_agent=False)

    def run(cmd, t=180):
        _, out, err = c.exec_command(cmd, timeout=t)
        return (out.read().decode(errors="replace").strip(),
                err.read().decode(errors="replace").strip())

    # SSH 认证预检
    out, err = run("ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new -T git@github.com 2>&1 | head -2", 90)
    if "authenticated" not in (out + err):
        c.close()
        fail("GitHub SSH 认证失败：%s %s" % (out[:200], err[:200]))
    print("[2/4] GitHub SSH 认证通过")

    if run("test -d %s/.git && echo YES" % REMOTE)[0] != "YES":
        c.close()
        fail("跳板机仓库不存在，请先运行 publish-github.py")
    # 同步远端与最新 main，并确认远端源码版本一致
    out, err = run("cd %s && git fetch origin && git reset --hard origin/main && git clean -fd" % REMOTE, 180)
    head, _ = run("cd %s && git rev-parse HEAD" % REMOTE)
    remote_game = run("cd %s && grep -oE \"const VERSION = '[0-9.]+'\" game.js | head -1" % REMOTE)[0]
    if version not in remote_game:
        c.close()
        fail("远端 main 的 game.js 版本不是 %s（%s），请先推送源码" % (version, remote_game))
    remote_wf = run("cd %s && test -s .github/workflows/release.yml && echo YES" % REMOTE)[0]
    if remote_wf != "YES":
        c.close()
        fail("远端 main 缺少发版工作流，请先推送源码")
    print("[3/4] 远端 main 就绪：HEAD=%s，版本一致，工作流存在" % head[:10])

    exists = run("cd %s && git ls-remote --tags origin refs/tags/%s" % (REMOTE, tag))[0]
    if exists:
        c.close()
        fail("标签 %s 已存在，请确认是否需要新版本号；不会覆盖远端标签" % tag)

    if args.dry_run:
        c.close()
        print("[4/4] dry-run：预检全部通过，未推送标签")
        return

    out, err = run("cd %s && git tag -a %s -m 'Release %s' && git push origin %s" %
                   (REMOTE, tag, tag, tag), 300)
    pushed = run("cd %s && git ls-remote --tags origin refs/tags/%s" % (REMOTE, tag))[0]
    if not pushed:
        # 失败时删除本地刚建的标签，保持远端工作区干净
        run("cd %s && git tag -d %s" % (REMOTE, tag))
        c.close()
        fail("标签推送失败：%s %s" % (out[:200], err[:300]))
    print("[4/4] 标签 %s 已推送，GitHub Actions 将自动构建并发版" % tag)
    c.close()
    print("发版进度：https://github.com/skilyxx/car-license-simulator/actions")
    print("Release 地址：https://github.com/skilyxx/car-license-simulator/releases/tag/%s" % tag)


if __name__ == "__main__":
    main()
