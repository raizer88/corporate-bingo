"""Normalizza gli asset generati a mano: ridimensiona alle misure della specifica,
comprime sotto il budget di 400 KB per raster e ricava le icone PWA dal foglio
`design/icon-sheet.png`.

Uso: python scripts/prepare-assets.py
Richiede Pillow (e numpy per il foglio icone).
"""

from __future__ import annotations

import os
import shutil

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "public", "assets")
PUBLIC = os.path.join(ROOT, "public")
DESIGN = os.path.join(ROOT, "design")
BACKUP = os.path.join(ROOT, ".tmp-preview", "assets-original")
LIMIT = 400 * 1024


def backup(name: str) -> None:
    source = os.path.join(ASSETS, name)
    target = os.path.join(BACKUP, name)
    os.makedirs(BACKUP, exist_ok=True)
    if os.path.exists(source) and not os.path.exists(target):
        shutil.copy2(source, target)


def save_png(image: Image.Image, path: str) -> None:
    image.save(path, optimize=True, compress_level=9)


def quantized_png(image: Image.Image, path: str, colors: int = 255) -> None:
    """PNG a palette con alpha per palette: mantiene il glow e resta leggero."""
    quantized = image.quantize(
        colors=colors,
        method=Image.Quantize.FASTOCTREE,
        dither=Image.Dither.FLOYDSTEINBERG,
    )
    quantized.save(path, optimize=True)


def report(path: str) -> None:
    size = os.path.getsize(path)
    image = Image.open(path)
    status = "ok" if size <= LIMIT else "FUORI BUDGET"
    print(f"{os.path.relpath(path, ROOT):40} {image.mode:5} {str(image.size):14} {size:8} B  {status}")


def make_icons() -> None:
    sheet_path = os.path.join(DESIGN, "icon-sheet.png")
    sheet = Image.open(sheet_path).convert("RGB")

    # Il foglio contiene tre copie dell'icona: si usa quella grande a sinistra.
    left = sheet.crop((0, 0, int(sheet.width * 0.4), sheet.height)).convert("RGB")
    marker = left.copy()
    ImageDraw.floodfill(marker, (0, 0), (1, 2, 3), thresh=10)
    array = np.asarray(marker)
    outside = (array[:, :, 0] == 1) & (array[:, :, 1] == 2) & (array[:, :, 2] == 3)

    rgba = np.dstack([np.asarray(left), np.where(outside, 0, 255).astype(np.uint8)])
    icon = Image.fromarray(rgba, "RGBA")
    bbox = icon.getchannel("A").getbbox()
    if bbox is None:
        raise SystemExit("Foglio icone: nessun pixel opaco trovato.")
    icon = icon.crop(bbox)

    canvas_size = 1024
    gradient = Image.new("RGBA", (canvas_size, canvas_size))
    pixels = gradient.load()
    for y in range(canvas_size):
        for x in range(canvas_size):
            t = (x + y) / (canvas_size * 2)
            pixels[x, y] = (
                round(7 + t * 9),
                round(9 + t * 12),
                round(17 + t * 17),
                255,
            )

    scale = int(canvas_size * 0.94)
    icon = icon.resize((scale, scale), Image.LANCZOS)
    offset = (canvas_size - scale) // 2
    gradient.paste(icon, (offset, offset), icon)

    for size, name in ((512, "icon-512.png"), (192, "icon-192.png"), (180, "apple-touch-icon.png")):
        target = gradient.resize((size, size), Image.LANCZOS)
        path = os.path.join(PUBLIC, name)
        quantized_png(target, path)
        report(path)


def main() -> None:
    os.makedirs(BACKUP, exist_ok=True)
    os.makedirs(DESIGN, exist_ok=True)

    icon_source = os.path.join(ASSETS, "icon-1024.png")
    if os.path.exists(icon_source):
        shutil.move(icon_source, os.path.join(DESIGN, "icon-sheet.png"))
        print("foglio icone spostato in design/icon-sheet.png")

    # Sfondo: la specifica chiede 1440x2560, WebP q80.
    backup("bg-aurora.webp")
    aurora = Image.open(os.path.join(ASSETS, "bg-aurora.webp")).convert("RGB")
    aurora = aurora.resize((1440, 2560), Image.LANCZOS)
    aurora_path = os.path.join(ASSETS, "bg-aurora.webp")
    aurora.save(aurora_path, quality=80, method=6)
    report(aurora_path)

    # Piastra del titolo: 1200x600, PNG con alpha.
    backup("badge-title.png")
    badge = Image.open(os.path.join(ASSETS, "badge-title.png")).convert("RGBA")
    badge = badge.resize((1200, 600), Image.LANCZOS)
    badge_path = os.path.join(ASSETS, "badge-title.png")
    quantized_png(badge, badge_path)
    report(badge_path)

    # Texture celle: 512x512, WebP q80.
    backup("cell-texture.webp")
    texture = Image.open(os.path.join(ASSETS, "cell-texture.webp")).convert("RGB")
    texture = texture.resize((512, 512), Image.LANCZOS)
    texture_path = os.path.join(ASSETS, "cell-texture.webp")
    texture.save(texture_path, quality=80, method=6)
    report(texture_path)

    # Trofeo: 1024x1024, PNG con alpha.
    backup("trophy-bingo.png")
    trophy = Image.open(os.path.join(ASSETS, "trophy-bingo.png")).convert("RGBA")
    trophy = trophy.resize((1024, 1024), Image.LANCZOS)
    trophy_path = os.path.join(ASSETS, "trophy-bingo.png")
    quantized_png(trophy, trophy_path)
    report(trophy_path)

    # Sprite particelle: 512x512, 16 celle 4x4, PNG con alpha.
    backup("spark-particles.png")
    sparks = Image.open(os.path.join(ASSETS, "spark-particles.png")).convert("RGBA")
    sparks = sparks.resize((512, 512), Image.LANCZOS)
    sparks_path = os.path.join(ASSETS, "spark-particles.png")
    quantized_png(sparks, sparks_path)
    report(sparks_path)

    # Grana: 256x256, tileable.
    backup("noise.png")
    noise = Image.open(os.path.join(ASSETS, "noise.png")).convert("L")
    noise = noise.resize((256, 256), Image.LANCZOS)
    noise_path = os.path.join(ASSETS, "noise.png")
    save_png(noise, noise_path)
    report(noise_path)

    if os.path.exists(os.path.join(DESIGN, "icon-sheet.png")):
        make_icons()


if __name__ == "__main__":
    main()
