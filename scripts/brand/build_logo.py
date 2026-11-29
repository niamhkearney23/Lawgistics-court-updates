"""
Build the Lawgistics brand assets for this publication from the family brand sheet:
the L of five blocks (three stacked, two running forward; the light block is "the matter
in front of you"), "Lawgistics" in Plus Jakarta Sans ExtraBold and the descriptor in
Plus Jakarta Sans Regular, set as outlines so no font has to load.

Usage: python3 scripts/brand/build_logo.py   (needs: pip install fonttools brotli uharfbuzz)
Writes SVGs to public/img/brand/. Raster icons and the social image are made by
scripts/brand/raster.cjs with the preinstalled Playwright.
"""
import os
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from mark import mark

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'public', 'img', 'brand')
FONTS = {w: os.path.join(HERE, 'fonts', f'PlusJakartaSans-{w}.woff2') for w in (800, 400)}

INK, GREY = '#121212', '#8a8e8d'
COLOURS = {
    'light': {'mark': 'colour', 'word': INK, 'desc': GREY},
    'dark': {'mark': 'dark', 'word': '#ffffff', 'desc': '#8fd6cc'},
}


class Face:
    def __init__(self, path):
        self.tt = TTFont(path)
        data = open(path, 'rb').read()
        # HarfBuzz reads the font through fontTools' decompressed bytes
        import io
        buf = io.BytesIO()
        self.tt.flavor = None
        self.tt.save(buf)
        self.blob = hb.Blob(buf.getvalue())
        self.face = hb.Face(self.blob)
        self.font = hb.Font(self.face)
        self.upem = self.tt['head'].unitsPerEm
        self.cap = self.tt['OS/2'].sCapHeight
        self.glyphs = self.tt.getGlyphSet()
        self.order = self.tt.getGlyphOrder()

    def path(self, text, size, x, baseline, tracking=0.0):
        """Return (svg path d, advance) for text at size px, starting at x on baseline."""
        buf = hb.Buffer()
        buf.add_str(text)
        buf.guess_segment_properties()
        hb.shape(self.font, buf, {'kern': True, 'liga': True})
        k = size / self.upem
        pen = SVGPathPen(self.glyphs)
        cx = 0
        for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
            name = self.order[info.codepoint]
            t = TransformPen(pen, (k, 0, 0, -k, x + (cx + pos.x_offset) * k, baseline - pos.y_offset * k))
            self.glyphs[name].draw(t)
            cx += pos.x_advance + tracking * self.upem
        return pen.getCommands(), cx * k


def lockup(variant, descriptor='Malaysia'):
    """The mark, then Lawgistics, then the descriptor in the lighter weight. descriptor=None gives the short lockup."""
    c = COLOURS[variant]
    bold, regular = Face(FONTS[800]), Face(FONTS[400])
    size = 100.0
    cap = bold.cap / bold.upem * size
    mw, mh, mbody = mark(c['mark'], s=100)
    scale = (cap * 1.95) / mh                      # mark about twice the cap height, as on the sheet
    mark_w, mark_h = mw * scale, mh * scale
    gap = cap * 0.72
    x = mark_w + gap
    centre = mark_h / 2
    baseline = centre + cap / 2                     # caps centred on the mark
    d1, adv1 = bold.path('Lawgistics', size, x, baseline, tracking=-0.02)
    space = size * 0.24
    if descriptor:
        d2, adv2 = regular.path(descriptor, size, x + adv1 + space, baseline, tracking=-0.01)
        width = x + adv1 + space + adv2
    else:
        d2, width = '', x + adv1
    # descender of the g sits below the mark's foot on purpose; widen the box to hold it
    desc = 0.24 * size
    height = max(mark_h, baseline + desc)
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width:.1f} {height:.1f}" role="img" aria-label="Lawgistics{" " + descriptor if descriptor else ""}">'
           f'<g transform="scale({scale:.5f})">{mbody}</g>'
           f'<path fill="{c["word"]}" d="{d1}"/>' + (f'<path fill="{c["desc"]}" d="{d2}"/>' if d2 else '') + '</svg>')
    return svg


def mark_svg(variant, pad=0.0):
    w, h, body = mark(COLOURS[variant]['mark'], s=100)
    p = pad * max(w, h)
    side = max(w, h) + 2 * p
    ox, oy = (side - w) / 2, (side - h) / 2
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {side:.1f} {side:.1f}"><g transform="translate({ox:.1f} {oy:.1f})">{body}</g></svg>'


def tidy(svg):
    """Round coordinates to one decimal place: the files stay small and look the same."""
    import re
    return re.sub(r'(-?\d+\.\d{2,})', lambda m: f'{float(m.group(1)):.1f}', svg)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for v in COLOURS:
        open(os.path.join(OUT, f'lockup-{v}.svg'), 'w').write(tidy(lockup(v)))
        open(os.path.join(OUT, f'lockup-short-{v}.svg'), 'w').write(tidy(lockup(v, None)))
        open(os.path.join(OUT, f'mark-{v}.svg'), 'w').write(mark_svg(v))
    # the browser tab icon keeps its existing address
    open(os.path.join(OUT, '..', 'favicon.svg'), 'w').write(tidy(mark_svg('light', pad=0.06)))
    print('written to', os.path.normpath(OUT))
