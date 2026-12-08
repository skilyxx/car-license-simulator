#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""用 electron-builder 产出的 linux-unpacked 组装 Debian x64 包。

Windows 上没有 fpm，改在跳板机（Ubuntu）用 dpkg-deb 完成：
本地打包解包目录 -> SFTP 上传 -> 跳板机生成 control/desktop/icon ->
dpkg-deb --build -> 下载回 steam/dist/Subject2Lab-1.1.0-linux-amd64.deb。

前置：先运行 `npm run build:linux`（electron-builder --linux --x64 --dir），
生成 steam/dist/linux-unpacked。凭据读取规则同 publish-github.py。
"""

import os
import posixpath
import re
import tarfile

try:
    import paramiko
except ImportError:
    raise SystemExit("缺少 paramiko，请先执行：python -m pip install paramiko")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORKSPACE = os.path.dirname(ROOT)
CRED = os.path.join(WORKSPACE, ".workbuddy", "credentials.md")
SRC = os.path.join(ROOT, "steam", "dist", "linux-unpacked")
ICON = os.path.join(ROOT, "steam", "assets", "icon.png")
OUT = os.path.join(ROOT, "steam", "dist", "Subject2Lab-1.1.0-linux-amd64.deb")
REMOTE = "/home/yeon/subject2-deb-build/v1.1.0"

CONTROL = """Package: subject2-lab-steam
Version: 1.1.0
Section: games
Priority: optional
Architecture: amd64
Depends: libgtk-3-0, libnotify4, libnss3, libxss1, libxtst6, xdg-utils, libatspi2.0-0, libuuid1, libsecret-1-0
Recommends: libappindicator3-1
Maintainer: skilyxx <skilyxx@users.noreply.github.com>
Homepage: https://skilyxx.github.io/car-license-simulator/
Description: Subject 2 Physics Lab
 Driving test physics simulator with real-road incident training.
"""

DESKTOP = """[Desktop Entry]
Name=Subject2 Physics Lab
Exec=/opt/subject2-lab/subject2-lab-steam
Icon=subject2-lab
Type=Application
Categories=Game;Education;
Terminal=false
"""


def fail(msg):
    raise SystemExit("deb 构建失败：" + msg)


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
    exe = os.path.join(SRC, "subject2-lab-steam")
    if not os.path.isfile(exe) or os.path.getsize(exe) == 0:
        fail("未找到 linux-unpacked，请先运行 npm run build:linux")
    if not os.path.isfile(ICON):
        fail("缺少应用图标：" + ICON)
    host, user, password = load_credentials()

    tar_path = os.path.join(ROOT, "steam", "dist", "_linux-unpacked.tar.gz")
    with tarfile.open(tar_path, "w:gz") as tar:
        tar.add(SRC, arcname=".")

    c = paramiko.SSHClient()
    c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    c.connect(host, username=user, password=password, timeout=20,
              look_for_keys=False, allow_agent=False)

    def run(cmd, t=240):
        _, out, err = c.exec_command(cmd, timeout=t)
        return (out.read().decode(errors="replace").strip(),
                err.read().decode(errors="replace").strip())

    run("rm -rf %s && mkdir -p %s/pkg/DEBIAN %s/pkg/opt/subject2-lab "
        "%s/pkg/usr/share/applications %s/pkg/usr/share/icons/hicolor/256x256/apps"
        % (REMOTE, REMOTE, REMOTE, REMOTE, REMOTE))

    sftp = c.open_sftp()
    remote_tar = posixpath.join(REMOTE, "unpacked.tar.gz")
    with open(tar_path, "rb") as f:
        with sftp.open(remote_tar, "wb") as g:
            while True:
                chunk = f.read(1024 * 1024)
                if not chunk:
                    break
                g.write(chunk)

    def put_text(remote, text):
        with sftp.open(remote, "w") as f:
            f.write(text)

    put_text(posixpath.join(REMOTE, "pkg/DEBIAN/control"), CONTROL)
    put_text(posixpath.join(REMOTE, "pkg/usr/share/applications/subject2-lab.desktop"), DESKTOP)
    with open(ICON, "rb") as f:
        with sftp.open(posixpath.join(REMOTE,
                       "pkg/usr/share/icons/hicolor/256x256/apps/subject2-lab.png"), "wb") as g:
            g.write(f.read())

    out, err = run(
        "set -e; cd %s; tar -xzf unpacked.tar.gz -C pkg/opt/subject2-lab; "
        "chmod 755 pkg/DEBIAN pkg/usr/share/applications; "
        "if [ -f pkg/opt/subject2-lab/chrome-sandbox ]; then "
        "chmod 4755 pkg/opt/subject2-lab/chrome-sandbox; fi; "
        "chmod 755 pkg/opt/subject2-lab/subject2-lab-steam "
        "pkg/opt/subject2-lab/chrome_crashpad_handler; "
        "find pkg/opt/subject2-lab -type d -exec chmod 755 {} +; "
        "dpkg-deb --build pkg %s/Subject2Lab-1.1.0-linux-amd64.deb" % (REMOTE, REMOTE), 360)

    remote_deb = posixpath.join(REMOTE, "Subject2Lab-1.1.0-linux-amd64.deb")
    if run("test -s %s && echo YES" % remote_deb)[0] != "YES":
        sftp.close(); c.close()
        fail("跳板机 dpkg-deb 构建失败：%s %s" % (out[:300], err[:400]))
    with sftp.open(remote_deb, "rb") as f:
        with open(OUT, "wb") as g:
            while True:
                chunk = f.read(1024 * 1024)
                if not chunk:
                    break
                g.write(chunk)
    sftp.close()
    c.close()
    os.remove(tar_path)
    if not os.path.isfile(OUT) or os.path.getsize(OUT) < 1024 * 1024:
        fail("生成的 deb 异常：%s" % OUT)
    print("deb 构建完成：%s (%.1f MB)" % (OUT, os.path.getsize(OUT) / 1048576.0))


if __name__ == "__main__":
    main()
