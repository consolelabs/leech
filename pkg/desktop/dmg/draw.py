"""Draws the pictures make.sh uses: background.png, which moves, and folder.png from folder.svg.

usage: python3 draw.py

Needs rsvg-convert and ffmpeg, so run it only after changing one of them. The background is the leech from the app's icon,
with Applications in its mouth. It's an animated PNG, which Finder plays. Finder also plays GIFs, but not HEIC sequences.
Where it doesn't play, the first frame shows.
"""
import math
import os
import struct
import subprocess
import tempfile
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
WIDTH, HEIGHT = 640, 400
FRAMES, RATE = 36, 12
RED, BONE, MAW = "#dc1f3a", "#fff6ea", "#7d0a1e"
MOUTH = (452, 200)


def tooth(angle, tip):
    x, y = MOUTH
    half, base = 38, 154
    side = y - (base + tip) / 2
    return (f'<path transform="rotate({angle} {x} {y})" d="M{x - half} {y - base}H{x + half}C{x + half} {side} '
            f'{x + half * .62} {y - tip} {x} {y - tip}S{x - half} {side} {x - half} {y - base}Z"/>')


def frame(t):
    """The picture at t, from 0 to 1. Every part of it goes around whole, so the end meets the start."""
    def sway(late):
        return 6 * math.sin(math.tau * t + late)

    bite = .5 - .5 * math.cos(math.tau * t)
    x, y = MOUTH
    body = (f"M-20 {120 + sway(0)}C60 {84 + sway(.6)} 150 {84 + sway(1.2)} 215 {112 + sway(1.8)}S300 120 330 90L340 320"
            f"C300 {288 + sway(1.8)} 250 {286 + sway(1.6)} 190 {296 + sway(1.2)}S50 {306 + sway(.6)} -20 {340 + sway(0)}Z")
    teeth = "".join(tooth(angle, 98 - 13 * bite) for angle in (0, 60, 120, 240, 300))
    # Finder writes the folder's name in black. The bottom tooth is wide and stays still, to hold it.
    teeth += '<path d="M374 352C382 300 384 268 392 250Q398 236 416 236H488Q506 236 512 250C520 268 522 300 530 352Z"/>'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDTH} {HEIGHT}">'
            f'<rect width="{WIDTH}" height="{HEIGHT}" fill="{RED}"/><path fill="{BONE}" d="{body}"/>'
            f'<circle cx="{x}" cy="{y}" r="{178 + 3 * bite}" fill="{BONE}"/>'
            f'<circle cx="{x}" cy="{y}" r="{149 - 2 * bite}" fill="{MAW}"/><g fill="{BONE}">{teeth}</g></svg>')


def with_dots(png, inch):
    """Finder draws a picture as large as its resolution says."""
    out, at = png[:8], 8
    while at < len(png):
        size, kind = struct.unpack(">I4s", png[at:at + 8])
        if kind != b"pHYs":
            out += png[at:at + size + 12]
        if kind == b"IHDR":
            meter = round(inch / .0254)
            dots = b"pHYs" + struct.pack(">IIB", meter, meter, 1)
            out += struct.pack(">I", 9) + dots + struct.pack(">I", zlib.crc32(dots))
        at += size + 12
    return out


def main():
    subprocess.check_call(["rsvg-convert", "-w", "1024", HERE + "/folder.svg", "-o", HERE + "/folder.png"])
    with tempfile.TemporaryDirectory() as tmp:
        for i in range(FRAMES):
            subprocess.run(["rsvg-convert", "-w", str(WIDTH * 2), "-o", f"{tmp}/{i:03}.png"],
                           input=frame(i / FRAMES).encode(), check=True)
        subprocess.check_call([
            "ffmpeg", "-v", "error", "-framerate", str(RATE), "-i", tmp + "/%03d.png", "-vf",
            "split[a][b];[a]palettegen=max_colors=128:stats_mode=full:reserve_transparent=0[p];[b][p]paletteuse=dither=none",
            "-plays", "0", "-pred", "mixed", "-compression_level", "9", "-f", "apng", tmp + "/loop.png"])
        with open(tmp + "/loop.png", "rb") as loop:
            picture = with_dots(loop.read(), 144)
    with open(HERE + "/background.png", "wb") as out:
        out.write(picture)


if __name__ == "__main__":
    main()
