"""Inspect the source or regenerate the poster and feathered WebP head poses."""

import argparse
from collections import Counter
import json
from pathlib import Path
from statistics import median
import subprocess

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "assets/source/character/jaguar-head-original.mp4"
OUTPUT = ROOT / "public/assets/character"
CONFIG = json.loads(Path(__file__).with_name("character-calibration.json").read_text())
WIDTH, HEIGHT, FPS = (CONFIG[key] for key in ("width", "height", "fps"))


def run(*args, data=None):
    return subprocess.run(args, input=data, stdout=subprocess.PIPE, check=True).stdout


def decode(source):
    return run("ffmpeg", "-v", "error", "-i", str(source), "-map", "0:v:0", "-an",
               "-vf", "scale=in_color_matrix=bt709:out_range=pc", "-pix_fmt", "rgb24",
               "-f", "rawvideo", "pipe:1")


def pixel(video, n, x, y):
    offset = (n * WIDTH * HEIGHT + y * WIDTH + x) * 3
    return video[offset:offset + 3]


def inspect(source, video):
    metadata = json.loads(run("ffprobe", "-v", "error", "-show_streams", "-show_format",
                              "-of", "json", str(source)))
    keyframes = run("ffprobe", "-v", "error", "-select_streams", "v:0", "-skip_frame",
                    "nokey", "-show_entries", "frame=best_effort_timestamp_time",
                    "-of", "csv=p=0", str(source)).decode().split()
    print(json.dumps({"metadata": metadata, "keyframes": keyframes}, indent=2))
    rectangles = {
        "left": (365, 18, 447, 700), "right": (840, 18, 918, 700),
        "top": (380, 4, 900, 23), "bottom-left": (380, 685, 480, 710),
        "bottom-right": (815, 685, 915, 710),
    }
    count = len(video) // (WIDTH * HEIGHT * 3)
    for edge, (l, t, r, b) in rectangles.items():
        groups = [[tuple(pixel(video, n, x, y)) for y in range(t, b, 6)
                   for x in range(l, r, 6)] for n in range(0, count, 6)]
        samples = [rgb for group in groups for rgb in group]
        center = tuple(int(median(c)) for c in zip(*samples))
        variation = [(int(min(c)), int(max(c))) for c in zip(*[
            [median(c) for c in zip(*group)] for group in groups
        ])]
        print(edge, "median", center, "mode", Counter(samples).most_common(1), "range", variation)

    neutral = next(n for n, direction in CONFIG["poses"] if direction == 0)
    pose_list = [CONFIG["poses"][0][0], CONFIG["poses"][-1][0]]
    for n in pose_list:
        for label, (l, t, r, b) in {
            "body": (503, 283, 783, 719), "background": (380, 39, 452, 719)
        }.items():
            diffs = [abs(a - b) for y in range(t, b, 4) for x in range(l, r, 4)
                     for a, b in zip(pixel(video, n, x, y), pixel(video, neutral, x, y))]
            mean = sum(diffs) / len(diffs)
            print(f"Frame {n} vs {neutral}, {label}: mean channel delta {mean:.2f}/255")


def crop(video, n, rect):
    x, y, w, h = rect
    start = (n * WIDTH * HEIGHT + y * WIDTH + x) * 3
    return b"".join(video[start + row * WIDTH * 3:start + row * WIDTH * 3 + w * 3]
                    for row in range(h))


def feather(progress):
    x = max(0, min(1, progress))
    return x * x * (3 - 2 * x)


def opacity(w, h):
    return bytes(round(255 * feather(min(x, w - 1 - x) / 24)
                       * feather(y / 17) * feather((h - 1 - y) / 54))
                 for y in range(h) for x in range(w))


def webp(destination, raw, w, h, alpha=False, resize=None, quality=90):
    fmt = "rgba" if alpha else "rgb24"
    filters = ["-vf", f"scale={resize[0]}:{resize[1]}:flags=lanczos"] if resize else []
    run("ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", fmt,
        "-s", f"{w}x{h}", "-i", "pipe:0", *filters, "-frames:v", "1",
        "-c:v", "libwebp", "-quality", str(quality), "-compression_level", "6",
        str(destination), data=raw)


def generate(video):
    poses = CONFIG["poses"]
    first, last = poses[0][0], poses[-1][0]
    neutral = next(n for n, direction in poses if direction == 0)
    if last >= len(video) // (WIDTH * HEIGHT * 3):
        raise ValueError("The source is shorter than the calibrated frame range.")
    (OUTPUT / "frames").mkdir(parents=True, exist_ok=True)
    px, py, pw, ph = CONFIG["poster"]
    rx, ry, rw, rh = CONFIG["patch"]
    hx, hy = CONFIG["anchor"]
    webp(OUTPUT / "poster.webp", crop(video, neutral, (px, py, pw, ph)), pw, ph, quality=93)
    detail = (434, 10, 425, 425)
    webp(OUTPUT / "perspective.webp", crop(video, last, detail), 425, 425, quality=88)

    alpha = opacity(rw, rh)
    entries = []
    for n in range(first, last + 1):
        a, b = next((a, b) for a, b in zip(poses, poses[1:]) if a[0] <= n <= b[0])
        direction = a[1] + (b[1] - a[1]) * ((n - a[0]) / (b[0] - a[0]))
        src = None
        if n != neutral:
            rgb = crop(video, n, (rx, ry, rw, rh))
            rgba = bytearray(rw * rh * 4)
            for channel in range(3):
                rgba[channel::4] = rgb[channel::3]
            rgba[3::4] = alpha
            src = f"frames/head-{n:02d}.webp"
            webp(OUTPUT / src, rgba, rw, rh, alpha=True, resize=CONFIG["patchOutput"])
        entries.append({"src": src, "sourceFrame": n, "sourceTime": round(n / FPS, 6),
                        "direction": round(direction, 5)})

    manifest = {
        "version": 1, "width": pw, "height": ph, "fps": FPS,
        "backgroundColor": CONFIG["background"],
        "anchor": {"x": (hx - px) / pw, "y": (hy - py) / ph},
        "patch": {"x": rx - px, "y": ry - py, "width": rw, "height": rh,
                  "decodedWidth": CONFIG["patchOutput"][0], "decodedHeight": CONFIG["patchOutput"][1]},
        "frames": entries,
    }
    (OUTPUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    active = {entry["src"] for entry in entries}
    for path in (OUTPUT / "frames").glob("head-*.webp"):
        if f"frames/{path.name}" not in active:
            path.unlink()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument("--inspect", action="store_true")
    args = parser.parse_args()
    video = decode(args.source)
    if args.inspect:
        inspect(args.source, video)
    else:
        generate(video)
