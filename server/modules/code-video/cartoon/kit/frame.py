"""The film's frame, read once: KIT_FRAME="1080x1920" (width x height) draws a vertical film; the default is 1920x1080.
Every module takes its canvas from here, so one scene file draws in whatever shape the video asks for."""
import os

_raw = os.environ.get('KIT_FRAME', '1920x1080').lower().split('x')
FW, FH = int(_raw[0]), int(_raw[1])
CX, CY = FW / 2, FH / 2
PORTRAIT = FH > FW
# "" for the original 1920x1080 (its cached drawings keep their names), else the shape: drawings of another shape never mix
TAG = '' if (FW, FH) == (1920, 1080) else f'{FW}x{FH}'
