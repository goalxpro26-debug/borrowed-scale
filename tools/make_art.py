#!/usr/bin/env python3
"""Borrowed Scale - all art drawn in code with PIL. No AI images, no
downloads. Original night Highland airstrip: dark blue sky, stars, moon,
distant hills, a runway with amber lights, a shed, a small plane, and the
borrowed platform scale. Side view, 1136x640. PIL y is down.
"""
import math
import os
import random

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(os.path.dirname(HERE), "art")
os.makedirs(ART, exist_ok=True)

rng = random.Random(20261125)

OUT = (16, 20, 38, 255)
SKY_TOP = (10, 14, 34, 255)
SKY_BOT = (38, 52, 92, 255)
HILL = (24, 34, 58, 255)
HILL2 = (30, 42, 70, 255)
TARMAC = (52, 54, 66, 255)
TARMAC_D = (40, 42, 54, 255)
AMBER = (255, 190, 80, 255)
WHITE = (240, 238, 228, 255)
GOLD = (255, 205, 60, 255)


def save(img, name):
    p = os.path.join(ART, name)
    img.save(p, "PNG")
    print("wrote", p, img.size)


def circle(d, cx, cy, r, fill, outline=None, width=1):
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=fill,
              outline=outline, width=width)


def rrect(d, box, rad, fill, outline=None, width=1):
    d.rounded_rectangle(box, radius=rad, fill=fill, outline=outline, width=width)


def font(size):
    for path in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
                 "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


# ---------------------------------------------------------------- background --
def background():
    W, H = 1136, 640
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # night sky gradient (0..300)
    for y in range(300):
        t = y / 300.0
        d.line([(0, y), (W, y)], fill=tuple(
            int(SKY_TOP[i] + (SKY_BOT[i] - SKY_TOP[i]) * t) for i in range(3)) + (255,))
    # stars
    for _ in range(140):
        x = rng.randint(0, W - 1)
        y = rng.randint(0, 260)
        r = rng.choice((1, 1, 2))
        a = rng.randint(140, 255)
        circle(d, x, y, r, (255, 255, 240, a))
    # moon + halo
    circle(d, 980, 70, 46, (255, 244, 200, 60))
    circle(d, 980, 70, 34, (255, 246, 210, 255), OUT, 2)
    circle(d, 968, 60, 6, (230, 220, 180, 255))
    circle(d, 992, 80, 4, (230, 220, 180, 255))
    # distant hills (PIL 240..300)
    pts = [(0, 300)]
    x = 0
    while x <= W:
        pts.append((x, rng.randint(238, 268)))
        x += rng.randint(60, 130)
    pts.append((W, 300))
    d.polygon(pts, fill=HILL, outline=OUT)
    pts2 = [(0, 300)]
    x = 0
    while x <= W:
        pts2.append((x, rng.randint(268, 288)))
        x += rng.randint(80, 150)
    pts2.append((W, 300))
    d.polygon(pts2, fill=HILL2, outline=OUT)
    # shed with a warm lit window (left)
    d.rectangle([60, 210, 210, 300], fill=(58, 48, 44, 255), outline=OUT, width=3)
    d.polygon([(52, 210), (135, 178), (218, 210)], fill=(40, 34, 32, 255), outline=OUT)
    d.rectangle([92, 246, 132, 282], fill=(255, 200, 100, 255), outline=OUT, width=3)
    d.line([(112, 246), (112, 282)], fill=OUT, width=2)
    d.line([(92, 264), (132, 264)], fill=OUT, width=2)
    d.rectangle([160, 252, 192, 300], fill=(30, 26, 26, 255), outline=OUT, width=3)
    # windsock on a pole (right)
    d.line([(1050, 300), (1050, 210)], fill=OUT, width=4)
    d.polygon([(1050, 212), (1096, 222), (1050, 234)], fill=(240, 120, 60, 255), outline=OUT)
    d.polygon([(1050, 212), (1066, 216), (1050, 222)], fill=(255, 240, 220, 255))
    # tarmac band (PIL 300..640)
    d.rectangle([0, 300, W, 640], fill=TARMAC, outline=OUT, width=3)
    d.rectangle([0, 300, W, 312], fill=(80, 80, 88, 255), outline=OUT, width=2)
    # runway centre line
    for x in range(20, W, 90):
        d.rectangle([x, 470, x + 48, 478], fill=(240, 230, 180, 255))
    # amber runway edge lights
    for x in range(30, W, 90):
        circle(d, x, 330, 6, AMBER, OUT, 2)
        circle(d, x, 330, 10, (255, 190, 80, 70))
        circle(d, x, 610, 6, AMBER, OUT, 2)
        circle(d, x, 610, 10, (255, 190, 80, 70))
    # faint tyre marks
    for x in range(60, W, 170):
        d.line([(x, 500), (x + 60, 500)], fill=(30, 30, 38, 255), width=5)
    save(img, "background.png")


# --------------------------------------------------------------------- scale --
def scale_base():
    # Platform scale: heavy base, column, dial. The beam is separate
    # (scale_beam.png) so the GUI can tilt it with gui.animate.
    W, H = 240, 240
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # shadow
    d.ellipse([18, 208, 222, 228], fill=(0, 0, 0, 90))
    # platform
    rrect(d, [20, 178, 220, 212], 10, (120, 122, 132, 255), OUT, 4)
    d.rectangle([28, 186, 212, 196], fill=(150, 152, 162, 255))
    # column
    d.rectangle([110, 70, 130, 180], fill=(90, 92, 102, 255), outline=OUT, width=3)
    # dial head
    circle(d, 120, 56, 42, (235, 230, 215, 255), OUT, 4)
    circle(d, 120, 56, 32, (250, 246, 232, 255), OUT, 2)
    for k in range(9):
        a = math.pi * (0.75 + k * 0.25 / 2 * 0.5)
        # tick marks around the dial face
        ang = -210 + k * 30
        rad = math.radians(ang)
        x1 = 120 + 26 * math.cos(rad)
        y1 = 56 + 26 * math.sin(rad)
        x2 = 120 + 31 * math.cos(rad)
        y2 = 56 + 31 * math.sin(rad)
        d.line([(x1, y1), (x2, y2)], fill=OUT, width=2)
    # needle
    d.line([(120, 56), (120 + 18, 56 - 20)], fill=(200, 50, 40, 255), width=3)
    circle(d, 120, 56, 5, (200, 50, 40, 255), OUT, 2)
    save(img, "scale_base.png")


def scale_beam():
    # Horizontal beam that tips when a bag is weighed. Pivot centre.
    W, H = 220, 26
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    rrect(d, [4, 8, 216, 18], 5, (200, 160, 60, 255), OUT, 3)
    # pans hanging at each end
    d.line([(14, 18), (14, 24)], fill=OUT, width=2)
    d.line([(206, 18), (206, 24)], fill=OUT, width=2)
    circle(d, 110, 13, 7, (120, 122, 132, 255), OUT, 3)
    save(img, "scale_beam.png")


# ---------------------------------------------------------------------- bags --
def bag_duffel():
    W, H = 120, 100
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse([8, 78, 112, 92], fill=(0, 0, 0, 90))
    rrect(d, [10, 22, 110, 82], 22, (70, 110, 160, 255), OUT, 4)
    d.line([(28, 26), (28, 78)], fill=(50, 80, 120, 255), width=5)
    d.line([(92, 26), (92, 78)], fill=(50, 80, 120, 255), width=5)
    d.rectangle([50, 14, 70, 26], fill=(50, 80, 120, 255), outline=OUT, width=3)
    d.rectangle([50, 14, 70, 22], fill=(200, 200, 210, 255), outline=OUT, width=2)
    save(img, "bag_duffel.png")


def bag_case():
    W, H = 120, 100
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse([8, 80, 112, 92], fill=(0, 0, 0, 90))
    rrect(d, [12, 24, 108, 84], 8, (150, 90, 50, 255), OUT, 4)
    d.line([(12, 54), (108, 54)], fill=(110, 62, 32, 255), width=4)
    d.rectangle([46, 14, 74, 26], fill=(90, 50, 26, 255), outline=OUT, width=3)
    for x in (34, 86):
        d.rectangle([x - 6, 48, x + 6, 60], fill=(220, 200, 120, 255), outline=OUT, width=2)
    save(img, "bag_case.png")


def bag_crate():
    W, H = 120, 100
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse([8, 80, 112, 92], fill=(0, 0, 0, 90))
    d.rectangle([14, 22, 106, 84], fill=(185, 150, 95, 255), outline=OUT, width=4)
    d.line([(14, 42), (106, 42)], fill=(140, 108, 66, 255), width=3)
    d.line([(14, 64), (106, 64)], fill=(140, 108, 66, 255), width=3)
    d.line([(14, 22), (106, 84)], fill=(140, 108, 66, 255), width=3)
    d.line([(106, 22), (14, 84)], fill=(140, 108, 66, 255), width=3)
    save(img, "bag_crate.png")


# --------------------------------------------------------------------- plane --
def plane():
    W, H = 420, 170
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse([20, 140, 400, 160], fill=(0, 0, 0, 90))
    # fuselage
    rrect(d, [30, 70, 360, 118], 24, (225, 225, 230, 255), OUT, 4)
    # nose + cockpit windows
    d.polygon([(360, 70), (398, 88), (398, 104), (360, 118)],
              fill=(200, 205, 210, 255), outline=OUT)
    d.polygon([(330, 74), (352, 74), (352, 94), (330, 94)],
              fill=(120, 180, 220, 255), outline=OUT)
    d.polygon([(306, 74), (326, 74), (326, 94), (306, 94)],
              fill=(120, 180, 220, 255), outline=OUT)
    # windows
    for x in range(90, 290, 34):
        rrect(d, [x, 82, x + 18, 98], 4, (120, 180, 220, 255), OUT, 2)
    # wing + tail
    d.polygon([(170, 118), (230, 118), (250, 152), (150, 152)],
              fill=(190, 60, 50, 255), outline=OUT)
    d.polygon([(60, 78), (96, 40), (118, 40), (104, 78)],
              fill=(190, 60, 50, 255), outline=OUT)
    # prop
    d.ellipse([396, 62, 404, 130], fill=(60, 60, 66, 255), outline=OUT, width=2)
    circle(d, 400, 96, 8, (90, 90, 96, 255), OUT, 2)
    # wheels
    for cx in (120, 300):
        circle(d, cx, 126, 14, (40, 40, 48, 255), OUT, 3)
        circle(d, cx, 126, 6, (200, 200, 210, 255), OUT, 2)
    # stripe
    d.rectangle([30, 104, 360, 110], fill=(190, 60, 50, 255))
    save(img, "plane.png")


def clock():
    W, H = 90, 90
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    circle(d, 45, 45, 40, (240, 238, 228, 255), OUT, 4)
    for k in range(12):
        a = math.radians(k * 30)
        x1 = 45 + 32 * math.cos(a)
        y1 = 45 + 32 * math.sin(a)
        x2 = 45 + 37 * math.cos(a)
        y2 = 45 + 37 * math.sin(a)
        d.line([(x1, y1), (x2, y2)], fill=OUT, width=3)
    d.line([(45, 45), (45, 22)], fill=OUT, width=4)
    d.line([(45, 45), (62, 52)], fill=OUT, width=4)
    circle(d, 45, 45, 5, (200, 50, 40, 255), OUT, 2)
    save(img, "clock.png")


def star():
    W, H = 90, 90
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx, cy, r1, r2 = 45, 45, 40, 17
    pts = []
    for k in range(10):
        r = r1 if k % 2 == 0 else r2
        a = -math.pi / 2 + k * math.pi / 5
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    d.polygon(pts, fill=(255, 205, 60, 255), outline=OUT)
    save(img, "star.png")


def lock():
    W, H = 60, 80
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.arc([14, 6, 46, 40], 180, 360, fill=OUT, width=7)
    rrect(d, [8, 34, 52, 74], 6, (120, 120, 130, 255), OUT, 3)
    circle(d, 30, 52, 6, (40, 40, 44, 255))
    d.rectangle([27, 52, 33, 64], fill=(40, 40, 44, 255))
    save(img, "lock.png")


def particle():
    W, H = 32, 32
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    circle(d, 16, 16, 13, (255, 255, 255, 255))
    circle(d, 16, 16, 7, (255, 240, 180, 255))
    save(img, "particle.png")


background()
scale_base()
scale_beam()
bag_duffel()
bag_case()
bag_crate()
plane()
clock()
star()
lock()
particle()
print("art done")
