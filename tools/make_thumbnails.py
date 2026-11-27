#!/usr/bin/env python3
"""Borrowed Scale - GD thumbnails from a real gameplay screenshot.
Rules enforced: JPG only; exact sizes 512x384 / 512x512 / 200x120 /
1280x720 / 1280x550; no squeezing (crops match target aspect exactly);
200x120 has NO text, logo, or buttons; main sizes carry large bold
title text; no IP (all original art).
Usage: python3 tools/make_thumbnails.py [source.png]
Default source: verify/02-play.png (level 1 gameplay).
"""
import sys
import os
from PIL import Image, ImageDraw, ImageFont

FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(HERE)


def crop_exact(im, box, tw, th):
    """Crop `box` (x0,y0,x1,y1) adjusted to exactly tw:th aspect, centred."""
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    want = tw / th
    if w / h > want:
        nw = int(h * want)
        cx = (x0 + x1) // 2
        x0, x1 = cx - nw // 2, cx + nw // 2
    else:
        nh = int(w / want)
        cy = (y0 + y1) // 2
        y0, y1 = cy - nh // 2, cy + nh // 2
    return im.crop((x0, y0, x1, y1)).resize((tw, th), Image.LANCZOS)


def add_title(im, lines, y_frac, scale=1.0):
    """Large bold white title with dark outline, centred at y_frac."""
    d = ImageDraw.Draw(im)
    W, H = im.size
    fs = int(W * 0.115 * scale)
    font = ImageFont.truetype(FONT, fs)
    while True:
        widths = [d.textbbox((0, 0), ln, font=font,
                             stroke_width=max(2, fs // 12))[2] for ln in lines]
        if max(widths) <= int(W * 0.92) or fs <= 10:
            break
        fs = int(fs * 0.92)
        font = ImageFont.truetype(FONT, fs)
    lh = int(fs * 1.25)
    total = lh * len(lines)
    y = int(H * y_frac - total / 2)
    for line in lines:
        bb = d.textbbox((0, 0), line, font=font, stroke_width=max(2, fs // 12))
        tw = bb[2] - bb[0]
        d.text(((W - tw) / 2, y), line, font=font, fill=(255, 255, 255),
               stroke_width=max(2, fs // 12), stroke_fill=(20, 40, 60))
        y += lh
    return im


def save(im, path):
    im.convert('RGB').save(path, 'JPEG', quality=90)
    print('wrote', path, im.size)


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        PROJ, 'verify', '03-weighed.png')
    im = Image.open(src).convert('RGB')
    out = os.path.join(PROJ, 'dist', 'gd-upload')
    os.makedirs(out, exist_ok=True)
    # Source is 1136x640 gameplay: bag on the scale, revealed weight.
    # Crops stay clear of the HUD strip (page y < 100), the mission
    # banner (page y ~138..176), the instruction text (bottom left) and
    # the LOAD button (page y > 545, x > 800). Title is ONE line so it
    # cannot clip at the top (two lines at y_frac 0.12 clipped).
    jobs = [
        ('thumbnail_512x384.jpg', (380, 180, 1136, 540), 512, 384,
         ['BORROWED SCALE'], 0.16),
        ('thumbnail_512x512.jpg', (420, 190, 940, 540), 512, 512,
         ['BORROWED SCALE'], 0.14),
        ('thumbnail_200x120.jpg', (560, 200, 1136, 540), 200, 120,
         None, 0),
        ('thumbnail_1280x720.jpg', (380, 180, 1136, 540), 1280, 720,
         ['BORROWED SCALE'], 0.16),
        ('thumbnail_1280x550.jpg', (380, 200, 1136, 524), 1280, 550,
         None, 0),
    ]
    for name, box, tw, th, title, y_frac in jobs:
        img = crop_exact(im, box, tw, th)
        if title:
            img = add_title(img, title, y_frac)
        save(img, os.path.join(out, name))


if __name__ == '__main__':
    main()
