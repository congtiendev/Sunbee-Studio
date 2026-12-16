"""The subtitles of a code film as frames of a see-through band, for ffmpeg to lay over the picture (export.ts).

Reads one JSON object on stdin: {width, frames, fps, top, height, size, baseline, color, stroke, strokeW, font,
cues: [{startMs, durationMs, text}]} and writes `frames` raw RGBA frames of width x height on stdout: the words that
show at each frame, centred, in the film's own look (PIL, as the film's captions were drawn). Python + Pillow only.
"""
import json
import sys

from PIL import Image, ImageDraw, ImageFont


def rgb(value):
    value = value.lstrip("#")
    return tuple(int(value[i : i + 2], 16) for i in (0, 2, 4))


def lines_of(text, font, limit):
    """the words on one line, or on two evenly filled ones when too wide"""
    out = []
    for row in text.split("\n"):
        words = row.split()
        if font.getlength(row) <= limit or len(words) < 2:
            out.append(row)
            continue
        cut = min(range(1, len(words)), key=lambda i: max(font.getlength(" ".join(words[:i])), font.getlength(" ".join(words[i:]))))
        out += [" ".join(words[:cut]), " ".join(words[cut:])]
    return out


def main():
    sys.stdin.reconfigure(encoding="utf-8")
    job = json.load(sys.stdin)
    width, height, size = job["width"], job["height"], job["size"]
    font = ImageFont.truetype(job["font"], size)
    cues = sorted(job["cues"], key=lambda c: c["startMs"])
    drawn = {}

    def band(showing):
        if showing not in drawn:
            image = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            draw = ImageDraw.Draw(image)
            rows = [row for text in showing for row in lines_of(text, font, width * 0.92)]
            for i, row in enumerate(rows):
                y = job["baseline"] - job["top"] + (i - (len(rows) - 1) / 2) * size * 1.2
                draw.text((width / 2, y), row, font=font, anchor="ms", fill=rgb(job["color"]) + (255,),
                          stroke_width=job["strokeW"], stroke_fill=rgb(job["stroke"]) + (255,))
            drawn[showing] = image.tobytes()
        return drawn[showing]

    out = sys.stdout.buffer
    for frame in range(job["frames"]):
        ms = frame * 1000 / job["fps"]
        out.write(band(tuple(c["text"] for c in cues if c["startMs"] <= ms < c["startMs"] + c["durationMs"])))
    out.flush()


main()
