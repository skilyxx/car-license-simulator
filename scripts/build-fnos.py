#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""纯 Python 构建飞牛 fnOS .fpk 安装包（不依赖 Windows fnpack.exe）。

.fpk 结构（经 fnpack 1.3.4 产物逆向确认）：
    gzip( tar( app.tgz, cmd/, config/, ICON.PNG, ICON_256.PNG, manifest, wizard/ ) )
    app.tgz = gzip( tar( app/ 内容 + config/ 内容 ) )
    manifest 的 checksum = app.tgz 字节的 MD5（十六进制）

用法：
    python scripts/build-fnos.py            # 生成未签名 nosign 包
    python scripts/build-fnos.py --verify   # 校验现有 fpk 包结构与 checksum

产物：fnos/dist/subject2lab-v{VERSION}-nosign.fpk
版本号从 game.js 的 const VERSION 读取，与 tag 一致性由 CI 校验。
"""

import argparse
import gzip
import hashlib
import io
import os
import re
import shutil
import sys
import tarfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FNOS = os.path.join(ROOT, "fnos")
SRC = os.path.join(FNOS, "subject2lab")
APP = os.path.join(SRC, "app")
DIST = os.path.join(FNOS, "dist")
MANIFEST = os.path.join(SRC, "manifest")

WEB_FILES = [
    "index.html", "styles.css", "game.js", "render3d.js", "physics-wasm.js",
    "incidents.html", "incidents.css", "incidents.js",
    "assets/NotoSansSC-subset.woff2", "assets/OFL.txt",
]
FILE_MODE = 0o666
DIR_MODE = 0o777


def fail(msg):
    raise SystemExit("fpk 构建失败：" + msg)


def read_version():
    text = open(os.path.join(ROOT, "game.js"), encoding="utf-8").read()
    m = re.search(r"const VERSION = '([\d.]+)'", text)
    if not m:
        fail("无法从 game.js 读取版本号")
    return m.group(1)


def add_file(tf, arcname, path, mtime):
    info = tarfile.TarInfo(arcname)
    info.size = os.path.getsize(path)
    info.mode = FILE_MODE
    info.uid = info.gid = 0
    info.uname = info.gname = ""
    info.mtime = mtime
    with open(path, "rb") as f:
        tf.addfile(info, f)


def add_dir(tf, arcname, mtime):
    info = tarfile.TarInfo(arcname)
    info.type = tarfile.DIRTYPE
    info.mode = DIR_MODE
    info.uid = info.gid = 0
    info.uname = info.gname = ""
    info.mtime = mtime
    tf.addfile(info)


def tar_gzip_bytes(build):
    """用固定 gzip 头（mtime=0）写入，保证可复现。"""
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb", mtime=0) as gz:
        with tarfile.open(fileobj=gz, mode="w", format=tarfile.GNU_FORMAT) as tf:
            build(tf)
    return buf.getvalue()


def build_app_tgz(version, mtime):
    def build(tf):
        # app/ 下的运行时代码与资源（保持 fnpack 的成员顺序）
        add_file(tf, "server.py", os.path.join(APP, "server.py"), mtime)
        add_dir(tf, "ui", mtime)
        add_file(tf, "ui/config", os.path.join(APP, "ui", "config"), mtime)
        add_dir(tf, "ui/images", mtime)
        add_file(tf, "ui/images/icon_256.png", os.path.join(APP, "ui", "images", "icon_256.png"), mtime)
        add_file(tf, "ui/images/icon_64.png", os.path.join(APP, "ui", "images", "icon_64.png"), mtime)
        add_dir(tf, "www", mtime)
        add_dir(tf, "www/assets", mtime)
        for rel in WEB_FILES:
            arc = "www/" + rel
            add_file(tf, arc, os.path.join(ROOT, rel), mtime)
        # config/ 同时进入 app.tgz（fnpack 行为）
        add_dir(tf, "config", mtime)
        add_file(tf, "config/privilege", os.path.join(SRC, "config", "privilege"), mtime)
        add_file(tf, "config/resource", os.path.join(SRC, "config", "resource"), mtime)
    return tar_gzip_bytes(build)


def build_manifest(version, app_md5):
    lines = []
    with open(MANIFEST, encoding="utf-8") as f:
        for line in f:
            line = line.rstrip("\r\n")
            if re.match(r"^\s*version\s*=", line):
                line = re.sub(r"(version\s*=\s*).*$", lambda m: m.group(1) + version, line)
            if re.match(r"^\s*checksum\s*=", line):
                continue  # 由打包器重写
            lines.append(line)
    lines.append("checksum              = " + app_md5)
    # fnpack 产物用 CRLF 换行
    return ("\r\n".join(lines) + "\r\n").encode("utf-8")


def build_fpk(version, out_path):
    mtime = int(time.time())
    app_tgz = build_app_tgz(version, mtime)
    app_md5 = hashlib.md5(app_tgz).hexdigest()
    manifest = build_manifest(version, app_md5)

    def build(tf):
        # app.tgz 作为普通文件写入外层 tar
        info = tarfile.TarInfo("app.tgz")
        info.size = len(app_tgz)
        info.mode = FILE_MODE
        info.uid = info.gid = 0
        info.uname = info.gname = ""
        info.mtime = mtime
        tf.addfile(info, io.BytesIO(app_tgz))
        # cmd/ 与 config/ 目录及脚本
        for d in ("cmd", "config", "wizard"):
            add_dir(tf, d, mtime)
            for name in sorted(os.listdir(os.path.join(SRC, d))):
                p = os.path.join(SRC, d, name)
                if os.path.isfile(p):
                    add_file(tf, d + "/" + name, p, mtime)
        for name in ("ICON.PNG", "ICON_256.PNG"):
            add_file(tf, name, os.path.join(SRC, name), mtime)
        # manifest（带 checksum）
        info = tarfile.TarInfo("manifest")
        info.size = len(manifest)
        info.mode = FILE_MODE
        info.uid = info.gid = 0
        info.uname = info.gname = ""
        info.mtime = mtime
        tf.addfile(info, io.BytesIO(manifest))

    fpk = tar_gzip_bytes(build)
    os.makedirs(DIST, exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(fpk)
    return fpk, app_md5


def verify(path, expect_version=None):
    data = open(path, "rb").read()
    raw = gzip.decompress(data)
    outer = tarfile.open(fileobj=io.BytesIO(raw))
    names = outer.getnames()
    required = {"app.tgz", "manifest", "cmd/main", "config/privilege", "ICON.PNG", "ICON_256.PNG"}
    missing = required - set(names)
    if missing:
        fail("fpk 缺少成员：" + ", ".join(sorted(missing)))
    manifest = outer.extractfile("manifest").read().decode("utf-8")
    checksum = None
    version = None
    for line in manifest.splitlines():
        if line.strip().startswith("checksum"):
            checksum = line.split("=", 1)[1].strip()
        if line.strip().startswith("version"):
            version = line.split("=", 1)[1].strip()
    app_tgz = outer.extractfile("app.tgz").read()
    actual = hashlib.md5(app_tgz).hexdigest()
    if checksum != actual:
        fail("checksum 不符：manifest=%s 实际=%s" % (checksum, actual))
    inner = tarfile.open(fileobj=io.BytesIO(app_tgz))
    inner_names = inner.getnames()
    for rel in WEB_FILES:
        if "www/" + rel not in inner_names:
            fail("app.tgz 缺少：" + rel)
    if expect_version and version != expect_version:
        fail("manifest 版本不符：%s != %s" % (version, expect_version))
    game = inner.extractfile("www/game.js").read().decode("utf-8")
    m = re.search(r"const VERSION = '([\d.]+)'", game)
    if not m or m.group(1) != version:
        fail("game.js 版本与 manifest 不一致：%s / %s" % (m.group(1) if m else "?", version))
    print("校验通过：版本 %s，成员 %d 个，大小 %d 字节，checksum %s" %
          (version, len(names), len(data), checksum))
    return version


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--verify", metavar="PATH", help="校验现有 fpk 包")
    ap.add_argument("--version", help="期望版本（校验时用）")
    args = ap.parse_args()
    if args.verify:
        verify(args.verify, args.version)
        return
    version = read_version()
    print("[1/3] 版本 %s，同步网页源码与图标" % version)
    dest = os.path.join(APP, "www")
    os.makedirs(dest, exist_ok=True)
    for rel in WEB_FILES:
        src = os.path.join(ROOT, rel)
        dst = os.path.join(dest, *rel.split("/"))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copyfile(src, dst)
    # app/ui/images 的图标与已入库的 ICON*.PNG 内容一致。
    # CI 干净 checkout 不带这两个生成物，必须从入库图标补齐，避免依赖本地未跟踪文件。
    images = os.path.join(APP, "ui", "images")
    os.makedirs(images, exist_ok=True)
    for src_name, dst_name in (("ICON_256.PNG", "icon_256.png"), ("ICON.PNG", "icon_64.png")):
        src = os.path.join(SRC, src_name)
        dst = os.path.join(images, dst_name)
        if not os.path.isfile(src):
            fail("缺少入库图标：" + src)
        shutil.copyfile(src, dst)
    out = os.path.join(DIST, "subject2lab-v%s-nosign.fpk" % version)
    print("[2/3] 生成 fpk：%s" % out)
    fpk, md5 = build_fpk(version, out)
    print("  checksum(app.tgz MD5)：%s" % md5)
    print("[3/3] 自检产物")
    verify(out, version)


if __name__ == "__main__":
    main()
