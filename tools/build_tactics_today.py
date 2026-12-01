#!/usr/bin/env python3
"""Build site/data/tactics-today.json, the small slice of site/data/tactics.json that Today loads (roadmap #400, 1 Dec 2026).

Today shows five puzzles near your rating, so a first visit doesn't need the whole set (2.9 MB, 720 KB gzipped). The
slice holds up to PER_BAND puzzles from every 100-point rating band, spread evenly through the band in id order, each
exactly as it is in tactics.json plus "n", its 1-based place there (the "Puzzle n" title Today and Tactics show). Ids
are unchanged, so progress is the same. Today falls back to the whole set when the slice can't make the day's plan
(js/today.js), and Tactics always loads the whole set.

  python3 tools/build_tactics_today.py [site/data/tactics.json] [site/data/tactics-today.json]

Run it after every change to tactics.json (tools/pick_puzzles.py and tools/tag_openings.py call it); the unit tests
check the slice matches a fresh build.
"""
import json, os, sys

PER_BAND = 30
HERE = os.path.dirname(os.path.abspath(__file__))
FULL = os.path.join(HERE, '..', 'site', 'data', 'tactics.json')
SLICE = os.path.join(HERE, '..', 'site', 'data', 'tactics-today.json')


def build(lib, per_band=PER_BAND):
    bands = {}
    for i, z in enumerate(lib):
        bands.setdefault((z.get('rating') or 1500) // 100, []).append((z['id'], i))
    keep = []
    for b in sorted(bands):
        rows = sorted(bands[b])
        step = max(1, len(rows) / per_band)
        keep.extend(rows[int(k * step)][1] for k in range(min(per_band, len(rows))))
    return [dict(lib[i], n=i + 1) for i in sorted(keep)]


def main(src=FULL, dst=SLICE):
    out = build(json.load(open(src)))
    with open(dst, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    print(f'{len(out)} puzzles -> {dst}')


if __name__ == '__main__':
    main(*sys.argv[1:3])
