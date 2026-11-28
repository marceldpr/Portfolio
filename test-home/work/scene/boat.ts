import * as THREE from "three";

/**
 * Paper boat fold system.
 *
 * The print (W x H, portrait, H = 1) is cut into regions whose borders lie
 * exactly on the fold lines of the classic boat, each region finely
 * subdivided. Folds are rigid hinge rotations, applied in order:
 *   1. top half folds back behind the bottom half        (hinge y = 0)
 *   2. both top corners fold forward to the centre line  (hinges: diagonals from the top centre)
 *   3. brims fold up, front one forward, back one back    (hinge y = -W/2)
 *   4. the hat is pulled open into the boat: the two stacks separate into a
 *      hull, the ends lift, the apex stays together as the central sail.
 * Stage 0 is exactly the flat print, so the slider sheet can be swapped for
 * this mesh with no visible change.
 */

type Region = {
  tri: [number, number][]; // polygon (triangle) in rest coords
  half: 1 | -1; // 1 = bottom half (front layer), -1 = top half (folded behind)
  kind: "flapR" | "flapL" | "centre" | "brim";
};

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const sat = (t: number) => Math.min(1, Math.max(0, t));
const seg = (s: number, a: number, b: number) => ease(sat((s - a) / (b - a)));

export const FOLD_STAGES = { half: [0, 0.24], corners: [0.24, 0.5], brims: [0.5, 0.68], pull: [0.68, 1] } as const;

export class FoldSheet {
  readonly mesh: THREE.Mesh;
  readonly W: number;
  readonly H = 1;
  private rest: Float32Array;
  info: Int8Array; // per vertex: region kind code
  halfOf: Int8Array;
  private geo: THREE.BufferGeometry;
  private posAttr: THREE.BufferAttribute;
  progress = -1;
  private boatCache: [number, number, number][] = [];
  private hullAttr: THREE.BufferAttribute;
  private sideAttr: THREE.BufferAttribute;
  /** 1 once the hat is opening into a boat (drives the material's side rule) */
  boatRule = 0;

  constructor(aspect: number, material: THREE.Material, subdiv = 36) {
    const W = (this.W = aspect);
    const h = 0.5; // half height
    const c = W / 2;
    const regions: Region[] = [];
    for (const half of [1, -1] as const) {
      // y sign: bottom half uses negative y; top half mirrored
      const s = half === 1 ? -1 : 1;
      regions.push({ half, kind: "flapR", tri: [[0, 0], [c, 0], [c, s * c]] });
      regions.push({ half, kind: "flapL", tri: [[0, 0], [-c, s * c], [-c, 0]] });
      regions.push({ half, kind: "centre", tri: [[0, 0], [c, s * c], [-c, s * c]] });
      regions.push({ half, kind: "brim", tri: [[-c, s * c], [c, s * c], [c, s * h]] });
      regions.push({ half, kind: "brim", tri: [[-c, s * c], [c, s * h], [-c, s * h]] });
    }
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], kinds: number[] = [], halves: number[] = [];
    const kindCode = { flapR: 0, flapL: 1, centre: 2, brim: 3 };
    for (const r of regions) {
      const [A, B, C] = r.tri;
      // orient CCW seen from +z
      const cross = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      const [P1, P2] = cross > 0 ? [B, C] : [C, B];
      const base = pos.length / 3;
      const n = subdiv;
      const id = (i: number, j: number) => base + (i * (2 * n + 3 - i)) / 2 + j; // row i has n+1-i verts
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= n - i; j++) {
          const a = i / n, b = j / n;
          const x = A[0] + (P1[0] - A[0]) * a + (P2[0] - A[0]) * b;
          const y = A[1] + (P1[1] - A[1]) * a + (P2[1] - A[1]) * b;
          pos.push(x, y, 0);
          uv.push((x + c) / W, (h - y) / this.H);
          kinds.push(kindCode[r.kind]);
          halves.push(r.half);
        }
      }
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n - i; j++) {
          idx.push(id(i, j), id(i + 1, j), id(i, j + 1));
          if (j < n - i - 1) idx.push(id(i + 1, j), id(i + 1, j + 1), id(i, j + 1));
        }
      }
    }
    // uv convention matches the VAT sheet: v = 0 at the top edge (the material samples (u, 1 - v))
    this.rest = Float32Array.from(pos);
    this.info = Int8Array.from(kinds);
    this.halfOf = Int8Array.from(halves);
    const geo = (this.geo = new THREE.BufferGeometry());
    this.posAttr = new THREE.BufferAttribute(Float32Array.from(pos), 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("position", this.posAttr);
    geo.setAttribute("uv", new THREE.BufferAttribute(Float32Array.from(uv), 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.9);
    // per-vertex hull / side flags for the finished boat's paper sides
    const nV = pos.length / 3;
    this.hullAttr = new THREE.BufferAttribute(new Float32Array(nV), 1);
    this.sideAttr = new THREE.BufferAttribute(new Float32Array(nV), 1);
    geo.setAttribute("aHull", this.hullAttr);
    geo.setAttribute("aSide", this.sideAttr);
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.setProgress(0);
  }

  /** s in [0,1] across all four stages. */
  setProgress(s: number) {
    if (Math.abs(s - this.progress) < 1e-5) return;
    this.progress = s;
    const W = this.W, c = W / 2;
    const s1 = seg(s, ...FOLD_STAGES.half);
    const s2 = seg(s, ...FOLD_STAGES.corners);
    const s3 = seg(s, ...FOLD_STAGES.brims);
    const s4 = seg(s, ...FOLD_STAGES.pull);
    const e = 0.0028; // paper thickness / layer spacing
    const out = this.posAttr.array as Float32Array;
    const v = new THREE.Vector3();
    const k = new THREE.Vector3();
    const t1 = -Math.PI * s1;
    const cs1 = Math.cos(t1), sn1 = Math.sin(t1);
    for (let i = 0; i < this.rest.length / 3; i++) {
      let x = this.rest[i * 3], y = this.rest[i * 3 + 1], z = 0;
      const kind = this.info[i];
      const half = this.halfOf[i];
      // 1 — top half back
      if (half === -1) {
        const ny = y * cs1 - z * sn1, nz = y * sn1 + z * cs1;
        y = ny; z = nz - e * s1;
      }
      // 2 — corners forward
      if ((kind === 0 || kind === 1) && s2 > 0) {
        const dir = kind === 0 ? 1 : -1;
        k.set(dir, -1, 0).normalize();
        v.set(x, y, z);
        const phi = Math.PI * s2 * dir;
        v.applyAxisAngle(k, phi);
        x = v.x; y = v.y; z = v.z + 2 * e * s2;
      }
      // 3 — brims up
      if (kind === 3 && s3 > 0) {
        const front = half === 1;
        const pivotZ = front ? 0 : -e;
        const th = front ? -Math.PI * s3 : Math.PI * s3;
        const dy = y + c, dz = z - pivotZ;
        const ny = dy * Math.cos(th) - dz * Math.sin(th);
        const nz = dy * Math.sin(th) + dz * Math.cos(th);
        y = ny - c; z = nz + pivotZ + (front ? 4 * e : -2 * e) * s3;
      }
      // 4 — pull the hat open into a boat
      if (s4 > 0) {
        let b = this.boatCache[i];
        if (!b) {
          b = this.boatCache[i] = this.boatPoint(x, y, z);
          const qq = sat((y + c) / c);
          this.hullAttr.setX(i, qq <= 0.41 ? 1 : 0);
          this.sideAttr.setX(i, z > -e * 0.5 ? 1 : -1);
          this.hullAttr.needsUpdate = this.sideAttr.needsUpdate = true;
        }
        x += (b[0] - x) * s4;
        y += (b[1] - y) * s4;
        z += (b[2] - z) * s4;
      }
      out[i * 3] = x; out[i * 3 + 1] = y; out[i * 3 + 2] = z;
    }
    this.posAttr.needsUpdate = true;
    this.geo.computeVertexNormals();
    this.boatRule = s4 > 0 ? 1 : 0;
  }

  /**
   * Final boat, piecewise planar, proportions taken from the reference model:
   * length : height ≈ 2.8, beam ≈ 0.49 of length, flat keel over ~60% of the
   * length, ends rising in straight lines. Each side wall is two planes with a
   * crease from the end of the keel to the middle of the gunwale.
   * Input is a point of the folded hat (apex at y = 0, bottom edge at y = -c,
   * z = layer offset). Brims become the outer hull, the hat's triangle becomes
   * the inner hull and the central sail. Output keeps the keel at y = -c.
   */
  private boatPoint(x: number, y: number, z: number): [number, number, number] {
    const e = 0.0028;
    const side = z > -e * 0.5 ? 1 : -1;
    const S = this.boatBase(x, y, side);
    // Layers are stacked along the surface normal, not along a fixed axis:
    // the end facets of the hull face mostly sideways, and a z-only offset
    // collapses there, so inner and outer sheets interpenetrate.
    // The normal comes from the parametrisation itself (central differences
    // in hat space, wide enough to blend across creases), so it stays
    // continuous over the gunwale fold and flips with the paper, like real
    // stacked layers do.
    const n = this.baseNormal(x, y, side);
    const ref = this.refSign(side);
    const depth = Math.abs(z + e * 0.5); // 0.5e for the innermost sheet, more for outer ones
    // Past the gunwale the paper turns over onto the deck and the sail. There
    // the corner flaps would come out on top and show their white backs
    // inside the boat; in a folded boat they are tucked under, so the stack
    // order is reversed above the gunwale (blended over a narrow band that
    // sits right on the fold, where the crossing cannot be seen).
    const c = this.W / 2;
    const q = sat((y + c) / c);
    const flip = sat((q - 0.41) / 0.025);
    const dEff = depth + (5.2 * e - 2 * depth) * flip;
    const k = 1.7 * dEff * ref;
    return [S[0] + n[0] * k, S[1] + n[1] * k, S[2] + n[2] * k];
  }

  private refCache: Record<string, number> = {};
  private refSign(side: number) {
    const key = String(side);
    if (this.refCache[key] !== undefined) return this.refCache[key];
    const c = this.W / 2;
    const n = this.baseNormal(0, -c + c * 0.2, side);
    // outward of the hull wall points away from the mid-plane
    const sgn = n[2] * side >= 0 ? 1 : -1;
    this.refCache[key] = sgn;
    return sgn;
  }

  private baseNormal(x: number, y: number, side: number): [number, number, number] {
    const h = 0.012;
    const half = this.W / 2;
    // 1) The hull wall's outer edge (aa -> 1, i.e. |x| -> half) is a fan:
    // every height along that edge folds down onto the same bow/stern tip
    // point, so the surface is a literal cone there. A finite difference
    // taken exactly on that edge straddles the apex and swings to a
    // near-random direction from one sample to the next. Sampling the
    // x-difference a hair inboard of the edge keeps it continuous all the
    // way up to the tip, with no extra geometry needed.
    const marginX = 3 * h;
    const xs = Math.max(-half + marginX, Math.min(half - marginX, x));

    // 2) The hull/deck and deck/sail boundaries (qs, qs + dq below — must
    // match boatBase's own constants) are genuine creases: the surface
    // really does change direction there. A symmetric y+h/y-h sample that
    // straddles one blends both sides into an in-between direction that
    // swings wildly from row to row right at the fold, instead of the
    // clean single jump a real paper crease has — and that swing is
    // largest, and most visible, right where the hull wall meets the deck
    // at the bow/stern tip (the two sides differ the most there). Shrink
    // whichever offset would cross a crease so both samples stay on the
    // same side as the point itself.
    const qs = 0.41, dq = 0.13;
    const creaseYs = [qs * half - half, (qs + dq) * half - half];
    let hyPlus = h, hyMinus = h;
    for (const yc of creaseYs) {
      if (y < yc && y + h > yc) hyPlus = Math.min(hyPlus, Math.max(1e-5, yc - y));
      if (y > yc && y - h < yc) hyMinus = Math.min(hyMinus, Math.max(1e-5, y - yc));
    }

    const p1 = this.boatBase(xs + h, y, side), p2 = this.boatBase(xs - h, y, side);
    const p3 = this.boatBase(xs, y + hyPlus, side), p4 = this.boatBase(xs, y - hyMinus, side);
    const ux = p1[0] - p2[0], uy = p1[1] - p2[1], uz = p1[2] - p2[2];
    const vx = p3[0] - p4[0], vy = p3[1] - p4[1], vz = p3[2] - p4[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return [0, 0, side];
    nx /= l; ny /= l; nz /= l;
    return [nx, ny, nz];
  }

  /** the folded surface without layer thickness; keel at y = -c */
  private boatBase(x: number, y: number, side: number): [number, number, number] {
    const c = this.W / 2;
    const e = 0.0028;
    const L = this.W * 1.14; // tip to tip
    const Ht = L * 0.36; // tip height above the keel
    const Bg = L * 0.245; // half beam at the middle of the gunwale
    const Yg0 = Ht * 0.45; // gunwale height at the middle
    const kL = 0.6; // flat keel share of the length
    const Ys0 = Ht * 0.3, Ys1 = Ht * 1.02, Ws = L * 0.22; // sail foot, apex, half foot width
    const qs = 0.41, dq = 0.13; // hull band, deck band (in hat height units)

    const q = sat((y + c) / c);
    const u = Math.max(-1, Math.min(1, x / c));
    const a = Math.abs(u), sg = u < 0 ? -1 : 1;

    // wall of one side, a in [0,1] along the half length, t in [0,1] keel -> gunwale
    const wall = (aa: number, t: number): [number, number, number] => {
      const ad = kL * (1 - t); // crease from keel end to gunwale middle
      const Dx = kL * (L / 2) * (1 - t), Dy = Yg0 * t, Dz = Bg * t;
      if (aa <= ad && ad > 1e-6) {
        const s = aa / ad;
        return [Dx * s, Dy, Dz];
      }
      const s = ad >= 1 ? 0 : (aa - ad) / (1 - ad);
      return [Dx + (L / 2 - Dx) * s, Dy + (Ht - Dy) * s, Dz * (1 - s)];
    };

    let bx: number, by: number, bz: number;
    if (q <= qs) {
      const w = wall(a, q / qs);
      bx = sg * w[0]; by = w[1]; bz = side * w[2];
    } else {
      const hw = Math.max(1e-4, 1 - q); // hat half-width at this height
      const v = Math.max(-1, Math.min(1, u / hw));
      if (q < qs + dq) {
        // inner deck: from the gunwale down and in to the foot of the sail
        const w = wall(a, 1);
        const t = (q - qs) / dq;
        bx = sg * w[0] + (v * Ws - sg * w[0]) * t;
        by = w[1] + (Ys0 - w[1]) * t;
        bz = side * (w[2] + (e * 1.5 - w[2]) * t);
      } else {
        const r = (q - qs - dq) / (1 - qs - dq);
        bx = v * Ws * (1 - r);
        by = Ys0 + (Ys1 - Ys0) * r;
        bz = side * e * 1.5;
      }
    }
    return [bx, by - c, bz];
  }
}
