#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成内嵌 base64 的 WASM 物理内核（无第三方工具链）。

导出：step_theta(theta, v, delta, wheelbase, dt) -> f64
公式：theta + v * tan(delta) / wheelbase * dt

注意：WASM MVP 没有 f64.sin / f64.cos 指令，必须用多项式近似自己算 tan。
      字符 0x9b/0x9c 是 f64.ceil/f64.floor，误用会得到 Infinity。
产物：physics-wasm.js（window.S2_WASM_B64），内嵌 base64 避开 file:// 的 fetch CORS。
"""
import base64
import os
import struct

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "physics-wasm.js")


def uleb(n):
    out = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        out.append(b | (0x80 if n else 0))
        if not n:
            return bytes(out)


def section(sid, payload):
    return bytes([sid]) + uleb(len(payload)) + payload


def vec(items):
    return uleb(len(items)) + b"".join(items)


def f64const(x):
    return b"\x44" + struct.pack("<d", x)


# ---- 函数体：用 7 阶 Taylor 近似 sin/cos，再求 tan ----
# 参数：0=theta 1=v 2=delta 3=wb 4=dt；局部 5=x2
code = bytearray()
code += uleb(1) + uleb(1) + b"\x7c"  # 1 组、1 个 f64 局部变量

# x2 = delta * delta
code += bytes([0x20, 0x02, 0x20, 0x02, 0xa2, 0x21, 0x05])

# sin(x) = x * (1 + x2*(-1/6 + x2*(1/120 + x2*(-1/5040))))
code += f64const(-1.0 / 5040)
code += bytes([0x20, 0x05, 0xa2]) + f64const(1.0 / 120) + b"\xa0"
code += bytes([0x20, 0x05, 0xa2]) + f64const(-1.0 / 6) + b"\xa0"
code += bytes([0x20, 0x05, 0xa2]) + f64const(1.0) + b"\xa0"
code += bytes([0x20, 0x02, 0xa2])

# cos(x) = 1 + x2*(-1/2 + x2*(1/24 + x2*(-1/720)))
code += f64const(-1.0 / 720)
code += bytes([0x20, 0x05, 0xa2]) + f64const(1.0 / 24) + b"\xa0"
code += bytes([0x20, 0x05, 0xa2]) + f64const(-0.5) + b"\xa0"
code += bytes([0x20, 0x05, 0xa2]) + f64const(1.0) + b"\xa0"

# tan = sin / cos；theta += v * tan / wb * dt
code += b"\xa3"                    # f64.div
code += bytes([0x20, 0x01, 0xa2])  # * v
code += bytes([0x20, 0x03, 0xa3])  # / wb
code += bytes([0x20, 0x04, 0xa2])  # * dt
code += bytes([0x20, 0x00, 0xa0])  # + theta
code += b"\x0b"                    # end

F64 = b"\x7c"
type_sec = section(1, vec([b"\x60" + uleb(5) + F64 * 5 + uleb(1) + F64]))
func_sec = section(3, vec([uleb(0)]))
name = b"step_theta"
export_sec = section(7, vec([uleb(len(name)) + name + b"\x00" + uleb(0)]))
code_sec = section(10, vec([uleb(len(code)) + bytes(code)]))

wasm = b"\x00asm\x01\x00\x00\x00" + type_sec + func_sec + export_sec + code_sec
assert wasm[:4] == b"\x00asm" and b"step_theta" in wasm

b64 = base64.b64encode(wasm).decode("ascii")
with open(OUT, "w", encoding="utf-8") as f:
    f.write("/* 由 scripts/make-physics-wasm.py 生成，请勿手工编辑 */\n")
    f.write("window.S2_WASM_B64 = '%s';\n" % b64)
print("已生成 %s（wasm %d 字节，base64 %d 字符）" % (OUT, len(wasm), len(b64)))
