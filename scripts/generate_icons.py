"""Generate 16x16, 48x48, and 128x128 RGBA PNG icons using Python stdlib only."""

import math
import os
import struct
import zlib

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICONS_DIR = os.path.join(BASE_DIR, "icons")


def make_png(width: int, height: int, rgba_bytes: bytes) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    raw_rows = bytearray()
    stride = width * 4
    for y in range(height):
        raw_rows.append(0)  # filter type 0
        raw_rows.extend(rgba_bytes[y * stride : (y + 1) * stride])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), 9)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", idat)
        + chunk(b"IEND", b"")
    )


def dist_to_segment(px: float, py: float, x1: float, y1: float, x2: float, y2: float) -> float:
    dx, dy = x2 - x1, y2 - y1
    length_sq = dx * dx + dy * dy
    if length_sq == 0:
        return math.hypot(px - x1, py - y1)
    t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / length_sq))
    proj_x = x1 + t * dx
    proj_y = y1 + t * dy
    return math.hypot(px - proj_x, py - proj_y)


def rounded_rect_alpha(px: float, py: float, size: float, margin: float, radius: float) -> float:
    cx = abs(px - size / 2.0)
    cy = abs(py - size / 2.0)
    half = size / 2.0 - margin
    qx = max(cx - (half - radius), 0.0)
    qy = max(cy - (half - radius), 0.0)
    d = math.hypot(qx, qy) - radius
    # Smooth anti-aliased edge
    return max(0.0, min(1.0, 0.5 - d))


def yen_alpha(nx: float, ny: float, stroke: float) -> float:
    """Return alpha in [0, 1] for a centered '¥' glyph in normalized [0, 1] coords."""
    segments = [
        (0.30, 0.24, 0.50, 0.51),  # left diagonal of Y
        (0.70, 0.24, 0.50, 0.51),  # right diagonal of Y
        (0.50, 0.51, 0.50, 0.78),  # vertical stem
        (0.32, 0.55, 0.68, 0.55),  # upper horizontal bar
        (0.32, 0.67, 0.68, 0.67),  # lower horizontal bar
    ]
    min_d = min(dist_to_segment(nx, ny, *seg) for seg in segments)
    half_w = stroke / 2.0
    # Anti-alias over ~1.5 pixels in normalized space
    edge = 0.025
    return max(0.0, min(1.0, (half_w + edge - min_d) / (2.0 * edge)))


def render_icon(size: int) -> bytes:
    buf = bytearray(size * size * 4)
    margin = max(0.5, size * 0.06)
    radius = size * 0.22
    stroke = 0.10 if size <= 16 else 0.085

    bg_r, bg_g, bg_b = 37, 99, 235  # #2563EB

    for y in range(size):
        for x in range(size):
            px = x + 0.5
            py = y + 0.5
            bg_a = rounded_rect_alpha(px, py, float(size), margin, radius)
            if bg_a <= 0.0:
                continue

            nx = px / size
            ny = py / size
            fg_a = yen_alpha(nx, ny, stroke)

            # Blend white glyph over blue rounded rect
            r = int(round(bg_r * (1.0 - fg_a) + 255.0 * fg_a))
            g = int(round(bg_g * (1.0 - fg_a) + 255.0 * fg_a))
            b = int(round(bg_b * (1.0 - fg_a) + 255.0 * fg_a))
            a = int(round(255.0 * bg_a))

            idx = (y * size + x) * 4
            buf[idx] = r
            buf[idx + 1] = g
            buf[idx + 2] = b
            buf[idx + 3] = a

    return make_png(size, size, bytes(buf))


def main() -> None:
    os.makedirs(ICONS_DIR, exist_ok=True)
    for size in (16, 48, 128):
        out_path = os.path.join(ICONS_DIR, f"icon-{size}.png")
        with open(out_path, "wb") as f:
            f.write(render_icon(size))
        print(f"Generated {out_path} ({size}x{size})")


if __name__ == "__main__":
    main()
