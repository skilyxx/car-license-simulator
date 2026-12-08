#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把系统自带的开源思源黑体（Noto Sans SC，SIL OFL）按本项目实际用字子集化为 woff2。

用法：python scripts/make-font-subset.py
输出：assets/NotoSansSC-subset.woff2 + assets/OFL.txt

不在源码里内嵌任何商业字体；子集只含页面出现过的汉字与符号，
保证离线可用、体积可控、分发合规。
"""
import io
import os
import sys

try:
    from fontTools import subset
    from fontTools.ttLib import TTFont
except ImportError:
    raise SystemExit("缺少 fonttools/brotli：python -m pip install fonttools brotli")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = r"C:\Windows\Fonts\NotoSansSC-VF.ttf"
OUT_DIR = os.path.join(ROOT, "assets")
OUT = os.path.join(OUT_DIR, "NotoSansSC-subset.woff2")

SOURCES = [
    "index.html", "styles.css", "game.js", "render3d.js", "physics-wasm.js",
    "incidents.html", "incidents.css", "incidents.js",
]

EXTRA = (
    "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
    "★☆◆◇▶◀▲▼↑↓←→⌂▦▤▣⌞↻♪?.!:,;/()[]{}<>+-=×∞°±%#@&|~`\"'"
    "　，。！？：；、（）【】《》“”‘’—…·～￥％"
    "驾驶练习关卡星级成就段位视角音效帮助开始训练返回大厅玩法说明"
    "倒车入库侧方停车直角转弯转向实验室经典初级场快速开始键盘手柄"
)


def main():
    if not os.path.isfile(SRC):
        raise SystemExit("未找到开源字体：" + SRC)
    chars = set(EXTRA)
    for name in SOURCES:
        p = os.path.join(ROOT, name)
        if not os.path.isfile(p):
            continue
        chars.update(io.open(p, encoding="utf-8").read())
    # 只保留 BMP 内字符，避免 emoji 等让子集器报警（浏览器会自行回退emoji字体）
    chars = {c for c in chars if ord(c) < 0x10000}
    os.makedirs(OUT_DIR, exist_ok=True)

    font = TTFont(SRC)
    options = subset.Options()
    options.flavor = "woff2"
    options.desubroutinize = True
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.notdef_outline = True
    sub = subset.Subsetter(options=options)
    sub.populate(text="".join(sorted(chars)))
    sub.subset(font)
    font.flavor = "woff2"
    font.save(OUT)

    lic = os.path.join(OUT_DIR, "OFL.txt")
    io.open(lic, "w", encoding="utf-8").write(
        "Noto Sans SC (Source Han Sans SC)\n"
        "Copyright 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'.\n"
        "Licensed under the SIL Open Font License, Version 1.1.\n"
        "https://openfontlicense.org/open-font-license-official-text/\n"
        "本字体仅以子集形式内嵌于本离线教学游戏，未作商标用途，未修改字体名称。\n"
    )
    print("字体子集完成：%s (%d 字符, %.1f KB)" % (OUT, len(chars), os.path.getsize(OUT) / 1024.0))
    print("许可证说明：" + lic)


if __name__ == "__main__":
    main()
