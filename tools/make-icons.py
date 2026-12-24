"""Draws the app logo (an open book under a spark) and writes every icon the app needs.

Usage, from estudiario:  python tools/make-icons.py
Writes icon.svg (web), the Android launcher icons and splash screens, and the source icon of the desktop app.
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / 'android' / 'app' / 'src' / 'main' / 'res'

NAVY = '#13283d'
PAGE = '#f6f1e7'
LINE = '#c9bfae'
SPARK = '#fc5e13'
CANVAS = 1024
SUPERSAMPLE = 4

# Geometry on a 1024 grid. Each page: spine top, top edge (control, corner), outer edge, bottom edge (control, back to spine).
SPINE_TOP, SPINE_BOTTOM = (512, 360), (512, 770)
LEFT = [(512, 360), (380, 300), (232, 318), (232, 706), (380, 690), (512, 770)]
SPARK_CENTER, SPARK_OUTER, SPARK_INNER = (512, 210), 92, 24
LAUNCHER_SIZES = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
ADAPTIVE_SCALE = 0.62  # the book must fit Android's 66 % safe zone of the 108 dp foreground


def mirror(points):
    return [(CANVAS - x, y) for x, y in points]


def quad(p0, c, p1, steps=24):
    return [((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t ** 2 * p1[0],
             (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t ** 2 * p1[1]) for t in (i / steps for i in range(steps + 1))]


def page_outline(p):
    spine_top, top_ctrl, corner, outer_bottom, bottom_ctrl, spine_bottom = p
    return quad(spine_top, top_ctrl, corner) + [outer_bottom] + quad(outer_bottom, bottom_ctrl, spine_bottom)


def page_lines(p, count=4):
    """Text lines on a page, following the curve of its top edge."""
    spine_top, top_ctrl, corner, outer_bottom, _, _ = p
    lines = []
    for i in range(1, count + 1):
        dy = i * (outer_bottom[1] - corner[1]) / (count + 1.6)
        inset = 0.16
        a = (spine_top[0] + (corner[0] - spine_top[0]) * inset, spine_top[1] + dy)
        b = (corner[0] - (corner[0] - spine_top[0]) * inset, corner[1] + dy)
        lines.append(quad(a, (top_ctrl[0], top_ctrl[1] + dy), b, 12))
    return lines


def spark_points():
    cx, cy = SPARK_CENTER
    pts = []
    for i in range(8):
        r = SPARK_OUTER if i % 2 == 0 else SPARK_INNER
        dx, dy = [(0, -1), (0.7071, -0.7071), (1, 0), (0.7071, 0.7071), (0, 1), (-0.7071, 0.7071), (-1, 0), (-0.7071, -0.7071)][i]
        pts.append((cx + dx * r, cy + dy * r))
    return pts


def draw_mark(img, scale, offset):
    """Paints the book and the spark on img, scaled and moved from the 1024 grid."""
    d = ImageDraw.Draw(img)
    tf = lambda pts: [(offset[0] + x * scale, offset[1] + y * scale) for x, y in pts]
    for page in (LEFT, mirror(LEFT)):
        d.polygon(tf(page_outline(page)), fill=PAGE)
        for line in page_lines(page):
            d.line(tf(line), fill=LINE, width=max(1, round(14 * scale)), joint='curve')
    d.line(tf([SPINE_TOP, SPINE_BOTTOM]), fill=NAVY, width=max(1, round(18 * scale)))
    d.polygon(tf(spark_points()), fill=SPARK)


def render(size, background, art_scale=1.0, rounded=False, round_icon=False):
    big = size * SUPERSAMPLE
    img = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if background and round_icon:
        d.ellipse([0, 0, big - 1, big - 1], fill=background)
    elif background and rounded:
        d.rounded_rectangle([0, 0, big - 1, big - 1], radius=big * 0.22, fill=background)
    elif background:
        d.rectangle([0, 0, big, big], fill=background)
    scale = big / CANVAS * art_scale
    offset = ((big - CANVAS * scale) / 2, (big - CANVAS * scale) / 2 + big * 0.02)
    draw_mark(img, scale, offset)
    return img.resize((size, size), Image.LANCZOS)


def svg():
    path = lambda pts: 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in pts) + ' Z'
    lines = ''.join(f'<path d="M{" L".join(f"{x:.1f} {y:.1f}" for x, y in l)}" fill="none" stroke="{LINE}" stroke-width="14" stroke-linecap="round"/>'
                    for page in (LEFT, mirror(LEFT)) for l in page_lines(page))
    pages = ''.join(f'<path d="{path(page_outline(p))}" fill="{PAGE}"/>' for p in (LEFT, mirror(LEFT)))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {CANVAS} {CANVAS}">'
            f'<rect width="{CANVAS}" height="{CANVAS}" rx="225" fill="{NAVY}"/>'
            f'<g transform="translate(0 20)">{pages}{lines}'
            f'<path d="M{SPINE_TOP[0]} {SPINE_TOP[1]} L{SPINE_BOTTOM[0]} {SPINE_BOTTOM[1]}" stroke="{NAVY}" stroke-width="18"/>'
            f'<path d="{path(spark_points())}" fill="{SPARK}"/></g></svg>\n')


def android():
    for density, size in LAUNCHER_SIZES.items():
        folder = RES / f'mipmap-{density}'
        render(size, NAVY, 0.86, rounded=True).save(folder / 'ic_launcher.png')
        render(size, NAVY, 0.80, round_icon=True).save(folder / 'ic_launcher_round.png')
        fg = round(size * 108 / 48)
        render(fg, None, ADAPTIVE_SCALE).save(folder / 'ic_launcher_foreground.png')
    (RES / 'values' / 'ic_launcher_background.xml').write_text(
        f'<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">{NAVY}</color>\n</resources>\n', encoding='utf-8')
    for splash in RES.glob('drawable*/splash.png'):
        w, h = Image.open(splash).size
        side = min(w, h) // 3
        canvas = Image.new('RGBA', (w, h), NAVY)
        mark = render(side, None, 1.0)
        canvas.alpha_composite(mark, ((w - side) // 2, (h - side) // 2))
        canvas.convert('RGB').save(splash)


def desktop():
    """Source image for the desktop app; `npx tauri icon src-tauri/icons/source.png` makes the rest."""
    render(1024, NAVY, 0.86, rounded=True).save(ROOT / 'src-tauri' / 'icons' / 'source.png')


if __name__ == '__main__':
    (ROOT / 'icon.svg').write_text(svg(), encoding='utf-8')
    android()
    desktop()
    print('Listo: icon.svg, íconos de Android, pantallas de inicio e ícono fuente de escritorio.')
