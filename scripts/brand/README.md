# Brand assets

The publication uses the Lawgistics family lockup from the Lawgistics OS brand sheet:
the L built from five blocks (each block a part of the system; the light one is the matter
in front of you), "Lawgistics" in Plus Jakarta Sans ExtraBold, and the descriptor
("Malaysia") in Plus Jakarta Sans Regular, grey on light grounds and mint on dark ones.

| File in `public/img/brand/` | Use |
| --- | --- |
| `lockup-light.svg`, `lockup-dark.svg` | Masthead and footer; dark grounds |
| `lockup-short-light.svg`, `lockup-short-dark.svg` | "Lawgistics" without the descriptor: carousel slides, editorial workspace |
| `mark-light.svg`, `mark-dark.svg` | The mark on its own |
| `apple-touch-icon.png` | Home-screen icon (mark on white) |
| `../favicon.svg` | Browser tab icon |
| `../og-default.png` | Social preview image |

The wordmark is set as outlines, so no extra font is loaded. To rebuild after a change:

```bash
pip install fonttools brotli uharfbuzz
python3 scripts/brand/build_logo.py   # SVGs
node scripts/brand/raster.cjs         # PNG icon and social image
```

`mark.py` holds the geometry and colours of the mark. Plus Jakarta Sans is under the SIL Open
Font License (`fonts/OFL-PlusJakartaSans.txt`).
