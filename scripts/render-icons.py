#!/usr/bin/env python3
"""Draw the extension and App Store icons. No third-party libraries."""

import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BLUE = (93, 122, 253, 255)
WHITE = (255, 255, 255, 255)


def clamp(value):
    return 0 if value < 0 else 255 if value > 255 else int(value)


def blend(dst, src):
    sr, sg, sb, sa = src
    if sa <= 0:
        return dst
    if sa >= 255:
        return src
    dr, dg, db, da = dst
    out_a = sa + da * (255 - sa) // 255
    if out_a == 0:
        return (0, 0, 0, 0)
    out_r = (sr * sa + dr * da * (255 - sa) // 255) // out_a
    out_g = (sg * sa + dg * da * (255 - sa) // 255) // out_a
    out_b = (sb * sa + db * da * (255 - sa) // 255) // out_a
    return (out_r, out_g, out_b, out_a)


def rounded_mask(size, radius):
    mask = [0.0] * (size * size)
    limit = size - 1
    for y in range(size):
        for x in range(size):
            px = min(x, limit - x)
            py = min(y, limit - y)
            if px >= radius or py >= radius:
                coverage = 1.0
            else:
                dx = radius - px - 0.5
                dy = radius - py - 0.5
                dist = (dx * dx + dy * dy) ** 0.5
                coverage = radius - dist
            if coverage >= 1:
                mask[y * size + x] = 1.0
            elif coverage > 0:
                mask[y * size + x] = coverage
    return mask


def stroke_segment(pixels, size, x0, y0, x1, y1, width, color):
    radius = width / 2
    min_x = max(0, int(min(x0, x1) - radius - 1))
    max_x = min(size - 1, int(max(x0, x1) + radius + 1))
    min_y = max(0, int(min(y0, y1) - radius - 1))
    max_y = min(size - 1, int(max(y0, y1) + radius + 1))
    dx = x1 - x0
    dy = y1 - y0
    length_sq = dx * dx + dy * dy or 1
    for y in range(min_y, max_y + 1):
        for x in range(min_x, max_x + 1):
            px = x + 0.5
            py = y + 0.5
            t = ((px - x0) * dx + (py - y0) * dy) / length_sq
            if t < 0:
                t = 0
            elif t > 1:
                t = 1
            cx = x0 + t * dx
            cy = y0 + t * dy
            dist = ((px - cx) ** 2 + (py - cy) ** 2) ** 0.5
            coverage = radius + 0.5 - dist
            if coverage <= 0:
                continue
            if coverage > 1:
                coverage = 1
            src = (color[0], color[1], color[2], clamp(color[3] * coverage))
            index = y * size + x
            pixels[index] = blend(pixels[index], src)


def draw(size, opaque):
    pixels = [(0, 0, 0, 0)] * (size * size)
    radius = size * (0.22 if not opaque else 0)
    mask = rounded_mask(size, max(1, int(radius))) if not opaque else [1.0] * (size * size)
    for i, coverage in enumerate(mask):
        if coverage <= 0:
            continue
        pixels[i] = (BLUE[0], BLUE[1], BLUE[2], clamp(255 * coverage))

    # Stepped balance line. y grows downward, so a higher balance is a smaller y.
    points = [
        (0.16, 0.70),
        (0.34, 0.70),
        (0.34, 0.46),
        (0.52, 0.46),
        (0.52, 0.60),
        (0.70, 0.60),
        (0.70, 0.30),
        (0.86, 0.30),
    ]
    width = max(1.6, size * 0.055)
    coords = [(x * (size - 1), y * (size - 1)) for x, y in points]
    for (x0, y0), (x1, y1) in zip(coords, coords[1:]):
        stroke_segment(pixels, size, x0, y0, x1, y1, width, WHITE)
    end_x, end_y = coords[-1]
    stroke_segment(pixels, size, end_x, end_y, end_x, end_y, width * 2.1, WHITE)

    if opaque:
        for i, pixel in enumerate(pixels):
            pixels[i] = blend(BLUE, pixel)
    return pixels


def write_png(path, pixels, size):
    raw = bytearray()
    for y in range(size):
        raw.append(0)
        for x in range(size):
            raw.extend(pixels[y * size + x])

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png)


def main():
    extension_dir = ROOT / "extension" / "icons"
    for size in (16, 32, 48, 128, 256, 512):
        write_png(extension_dir / f"icon-{size}.png", draw(size, opaque=False), size)

    mac_dir = ROOT / "safari" / "macOS" / "Assets.xcassets" / "AppIcon.appiconset"
    for size in (16, 32, 64, 128, 256, 512, 1024):
        write_png(mac_dir / f"icon_{size}.png", draw(size, opaque=False), size)

    ios_dir = ROOT / "safari" / "iOS" / "Assets.xcassets" / "AppIcon.appiconset"
    write_png(ios_dir / "icon_1024.png", draw(1024, opaque=True), 1024)


if __name__ == "__main__":
    main()
