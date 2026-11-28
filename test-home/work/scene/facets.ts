/**
 * Crease network over the sheet's UV square, used to quantise shading normals.
 *
 * Paper is developable: it cannot take the double curvature a cloth-like
 * Vellum sim produces in its early frames. Unfolded crumpled paper shows
 * long, straight creases crossing each other. So the network here is a
 * random arrangement of full-length lines: every cell is a convex plane
 * bounded by long straight creases, small where many creases cross and
 * large elsewhere. Each cell later gets one normal per frame, averaged
 * from the real VAT geometry under it.
 */
export type FacetMap = {
  count: number;
  w: number;
  h: number;
  ids: Uint16Array; // facet id per texel, row 0 = v 0
  idAt: (u: number, v: number) => number;
};

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildFacets(sheetW: number, sheetH: number, seed: number, lines: number, w = 384, h = 512): FacetMap {
  const r = rng(seed);
  // lines in sheet space: point + unit normal; angles uniform so no grid direction
  const L: { px: number; py: number; nx: number; ny: number }[] = [];
  for (let i = 0; i < lines; i++) {
    const a = r() * Math.PI;
    const px = (0.08 + 0.84 * r()) * sheetW, py = (0.08 + 0.84 * r()) * sheetH;
    L.push({ px, py, nx: Math.cos(a), ny: Math.sin(a) });
  }
  const keyOf = (x: number, y: number) => {
    let k = "";
    let bits = 0, n = 0;
    for (const l of L) {
      bits = (bits << 1) | ((x - l.px) * l.nx + (y - l.py) * l.ny > 0 ? 1 : 0);
      if (++n === 30) { k += bits.toString(36) + "."; bits = 0; n = 0; }
    }
    return k + bits.toString(36);
  };
  const map = new Map<string, number>();
  const ids = new Uint16Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = keyOf(((x + 0.5) / w) * sheetW, ((y + 0.5) / h) * sheetH);
      let id = map.get(k);
      if (id === undefined) { id = map.size; map.set(k, id); }
      ids[y * w + x] = id;
    }
  }
  const idAt = (u: number, v: number) => {
    const x = Math.min(w - 1, Math.max(0, Math.floor(u * w)));
    const y = Math.min(h - 1, Math.max(0, Math.floor(v * h)));
    return ids[y * w + x];
  };
  return { count: map.size, w, h, ids, idAt };
}
