"""Generate the original silent game footage and cover (Pillow + imageio-ffmpeg)."""

from math import sin
from pathlib import Path
from subprocess import PIPE, Popen

import imageio_ffmpeg
from PIL import Image, ImageDraw

ASSETS = Path(__file__).resolve().parents[1] / 'docs' / 'assets'
ASSETS.mkdir(parents=True, exist_ok=True)
WIDTH, HEIGHT, FPS = 384, 216, 24
PORTAL = (306, 92, 338, 147)


def render(frame, enhanced):
    time = frame / FPS
    image = Image.new('RGB', (WIDTH, HEIGHT), '#123347')
    draw = ImageDraw.Draw(image)
    for y in range(161):
        t = y / 160
        draw.line((0, y, WIDTH, y), fill=(int(14 + 26*t), int(31 + 48*t), int(45 + 46*t)))
    draw.ellipse((148, 27, 226, 105), fill='#739b9e')
    for x, y in [(86, 39), (276, 22), (218, 33), (253, 63), (98, 75), (173, 16), (326, 39), (289, 49)]:
        draw.point((x, y), fill='#adc6b0')
    draw.polygon([(0, 118), (49, 66), (79, 91), (115, 55), (153, 95), (208, 83), (257, 111), (317, 66), (383, 108), (383, 174), (0, 174)], fill='#285566')
    draw.polygon([(0, 105), (41, 91), (74, 118), (99, 111), (120, 138), (170, 118), (212, 150), (272, 115), (300, 130), (383, 102), (383, 173), (0, 173)], fill='#1b454d')
    draw.polygon([(0, 0), (67, 0), (78, 12), (54, 25), (51, 48), (27, 63), (16, 116), (0, 134)], fill='#101f29')
    draw.polygon([(323, 0), (383, 0), (383, 165), (374, 140), (370, 95), (352, 82), (349, 43), (336, 30)], fill='#101f29')
    draw.polygon([(0, 150), (36, 142), (79, 142), (87, 153), (119, 154), (131, 172), (155, 172), (174, 148), (239, 148), (270, 156), (286, 144), (383, 144), (383, 216), (0, 216)], fill='#102b31')
    draw.line([(0, 150), (36, 142), (79, 142), (87, 153), (119, 154), (131, 172), (155, 172), (174, 148), (239, 148), (270, 156), (286, 144), (383, 144)], fill='#507f74', width=2)
    for x, y in [(7, 170), (28, 192), (52, 161), (74, 185), (116, 189), (170, 186), (198, 168), (226, 199), (240, 173), (266, 193), (289, 163), (307, 184), (348, 170)]:
        draw.line([(x, y), (x+10, y), (x+16, y+5)], fill='#21484a', width=2)
    draw.rounded_rectangle(PORTAL, radius=15, fill='#10252c', outline='#678981', width=3)
    draw.rounded_rectangle((312, 98, 332, 148), radius=9, fill='#122f37', outline='#335a61', width=2)
    if time > 2:
        draw.rounded_rectangle((314, 101, 330, 146), radius=8, fill='#429285' if enhanced else '#2a5253')
        if enhanced:
            phase = (time - 2) % 1
            shade = '#efdf70' if phase < .6 else '#d4c842'
            draw.line([(301, 105), (301, 120)], fill=shade, width=2)
            draw.line([(343, 105), (343, 120)], fill=shade, width=2)
            height = 75 + round(sin(time * 6) * 3)
            draw.polygon([(316, height), (329, height), (322, height+7)], fill=shade)
            for dx, dy in [(-11, -5), (12, -2), (17, 9), (-17, 8)]:
                draw.point((322+dx, height+dy), fill=shade)
    x = min(281, 26 + int(time * 54))
    floor = 142 if x < 80 else 154 if x < 124 else 172 if x < 165 else 148 if x < 246 else 151
    lift = round(max(0, sin((time - 1.06) * 3.6)) * 29) if 1.06 < time < 1.94 else 0
    y = floor - 15 - lift
    draw.ellipse((x - 3, floor-2, x + 14, floor+2), fill='#0a191f')
    draw.rounded_rectangle((x, y, x+11, y+12), radius=4, fill='#c1d7ab', outline='#172a2a', width=1)
    draw.rectangle((x+4, y+3, x+11, y+6), fill='#29434a')
    draw.point((x+9, y+4), fill='#e6e8a1')
    draw.line([(x-3, y+7), (x+2, y+8)], fill='#cfc55a', width=2)
    draw.line([(x+2, y+13), (x+1+(frame//3)%3, y+14)], fill='#c1d7ab', width=2)
    return image


for variant, enhanced in [('baseline', False), ('revision', True)]:
    command = [imageio_ffmpeg.get_ffmpeg_exe(), '-hide_banner', '-loglevel', 'error', '-y',
               '-f', 'rawvideo', '-pixel_format', 'rgb24', '-video_size', f'{WIDTH}x{HEIGHT}',
               '-framerate', str(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'medium',
               '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
               str(ASSETS / f'demo-{variant}.mp4')]
    with Popen(command, stdin=PIPE) as process:
        for frame in range(FPS * 6):
            process.stdin.write(render(frame, enhanced).tobytes())
        process.stdin.close()
        if process.wait():
            raise RuntimeError(f'Failed to encode {variant}')

render(109, True).resize((1152, 648), Image.Resampling.NEAREST).save(ASSETS / 'demo-poster.webp', lossless=True)
