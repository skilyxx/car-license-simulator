#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""发布 subject2-lab 到 GitHub Pages。

用法：
    python scripts/publish-github.py "提交说明"

凭据来源（优先级）：环境变量 JUMP_HOST/JUMP_USER/JUMP_PASS > 工作区
.workbuddy/credentials.md。脚本自身不含任何密码或私钥，且只上传 FILES
白名单中的文件，凭据文件永远不会被提交。

流程：本地预检 -> SSH 认证预检 -> 远端 clone/reset/clean -> 上传白名单
文件 -> commit/push -> 校验 HEAD -> 通过跳板机代理校验 Pages 内容。
推送失败时回滚远端工作区到推送前的 HEAD（不强制改写远端分支）。
"""

import os
import posixpath
import re
import subprocess
import sys
import time

try:
    import paramiko
except ImportError:
    raise SystemExit("缺少 paramiko，请先执行：python -m pip install paramiko")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORKSPACE = os.path.dirname(ROOT)
CRED = os.path.join(WORKSPACE, ".workbuddy", "credentials.md")
REMOTE = "/home/yeon/subject2-lab-push"
REPO = "git@github.com:skilyxx/car-license-simulator.git"
BRANCH = "main"
PAGES = "https://skilyxx.github.io/car-license-simulator/"

# 只上传白名单，绝不整目录上传
FILES = [
    # 网页游戏本体（GitHub Pages 直接服务这些文件）
    "index.html", "styles.css", "game.js", "render3d.js", "physics-wasm.js",
    "incidents.html", "incidents.css", "incidents.js",
    "assets/NotoSansSC-subset.woff2", "assets/OFL.txt",
    ".gitignore",
    "README.md", "CHANGELOG.md", "DESIGN.md",
    "ITCH_PUBLISH.md", "FNOS_PUBLISH.md", "CI_RELEASE.md",
    # GitHub Actions 自动发版流水线
    ".github/workflows/release.yml",
    # 可重复生成发布包的脚本
    "scripts/package-itch.sh", "scripts/build-fnos.sh", "scripts/build-fnos.py",
    "scripts/init-fnos-signing.sh", "scripts/publish-github.py", "scripts/tag-release.py",
    "scripts/publish-release.py", "scripts/build-deb.py", "scripts/build-deb-local.py",
    "scripts/make-physics-wasm.py", "scripts/make-font-subset.py",
    # Steam 桌面封装（不含 node_modules / dist 大文件）
    "steam/main.js", "steam/preload.js", "steam/package.json",
    "steam/package-lock.json", "steam/steam_appid.txt",
    "steam/assets/icon.svg", "steam/assets/icon.png", "steam/assets/icon.ico",
    "steam/ACHIEVEMENTS.md", "steam/STEAM_PUBLISH.md", "steam/STORE_ASSETS.md",
    "steam/scripts/build.sh", "steam/scripts/build.ps1",
    "steam/scripts/upload.sh", "steam/scripts/upload.ps1",
    "steam/scripts/app_build.vdf.template", "steam/scripts/capture-assets.js",
    "steam/scripts/capture-lobby.js", "steam/scripts/diagnose-ui.js",
    # 飞牛应用工程（正式工程目录，排除模板/工具/系统杂项）
    "fnos/scripts/make-icons.js",
    "fnos/subject2lab/manifest",
    "fnos/subject2lab/config/privilege", "fnos/subject2lab/config/resource",
    "fnos/subject2lab/app/server.py", "fnos/subject2lab/app/ui/config",
    "fnos/subject2lab/ICON.PNG", "fnos/subject2lab/ICON_256.PNG",
    "fnos/subject2lab/app/www/index.html", "fnos/subject2lab/app/www/styles.css",
    "fnos/subject2lab/app/www/assets/NotoSansSC-subset.woff2", "fnos/subject2lab/app/www/assets/OFL.txt",
    "fnos/subject2lab/app/www/game.js",
    "fnos/subject2lab/app/www/render3d.js",
    "fnos/subject2lab/app/www/physics-wasm.js",
    "fnos/subject2lab/app/www/incidents.html",
    "fnos/subject2lab/app/www/incidents.css",
    "fnos/subject2lab/app/www/incidents.js",
    "fnos/subject2lab/cmd/main",
    "fnos/subject2lab/cmd/install_init", "fnos/subject2lab/cmd/install_callback",
    "fnos/subject2lab/cmd/upgrade_init", "fnos/subject2lab/cmd/upgrade_callback",
    "fnos/subject2lab/cmd/uninstall_init", "fnos/subject2lab/cmd/uninstall_callback",
    "fnos/subject2lab/cmd/config_init", "fnos/subject2lab/cmd/config_callback",
    "fnos/subject2lab/wizard/.gitkeep",
]
# 构建产物一律走 Releases，不进仓库；旧的已跟踪产物需从索引移除
DROP_FROM_INDEX = [
    "dist/itch/subject2-physics-lab-html5-v1.1.0.zip",
    "fnos/dist/subject2lab-v1.1.0-nosign.fpk",
    "dist/itch/subject2-physics-lab-html5-v2.0.0.zip",
    "fnos/dist/subject2lab-v2.0.0-nosign.fpk",
]

BINARY_EXT = (".png", ".ico", ".zip", ".fpk", ".woff2", ".woff", ".ttf")


def fail(msg):
    raise SystemExit("发布失败：" + msg)


def load_credentials():
    host = os.environ.get("JUMP_HOST")
    user = os.environ.get("JUMP_USER")
    password = os.environ.get("JUMP_PASS")
    if host and user and password:
        return host, user, password
    if not os.path.isfile(CRED):
        fail("未找到凭据文件 %s，也未设置 JUMP_HOST/JUMP_USER/JUMP_PASS" % CRED)
    text = open(CRED, encoding="utf-8").read()
    def grab(label):
        m = re.search(r"[-*]\s*%s[：`\s]*([^\s`]+)" % re.escape(label), text)
        return m.group(1) if m else None
    host = host or grab("地址") or "192.168.1.93"
    user = user or grab("用户") or "yeon"
    password = password or grab("密码")
    if not password:
        fail("凭据文件里未解析到跳板机密码")
    return host, user, password


def local_checks():
    for name in FILES:
        p = os.path.join(ROOT, *name.split("/"))
        if not os.path.isfile(p) or os.path.getsize(p) == 0:
            fail("本地文件缺失或为空：%s" % p)
        low = name.lower()
        if "credential" in low or "secret" in low or low.endswith((".key", ".csr", ".crt")):
            fail("白名单包含凭据/密钥文件，拒绝上传：%s" % name)
    for js in ("game.js", "incidents.js", "steam/main.js", "steam/preload.js"):
        r = subprocess.run(["node", "--check", os.path.join(ROOT, *js.split("/"))],
                           capture_output=True, text=True)
        if r.returncode != 0:
            fail("JS 语法检查失败 %s：%s" % (js, r.stderr.strip()[:300]))
    print("[1/6] 本地检查通过：%d 个白名单文件、JS 语法正常、无凭据文件" % len(FILES))


def main():
    msg = sys.argv[1] if len(sys.argv) > 1 else "Release v2.2.0: full-screen game lobby and mode entrance"
    local_checks()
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
        fail("GitHub SSH 认证失败：%s %s" % (out[:200], err[:200]))
    print("[2/6] GitHub SSH 认证通过（经跳板机 Clash 代理）")

    # 远端仓库基线
    if run("test -d %s/.git && echo YES" % REMOTE)[0] != "YES":
        out, err = run("git clone %s %s" % (REPO, REMOTE), 300)
        if run("test -d %s/.git && echo YES" % REMOTE)[0] != "YES":
            fail("clone 失败：%s %s" % (out[:300], err[:300]))
    before, _ = run("cd %s && git rev-parse HEAD" % REMOTE)
    if not before:
        fail("无法读取远端仓库 HEAD")
    out, err = run("cd %s && git fetch origin && git reset --hard origin/%s && git clean -fd" % (REMOTE, BRANCH), 180)
    print("[3/6] 远端基线就绪，推送前 HEAD=%s" % before[:10])

    # 上传白名单
    sftp = c.open_sftp()
    dirs = set()
    for name in FILES:
        d = posixpath.dirname(posixpath.join(REMOTE, name))
        if d and d not in dirs:
            run("mkdir -p %s" % d)
            dirs.add(d)
        local = os.path.join(ROOT, *name.split("/"))
        remote = posixpath.join(REMOTE, name)
        if name.lower().endswith(BINARY_EXT):
            with open(local, "rb") as f:
                data = f.read()
            with sftp.open(remote, "wb") as f:
                f.write(data)
        else:
            with open(local, "r", encoding="utf-8") as f:
                data = f.read()
            with sftp.open(remote, "w") as f:
                f.write(data)
    sftp.close()
    print("[4/6] 白名单文件已同步到远端工作区")

    # 提交与推送：先把历史误入库的产物从索引移除
    pushed = True
    drop = " ".join(DROP_FROM_INDEX)
    run("cd %s && git rm --cached --ignore-unmatch %s" % (REMOTE, drop))
    out, err = run("cd %s && git add -A" % REMOTE)
    out, err = run("cd %s && git diff --cached --quiet; echo RC=$?" % REMOTE)
    if "RC=0" in out:
        print("[5/6] 无内容变更，跳过 commit/push")
        pushed = False
    else:
        safe_msg = msg.replace('"', "'").replace("\n", " ")
        out, err = run('cd %s && git commit -m "%s"' % (REMOTE, safe_msg), 120)
        if "nothing to commit" in (out + err):
            print("[5/6] 无内容变更，跳过 push")
            pushed = False
        else:
            out, err = run("cd %s && git push origin %s" % (REMOTE, BRANCH), 300)
            after, _ = run("cd %s && git rev-parse HEAD" % REMOTE)
            if after == before or "rejected" in err.lower() or "failed" in err.lower():
                run("cd %s && git reset --hard %s" % (REMOTE, before))
                fail("push 失败，远端工作区已回滚到 %s；错误信息：%s" % (before[:10], (out + err)[:400]))
            print("[5/6] 推送成功：%s -> %s" % (before[:10], after[:10]))

    # Pages 校验（构建有延迟，最多等 4 分钟）
    ok = False
    last = ""
    for _ in range(16):
        out, err = run(
            'curl -x http://127.0.0.1:7897 -sS -L --max-time 30 -o /tmp/s2-pages.html '
            '-w "%%{http_code}" %s' % PAGES, 60)
        code = out.strip()
        body = ""
        if code == "200":
            body = run(r"grep -o 'incidents.html\|实战处置' /tmp/s2-pages.html | head -2")[0]
            if "incidents" in body or "实战处置" in body:
                ok = True
                break
        last = "HTTP=%s 标记=%s %s" % (code, body[:60], err[:100])
        time.sleep(15)
    if not ok:
        print("[6/6] 警告：Pages 暂未校验到新内容（%s）。可能是构建延迟，稍后刷新即可。" % last)
    else:
        print("[6/6] Pages 校验通过：新版本已上线（含实战处置入口）")

    c.close()
    print("完成。地址：%s" % PAGES)
    if not pushed:
        print("提示：本次没有新提交，线上内容与上一版一致。")


if __name__ == "__main__":
    main()
