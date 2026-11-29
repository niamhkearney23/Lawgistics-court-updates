import math, sys, json
# Isometric L of five cubes: three stacked, two running forward along x. The last is the light "matter" block.
C30, S30 = math.cos(math.pi/6), 0.5
def proj(x, y, z, s):
    return ((x - y) * C30 * s, (x + y) * S30 * s - z * s)
PALETTES = {
  'colour': {'blk': ('#b9d6d0', '#2f7a72', '#14403c'), 'lit': ('#eaf6f3', '#8fd6cc', '#5fb3a8')},
  'dark':   {'blk': ('#ffffff', '#d5e6e2', '#a9cbc5'), 'lit': ('#eaf6f3', '#8fd6cc', '#5fb3a8')},
  'mono':   {'blk': ('#d8d7d2', '#45443f', '#121212'), 'lit': ('#ffffff', '#c9c8c2', '#8f8e88')},
}
def mark(pal='colour', s=100, g=0.12, stroke=None):
    P = PALETTES[pal]
    cubes = [((0,0,0),'blk'), ((0,0,1),'blk'), ((0,0,2),'blk'), ((1,0,0),'blk'), ((2,0,0),'lit')]
    step = 1 + g
    polys = []
    for (cx, cy, cz), kind in sorted(cubes, key=lambda c: (sum(c[0]), c[0][2])):
        x0, y0, z0 = cx*step, cy*step, cz*step
        top, left, right = P[kind]
        # top face z=z0+1
        t = [(x0,y0,z0+1),(x0+1,y0,z0+1),(x0+1,y0+1,z0+1),(x0,y0+1,z0+1)]
        # +y face (faces down-left): y=y0+1
        l = [(x0,y0+1,z0),(x0+1,y0+1,z0),(x0+1,y0+1,z0+1),(x0,y0+1,z0+1)]
        # +x face (faces down-right): x=x0+1
        r = [(x0+1,y0,z0),(x0+1,y0+1,z0),(x0+1,y0+1,z0+1),(x0+1,y0,z0+1)]
        for face, col in ((t, top), (l, left), (r, right)):
            polys.append(([proj(*p, s) for p in face], col))
    xs = [p[0] for f, _ in polys for p in f]; ys = [p[1] for f, _ in polys for p in f]
    minx, miny = min(xs), min(ys); w, h = max(xs) - minx, max(ys) - miny
    out = []
    for f, col in polys:
        d = 'M' + 'L'.join(f'{p[0]-minx:.2f},{p[1]-miny:.2f}' for p in f) + 'Z'
        out.append(f'<path d="{d}" fill="{col}"/>')
    return w, h, ''.join(out)
if __name__ == '__main__':
    pal = sys.argv[1] if len(sys.argv) > 1 else 'colour'
    w, h, body = mark(pal)
    print(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.2f} {h:.2f}">{body}</svg>')
