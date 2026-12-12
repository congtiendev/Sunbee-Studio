"""Vietnamese fonts for the painter. Its own fonts are looked up on the system (Helvetica, Comic Sans…) and most lack
Vietnamese letters: a missing letter is drawn as an empty box. Sunbee gives every text style a font that writes every
Vietnamese letter (checked with `writesVietnamese` on the Node side). The files are passed in by `paint.ts`, never
written here.
"""
import os


def install(module, fonts: dict) -> None:
    """Point each text style of a painter module (and of `core`, which every module reads) at a Vietnamese font.

    fonts: style -> font file, e.g. {'comic': '.../Bangers-Regular.ttf', 'vi_sign': ..., 'vi_note': ...}. Styles the
    module does not know yet (vi_sign, vi_note) are added, so a script can write `font='vi_sign'`.
    """
    import core

    if getattr(module, '__name__', '') == 'pixelart':
        # A bitmap font, no font files: its letters with Vietnamese marks are Sunbee's own (sunbee_pixel_font.py).
        import sunbee_pixel_font
        sunbee_pixel_font.install(module)
    for style, path in fonts.items():
        if not path or not os.path.exists(path):
            raise FileNotFoundError(f'font for {style!r} not found: {path}')
        # core.latin_font() reads $INKPAINT_FONT_<STYLE> first.
        os.environ['INKPAINT_FONT_' + style.upper()] = path
        for mod in (module, core):
            candidates = getattr(mod, '_FONT_CANDIDATES', None)
            if isinstance(candidates, dict):
                candidates[style] = [(path, 0)]
    # Fonts already looked up are looked up again.
    for mod in (module, core):
        for cache in ('_PATHS', '_FONTS', '_HAS'):
            table = getattr(mod, cache, None)
            if isinstance(table, dict):
                table.clear()
