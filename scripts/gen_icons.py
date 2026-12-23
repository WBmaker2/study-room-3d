"""모각실 PWA 아이콘 생성 스크립트 (Pillow 필요).

실행: python3 scripts/gen_icons.py
출력: public/icons/{icon-192,icon-512,icon-maskable-512,apple-touch-icon}.png
"""
from __future__ import annotations

import math
import os

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(HERE, "..", "public", "icons")
os.makedirs(OUT_DIR, exist_ok=True)

TOP = (112, 124, 70)
BOTTOM = (77, 91, 45)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def draw_icon(size: int, maskable: bool = False) -> Image.Image:
    scale = 4
    w = size * scale

    # 세로 그라데이션 배경
    grad = Image.new("RGBA", (w, w))
    gpx = grad.load()
    for y in range(w):
        c = lerp(TOP, BOTTOM, y / max(1, w - 1))
        for x in range(w):
            gpx[x, y] = (c[0], c[1], c[2], 255)

    mask = Image.new("L", (w, w), 255)
    if not maskable:
        mask = Image.new("L", (w, w), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, w - 1], radius=int(w * 0.225), fill=255)

    canvas = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    canvas.paste(grad, (0, 0), mask)
    d = ImageDraw.Draw(canvas, "RGBA")

    # 부드러운 유기적 명암
    d.ellipse([-w * 0.25, -w * 0.32, w * 0.56, w * 0.42], fill=(255, 255, 255, 18))
    d.ellipse([w * 0.55, w * 0.62, w * 1.32, w * 1.36], fill=(0, 0, 0, 34))

    k = 0.7 if maskable else 1.0

    def pt(x: float, y: float) -> tuple[float, float]:
        return (w / 2 + (x - 512) * k * w / 1024, w / 2 + (y - 512) * k * w / 1024)

    def rect(x0, y0, x1, y1, fill, radius=0):
        a = pt(x0, y0)
        b = pt(x1, y1)
        box = [a[0], a[1], b[0], b[1]]
        if radius:
            d.rounded_rectangle(box, radius=radius * k * w / 1024, fill=fill)
        else:
            d.rectangle(box, fill=fill)

    def ellipse(cx, cy, rx, ry, fill, angle=0.0):
        cxp, cyp = pt(cx, cy)
        rxw, ryw = rx * k * w / 1024, ry * k * w / 1024
        layer = Image.new("RGBA", (int(rxw * 2 + 8), int(ryw * 2 + 8)), (0, 0, 0, 0))
        ImageDraw.Draw(layer).ellipse([4, 4, rxw * 2 + 4, ryw * 2 + 4], fill=fill)
        if angle:
            layer = layer.rotate(angle, expand=True, resample=Image.BICUBIC)
        canvas.alpha_composite(layer, (int(cxp - layer.width / 2), int(cyp - layer.height / 2)))

    # 잎 두 장 (뒤쪽)
    ellipse(412, 478, 152, 80, (195, 205, 182, 255), angle=32)
    ellipse(616, 424, 160, 84, (239, 228, 208, 255), angle=-28)
    # 줄기
    d.line([pt(512, 664), pt(512, 368)], fill=(195, 205, 182, 255), width=int(30 * k * w / 1024))
    # 화분
    d.polygon([pt(398, 692), pt(626, 692), pt(588, 858), pt(436, 858)], fill=(198, 107, 61, 255))
    rect(366, 648, 658, 706, (210, 120, 72, 255), radius=28)
    rect(386, 664, 638, 676, (236, 168, 124, 120), radius=6)
    # 꽃 (금빛 꽃잎 6장 + 씨방)
    for i in range(6):
        ang = i * math.pi / 3 + math.pi / 6
        px = 512 + math.cos(ang) * 66
        py = 306 + math.sin(ang) * 66
        ellipse(px, py, 44, 44, (224, 169, 62, 255))
    ellipse(512, 306, 44, 44, (192, 142, 58, 255))
    ellipse(512, 306, 17, 17, (239, 228, 208, 255))

    return canvas.resize((size, size), Image.LANCZOS)


if __name__ == "__main__":
    draw_icon(512, False).save(os.path.join(OUT_DIR, "icon-512.png"), optimize=True)
    draw_icon(192, False).save(os.path.join(OUT_DIR, "icon-192.png"), optimize=True)
    draw_icon(512, True).save(os.path.join(OUT_DIR, "icon-maskable-512.png"), optimize=True)
    draw_icon(180, True).save(os.path.join(OUT_DIR, "apple-touch-icon.png"), optimize=True)
    print("icons written to", os.path.normpath(OUT_DIR))
