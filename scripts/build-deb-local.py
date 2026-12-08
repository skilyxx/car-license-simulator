#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""纯 Python 从 electron-builder 的 linux-unpacked 组装 Debian x64 包。

不依赖 dpkg-deb / fpm / 跳板机，可在本地与 GitHub Actions (ubuntu-latest) 直接运行。
deb = ar( debian-binary, control.tar.gz, data.tar.gz )，gzip 压缩是 dpkg 通用格式。

用法：
    python scripts/build-deb-local.py
    python scripts/build-deb-local.py --verify PATH   # 校验 deb 结构与版本

前置：先在 steam/ 运行 `npx electron-builder --linux --x64 --dir`
生成 steam/dist/linux-unpacked。版本号从 game.js 读取。
产物：steam/dist/Subject2Lab-{VERSION}-linux-amd64.deb
"""

import argparse
import gzip
import hashlib
import io
import os
import re
import stat
import sys
import tarfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STEAM = os.path.join(ROOT, "steam")
DIST = os.path.join(STEAM, "dist")
SRC = os.path.join(DIST, "linux-unpacked")
ICON = os.path.join(STEAM, "assets", "icon.png")
INSTALL_DIR = "opt/subject2-lab"

CONTROL_TPL = """Package: subject2-lab-steam
Version: {version}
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


def read_version():
    text = open(os.path.join(ROOT, "game.js"), encoding="utf-8").read()
    m = re.search(r"const VERSION = '([\d.]+)'", text)
    if not m:
        fail("无法从 game.js 读取版本号")
    return m.group(1)


def tar_gzip(files, mtime):
    """files: list of (arcname, bytes, mode, is_dir)."""
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb", mtime=0) as gz:
        with tarfile.open(fileobj=gz, mode="w", format=tarfile.GNU_FORMAT) as tf:
            for arc, data, mode, is_dir in files:
                info = tarfile.TarInfo(arc)
                info.mtime = mtime
                info.uid = info.gid = 0
                info.uname = info.gname = ""
                info.mode = mode
                if is_dir:
                    info.type = tarfile.DIRTYPE
                    info.size = 0
                    tf.addfile(info)
                else:
                    info.size = len(data)
                    tf.addfile(info, io.BytesIO(data))
    return buf.getvalue()


def ar_member(name, data, mtime):
    header = (name.ljust(16)[:16] +
              str(mtime).ljust(12)[:12] +
              "0".ljust(6) + "0".ljust(6) +
              "100644".ljust(8) +
              str(len(data)).ljust(10)[:10] +
              "`\n").encode("ascii")
    assert len(header) == 60, len(header)
    out = header + data
    if len(data) % 2:
        out += b"\n"
    return out


def build_deb(version, out_path):
    exe = os.path.join(SRC, "subject2-lab-steam")
    if not os.path.isfile(exe) or os.path.getsize(exe) == 0:
        fail("未找到 linux-unpacked，请先运行 npx electron-builder --linux --x64 --dir")
    if not os.path.isfile(ICON):
        fail("缺少应用图标：" + ICON)
    mtime = int(time.time())

    # control.tar.gz
    md5sums = []
    data_files = []
    for dirpath, dirnames, filenames in os.walk(SRC):
        dirnames.sort()
        for name in sorted(filenames):
            path = os.path.join(dirpath, name)
            rel = os.path.relpath(path, SRC).replace(os.sep, "/")
            with open(path, "rb") as f:
                data = f.read()
            arc = INSTALL_DIR + "/" + rel
            mode = os.stat(path).st_mode & 0o7777
            if name == "chrome-sandbox":
                mode = 0o4755
            elif name in ("subject2-lab-steam", "chrome_crashpad_handler"):
                mode = 0o755
            data_files.append((arc, data, mode, False))
            md5sums.append((hashlib.md5(data).hexdigest(), "./" + arc))
    # 目录条目（dpkg 解开时需要存在）
    dirs = set()
    for arc, _, _, _ in data_files:
        parts = arc.split("/")
        for i in range(1, len(parts)):
            dirs.add("/".join(parts[:i]))
    for d in sorted(dirs):
        data_files.append((d, b"", 0o755, True))
    # desktop 与图标
    data_files.append(("usr/share/applications/subject2-lab.desktop", DESKTOP.encode("utf-8"), 0o644, False))
    with open(ICON, "rb") as f:
        icon = f.read()
    data_files.append(("usr/share/icons/hicolor/256x256/apps/subject2-lab.png", icon, 0o644, False))
    for d in ("usr", "usr/share", "usr/share/applications", "usr/share/icons",
              "usr/share/icons/hicolor", "usr/share/icons/hicolor/256x256",
              "usr/share/icons/hicolor/256x256/apps"):
        data_files.append((d, b"", 0o755, True))

    md5_lines = "".join("%s  %s\n" % (h, p) for h, p in sorted(md5sums, key=lambda x: x[1])).encode("utf-8")
    control_files = [
        ("control", CONTROL_TPL.format(version=version).encode("utf-8"), 0o644, False),
        ("md5sums", md5_lines, 0o644, False),
    ]
    control_tar = tar_gzip(control_files, mtime)
    data_tar = tar_gzip(data_files, mtime)

    out = b"!<arch>\n"
    out += ar_member("debian-binary", b"2.0\n", mtime)
    out += ar_member("control.tar.gz", control_tar, mtime)
    out += ar_member("data.tar.gz", data_tar, mtime)
    os.makedirs(DIST, exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(out)
    return out


def verify(path, expect_version=None):
    with open(path, "rb") as f:
        if f.read(8) != b"!<arch>\n":
            fail("不是有效的 deb：ar 魔数错误")
        members = {}
        while True:
            hdr = f.read(60)
            if len(hdr) < 60:
                break
            name = hdr[:16].decode(errors="replace").strip()
            size = int(hdr[48:58].decode(errors="replace").strip())
            data = f.read(size)
            if size % 2:
                f.read(1)
            members[name] = data
    required = {"debian-binary", "control.tar.gz", "data.tar.gz"}
    missing = required - set(members)
    if missing:
        fail("deb 缺少 ar 成员：" + ", ".join(sorted(missing)))
    if members["debian-binary"] != b"2.0\n":
        fail("debian-binary 内容错误")
    control_tar = tarfile.open(fileobj=io.BytesIO(members["control.tar.gz"]), mode="r:gz")
    names = control_tar.getnames()
    if "control" not in names:
        fail("control.tar.gz 缺少 control")
    ctrl = control_tar.extractfile("control").read().decode("utf-8")
    version = None
    for line in ctrl.splitlines():
        if line.startswith("Version:"):
            version = line.split(":", 1)[1].strip()
    if not version:
        fail("control 缺少 Version 字段")
    if expect_version and version != expect_version:
        fail("deb 版本不符：%s != %s" % (version, expect_version))
    data_tar = tarfile.open(fileobj=io.BytesIO(members["data.tar.gz"]), mode="r:gz")
    data_names = data_tar.getnames()
    exe_name = INSTALL_DIR + "/subject2-lab-steam"
    if exe_name not in data_names:
        fail("data.tar.gz 缺少主程序：" + exe_name)
    print("校验通过：Version %s，control 成员 %d 个，data 成员 %d 个，大小 %d 字节" %
          (version, len(names), len(data_names), os.path.getsize(path)))
    return version


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--verify", metavar="PATH", help="校验现有 deb")
    ap.add_argument("--version", help="期望版本（校验时用）")
    args = ap.parse_args()
    if args.verify:
        verify(args.verify, args.version)
        return
    version = read_version()
    out = os.path.join(DIST, "Subject2Lab-%s-linux-amd64.deb" % version)
    print("[1/3] 版本 %s，从 %s 组装 deb" % (version, SRC))
    data = build_deb(version, out)
    print("[2/3] 写出 %s (%d 字节)" % (out, len(data)))
    print("[3/3] 自检产物")
    verify(out, version)


if __name__ == "__main__":
    main()
