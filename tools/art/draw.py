#!/usr/bin/env python3
"""Turns the short drawing notes in creatures.txt and items.txt into src/app/art.svg.

Each line is `id: part | part | ...` on a 96 by 72 canvas. A part is a letter, then points "x,y".
A point ending in ! is a sharp corner, other points are rounded.
  f closed shape          = half a shape (left side, top to bottom), mirrored
  s3 line, 3 wide         o circle: x,y,r or x,y,rx,ry        r straight-edged shape
  x c e k                 the same as f s o r, cut out of the drawing (c3 = line 3 wide)
  #  half a shape, mirrored, cut out
  F S O X C E R K         the same, drawn twice: once as written and once mirrored
  @id scale dx dy         another drawing inside this one (negative scale flips it)
"""
import re, sys, json
from pathlib import Path
here = Path(__file__).parent
INK, CUT = "currentColor", "var(--cut)"
n = lambda v: f"{v:.1f}".rstrip("0").rstrip(".").replace("-0.", "-.") if v else "0"

def points(s):
    return [(float(a), float(b), bool(c)) for a, b, c in re.findall(r"(-?[\d.]+),(-?[\d.]+)(!?)", s)]

def path(p, closed):
    k, d = len(p), f"M{n(p[0][0])} {n(p[0][1])}"
    def tan(i):
        if p[i][2] or (not closed and i in (0, k - 1)): return 0, 0
        a, b = p[(i - 1) % k], p[(i + 1) % k]; return (b[0] - a[0]) / 6, (b[1] - a[1]) / 6
    for i in range(k if closed else k - 1):
        a, b, ta, tb = p[i], p[(i + 1) % k], tan(i), tan((i + 1) % k)
        if ta == tb == (0, 0): d += f"L{n(b[0])} {n(b[1])}"; continue
        # Keep handles short next to a much nearer neighbour, so curves do not loop.
        L = ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) ** .5
        lim = lambda t: [v * min(1, .42 * L / max(1e-6, (t[0] ** 2 + t[1] ** 2) ** .5)) for v in t]
        ta, tb = lim(ta), lim(tb)
        d += f"C{n(a[0]+ta[0])} {n(a[1]+ta[1])} {n(b[0]-tb[0])} {n(b[1]-tb[1])} {n(b[0])} {n(b[1])}"
    return d + ("z" if closed else "")

def part(s, all_, me):
    op, body = s[0], s[1:].strip()
    if op == "@":
        i, *r = body.split(); z, x, y = [float(v) for v in r] if r else (1, 0, 0)
        return f'<g transform="translate({n(x)} {n(y)}) scale({n(z)} {n(abs(z))})">{drawing(i, all_)}</g>' if r else drawing(i, all_)
    twice = op in "FSOXCERK"; low = op.lower(); ink = low in "f=sor"
    col = INK if ink else CUT
    if low in "sc":
        w, rest = body.split(" ", 1); p = points(rest); sets = [p] + ([[(96 - x, y, c) for x, y, c in p]] if twice else [])
        return f'<path d="{"".join(path(q, False) for q in sets)}" fill="none" stroke="{col}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>'
    fill = "" if ink else f' fill="{CUT}"'
    if low in "oe":
        v = [float(t) for t in body.split(",")]; x, y, a = v[:3]; b = v[3] if len(v) > 3 else a
        return "".join(f'<ellipse cx="{n(c)}" cy="{n(y)}" rx="{n(a)}" ry="{n(b)}"{fill}/>' for c in ([x, 96 - x] if twice else [x]))
    p = points(body)
    if low in "rk": p = [(x, y, True) for x, y, _ in p]
    if op in "=#": p = p + [(96 - x, y, c) for x, y, c in reversed(p) if x != 48]; fill = "" if op == "=" else f' fill="{CUT}"'
    sets = [p] + ([[(96 - x, y, c) for x, y, c in p]] if twice else [])
    return f'<path d="{"".join(path(q, True) for q in sets)}"{fill}/>'

def drawing(i, all_):
    try: return "".join(part(s.strip(), all_, i) for s in all_[i].split("|") if s.strip())
    except Exception as e: raise SystemExit(f"{i}: {e!r}")

def load():
    out = {}
    for f in ("creatures.txt", "items.txt"):
        if (here / f).exists():
            for line in (here / f).read_text().splitlines():
                if line.strip() and not line.startswith("//"):
                    i, d = line.split(":", 1)
                    if i in out: raise SystemExit(f"{i} is drawn twice")
                    out[i.strip()] = d
    return out

def symbols():
    a = load(); return "".join(f'<symbol id="a-{i}" viewBox="0 0 96 72">{drawing(i, a)}</symbol>\n' for i in a if not i.startswith("_"))

if __name__ == "__main__":
    s = symbols(); print(len(s), "bytes", s.count("<symbol"), "drawings")
