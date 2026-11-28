/**
 * VAT decoding for the Houdini Vellum crumple from
 * item-develop/paper-crumple-demo (MIT, © 2026 nagasawa / ITEM Inc.).
 *
 * Decoding rules (row order, frame order, mirrored X displacement, dummy bbox
 * triangles, static-frame trimming) follow src/paper-vat.js of that repo.
 *
 * What is different here:
 *  - every frame is re-centred on its own centroid, so the sheet folds around
 *    itself instead of falling to the simulation floor;
 *  - the sim's XZ plane is turned to face the camera (+Z) with the image upright;
 *  - normals are crease-aware (faces only blend across edges flatter than
 *    CREASE_DEG), so sharp folds stay sharp while gentle areas stay smooth;
 *  - all frames live in GPU textures; one shared geometry serves every sheet
 *    and the vertex shader picks the frame from a per-sheet uniform.
 */
import * as THREE from "three";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { EXRLoader } from "three/addons/loaders/EXRLoader.js";
import { buildFacets } from "./facets";
import { fetchBuffer, VAT_MESH, VAT_POS } from "../lib/assets";

const RAW_FRAMES = 50;
const CREASE_DEG = 38;
const TEX_W = 2048;

export type VATAsset = {
  geometry: THREE.BufferGeometry;
  posTex: THREE.DataTexture;
  nrmTex: THREE.DataTexture;
  frames: number;
  points: number;
  corners: number;
  /** flat sheet size in world units (width, height) */
  flat: { w: number; h: number };
  /** per-frame radius (90th pct distance from centre) — 0 = flat sheet */
  radius: Float32Array;
  facetMap: THREE.DataTexture;
  facetNrm: THREE.DataTexture;
  facetCount: number;
  fineCount: number;
  /** frame index from 0..1 crumple progress, remapped to perceived crumple */
  frameFor: (crumple: number) => number;
};

export async function loadVAT(onProgress?: (p: number) => void, opts: { crease?: number; seed?: number } = {}): Promise<VATAsset> {
  let pf = 0, pe = 0;
  const report = () => onProgress?.((pf + pe) / 2);
  const [fbxBuf, exrBuf] = await Promise.all([
    fetchBuffer(VAT_MESH, (p) => { pf = p; report(); }),
    fetchBuffer(VAT_POS, (p) => { pe = p; report(); }),
  ]);
  const fbx = new FBXLoader().parse(fbxBuf, "");
  const exrLoader = new EXRLoader();
  exrLoader.setDataType(THREE.FloatType);
  const exr = exrLoader.parse(exrBuf);

  let mesh: THREE.Mesh | null = null;
  fbx.traverse((c) => { if (!mesh && (c as THREE.Mesh).isMesh) mesh = c as THREE.Mesh; });
  if (!mesh) throw new Error("No mesh in FBX");
  const g = (mesh as THREE.Mesh).geometry as THREE.BufferGeometry;
  const posA = g.getAttribute("position") as THREE.BufferAttribute;
  const uvA = g.getAttribute("uv") as THREE.BufferAttribute;
  const vatA = (g.getAttribute("uv2") || g.getAttribute("uv1")) as THREE.BufferAttribute;
  const vCount = posA.count;

  if (!exr.width || !exr.height) throw new Error("Empty EXR");
  const data = exr.data as Float32Array;
  const tw = exr.width, th = exr.height;
  const ch = data.length / (tw * th);

  // ---- valid triangles (drop the dummy bbox triangles with vatUv == 0,0)
  const isDummy = (v: number) => vatA.getX(v) === 0 && vatA.getY(v) === 0;
  const tris: number[] = [];
  for (let i = 0; i < vCount; i += 3) {
    if (isDummy(i) || isDummy(i + 1) || isDummy(i + 2)) continue;
    tris.push(i, i + 1, i + 2);
  }

  // ---- point ids
  let pointCount = 0;
  const pid = new Int32Array(vCount);
  for (let v = 0; v < vCount; v++) {
    if (isDummy(v)) { pid[v] = 0; continue; }
    const col = Math.floor(vatA.getX(v) * tw);
    const row = Math.floor((1 - vatA.getY(v)) * th);
    pid[v] = row * tw + col;
    pointCount = Math.max(pointCount, pid[v] + 1);
  }
  const rowsPerFrame = Math.ceil(pointCount / tw);
  const totalRows = RAW_FRAMES * rowsPerFrame;

  // rest position per point
  const rest = new Float32Array(pointCount * 3);
  for (let v = 0; v < vCount; v++) {
    if (isDummy(v)) continue;
    const p = pid[v] * 3;
    rest[p] = posA.getX(v); rest[p + 1] = posA.getY(v); rest[p + 2] = posA.getZ(v);
  }

  // ---- decode per point per frame
  const raw = new Float32Array(pointCount * 3 * RAW_FRAMES);
  for (let f = 0; f < RAW_FRAMES; f++) {
    for (let p = 0; p < pointCount; p++) {
      const col = p % tw;
      const blockRow = Math.floor(p / tw);
      const row = totalRows - 1 - (f * rowsPerFrame + blockRow);
      const px = (row * tw + col) * ch;
      const o = (f * pointCount + p) * 3;
      raw[o] = rest[p * 3] - data[px];
      raw[o + 1] = rest[p * 3 + 1] + data[px + 1];
      raw[o + 2] = rest[p * 3 + 2] + data[px + 2];
    }
  }

  // ---- trim static frames (same rule as the reference loader)
  const stride = pointCount * 3;
  const deltas: number[] = [];
  for (let f = 0; f < RAW_FRAMES - 1; f++) {
    let m = 0;
    for (let i = 0; i < stride; i++) {
      const d = Math.abs(raw[f * stride + i] - raw[(f + 1) * stride + i]);
      if (d > m) m = d;
    }
    deltas.push(m);
  }
  let first = deltas.findIndex((d) => d > 1e-4);
  if (first < 0) first = 0;
  let last = deltas.length - 1;
  while (last >= 0 && deltas[last] <= 1e-4) last--;
  const frames = last + 2 - first;

  // ---- re-centre each frame, rotate sim XZ plane to face +Z
  // sim: sheet on XZ, normal +Y. world: x = simX, y = -simZ, z = simY
  const pos = new Float32Array(pointCount * 3 * frames);
  const used = new Uint8Array(pointCount);
  for (const v of tris) used[pid[v]] = 1;
  for (let f = 0; f < frames; f++) {
    const src = (first + f) * stride;
    let cx = 0, cy = 0, cz = 0, n = 0;
    for (let p = 0; p < pointCount; p++) {
      if (!used[p]) continue;
      cx += raw[src + p * 3]; cy += raw[src + p * 3 + 1]; cz += raw[src + p * 3 + 2]; n++;
    }
    cx /= n; cy /= n; cz /= n;
    for (let p = 0; p < pointCount; p++) {
      const s = src + p * 3, d = (f * pointCount + p) * 3;
      const x = raw[s] - cx, y = raw[s + 1] - cy, z = raw[s + 2] - cz;
      pos[d] = x; pos[d + 1] = -z; pos[d + 2] = y;
    }
  }

  // flat size from frame 0
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let p = 0; p < pointCount; p++) {
    if (!used[p]) continue;
    minX = Math.min(minX, pos[p * 3]); maxX = Math.max(maxX, pos[p * 3]);
    minY = Math.min(minY, pos[p * 3 + 1]); maxY = Math.max(maxY, pos[p * 3 + 1]);
  }
  // force frame 0 perfectly flat (z = 0) — the centre print must have no waves
  for (let p = 0; p < pointCount; p++) pos[p * 3 + 2] = 0;

  // per-frame radius
  const radius = new Float32Array(frames);
  const tmp: number[] = [];
  for (let f = 0; f < frames; f++) {
    tmp.length = 0;
    for (let p = 0; p < pointCount; p++) {
      if (!used[p]) continue;
      const d = (f * pointCount + p) * 3;
      tmp.push(Math.hypot(pos[d], pos[d + 1], pos[d + 2]));
    }
    tmp.sort((a, b) => a - b);
    radius[f] = tmp[Math.floor(tmp.length * 0.9)];
  }

  // ---- crease-aware normals per corner per frame
  const triCount = tris.length / 3;
  const corners = tris.length;
  // adjacency point -> triangles
  const adjStart = new Int32Array(pointCount + 1);
  for (const v of tris) adjStart[pid[v] + 1]++;
  for (let p = 0; p < pointCount; p++) adjStart[p + 1] += adjStart[p];
  const adj = new Int32Array(corners);
  const fill = adjStart.slice(0, pointCount);
  for (let c = 0; c < corners; c++) adj[fill[pid[tris[c]]]++] = (c / 3) | 0;

  // two facet scales: coarse planes for a partly crumpled print, fine ones for the tight ball
  const fine = buildFacets(maxX - minX, maxY - minY, opts.seed ?? 11, 34);
  const coarse = buildFacets(maxX - minX, maxY - minY, (opts.seed ?? 11) + 5, 15);
  const facetTotal = fine.count + coarse.count;
  const triFacet = new Int32Array(triCount);
  const triFacetC = new Int32Array(triCount);
  for (let t = 0; t < triCount; t++) {
    let u = 0, v = 0;
    for (let k = 0; k < 3; k++) { u += uvA.getX(tris[t * 3 + k]); v += uvA.getY(tris[t * 3 + k]); }
    triFacet[t] = fine.idAt(u / 3, v / 3);
    triFacetC[t] = fine.count + coarse.idAt(u / 3, v / 3);
  }
  const facets = { count: facetTotal };
  const facetN = new Float32Array(facetTotal * frames * 4);
  const cosT = Math.cos(((opts.crease ?? CREASE_DEG) * Math.PI) / 180);
  const fn = new Float32Array(triCount * 3); // unit face normals
  const fa = new Float32Array(triCount); // area weights
  const nrm = new Uint16Array(corners * frames * 4);
  const toHalf = THREE.DataUtils.toHalfFloat;
  for (let f = 0; f < frames; f++) {
    const fo = f * pointCount * 3;
    for (let t = 0; t < triCount; t++) {
      const a = fo + pid[tris[t * 3]] * 3, b = fo + pid[tris[t * 3 + 1]] * 3, c = fo + pid[tris[t * 3 + 2]] * 3;
      const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2];
      const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
      let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      const l = Math.hypot(nx, ny, nz) || 1e-9;
      fa[t] = l; nx /= l; ny /= l; nz /= l;
      fn[t * 3] = nx; fn[t * 3 + 1] = ny; fn[t * 3 + 2] = nz;
      const fo4 = (f * facets.count + triFacet[t]) * 4;
      facetN[fo4] += nx * l; facetN[fo4 + 1] += ny * l; facetN[fo4 + 2] += nz * l;
      const fc4 = (f * facets.count + triFacetC[t]) * 4;
      facetN[fc4] += nx * l; facetN[fc4 + 1] += ny * l; facetN[fc4 + 2] += nz * l;
    }
    for (let i = 0; i < facets.count; i++) {
      const o = (f * facets.count + i) * 4;
      const l = Math.hypot(facetN[o], facetN[o + 1], facetN[o + 2]);
      if (f === 0 || l < 1e-12) { facetN[o] = 0; facetN[o + 1] = 0; facetN[o + 2] = 1; }
      else { facetN[o] /= l; facetN[o + 1] /= l; facetN[o + 2] /= l; }
      facetN[o + 3] = 1;
    }
    for (let c = 0; c < corners; c++) {
      const t0 = (c / 3) | 0;
      const ax = fn[t0 * 3], ay = fn[t0 * 3 + 1], az = fn[t0 * 3 + 2];
      let sx = 0, sy = 0, sz = 0;
      const p = pid[tris[c]];
      for (let k = adjStart[p]; k < adjStart[p + 1]; k++) {
        const t = adj[k];
        const bx = fn[t * 3], by = fn[t * 3 + 1], bz = fn[t * 3 + 2];
        if (ax * bx + ay * by + az * bz < cosT) continue;
        sx += bx * fa[t]; sy += by * fa[t]; sz += bz * fa[t];
      }
      const l = Math.hypot(sx, sy, sz) || 1;
      const o = (f * corners + c) * 4;
      if (f === 0) { nrm[o] = toHalf(0); nrm[o + 1] = toHalf(0); nrm[o + 2] = toHalf(1); }
      else { nrm[o] = toHalf(sx / l); nrm[o + 1] = toHalf(sy / l); nrm[o + 2] = toHalf(sz / l); }
      nrm[o + 3] = toHalf(1);
    }
  }
  // orientation check: frame 0 face normals should point +Z; if the FBX winding
  // faces the other way, flip triangle order so front faces are the photo side.
  let flipWinding = false;
  {
    let s = 0;
    for (let t = 0; t < triCount; t++) {
      const a = pid[tris[t * 3]] * 3, b = pid[tris[t * 3 + 1]] * 3, c = pid[tris[t * 3 + 2]] * 3;
      const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1];
      const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1];
      s += e1x * e2y - e1y * e2x;
    }
    flipWinding = s < 0;
  }

  // ---- textures
  const posRows = Math.ceil((pointCount * frames) / TEX_W);
  const posData = new Float32Array(TEX_W * posRows * 4);
  for (let i = 0; i < pointCount * frames; i++) {
    posData[i * 4] = pos[i * 3]; posData[i * 4 + 1] = pos[i * 3 + 1]; posData[i * 4 + 2] = pos[i * 3 + 2]; posData[i * 4 + 3] = 1;
  }
  const posTex = new THREE.DataTexture(posData, TEX_W, posRows, THREE.RGBAFormat, THREE.FloatType);
  posTex.needsUpdate = true;
  const nRows = Math.ceil((corners * frames) / TEX_W);
  const nData = new Uint16Array(TEX_W * nRows * 4);
  nData.set(nrm);
  const nrmTex = new THREE.DataTexture(nData, TEX_W, nRows, THREE.RGBAFormat, THREE.HalfFloatType);
  nrmTex.needsUpdate = true;

  const packed = new Uint8Array(new ArrayBuffer(fine.w * fine.h * 4));
  for (let i = 0; i < fine.ids.length; i++) {
    packed[i * 4] = fine.ids[i] & 255; packed[i * 4 + 1] = fine.ids[i] >> 8;
    packed[i * 4 + 2] = coarse.ids[i] & 255; packed[i * 4 + 3] = coarse.ids[i] >> 8;
  }
  const facetMap = new THREE.DataTexture(packed, fine.w, fine.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  const fineCount = fine.count;
  facetMap.needsUpdate = true;
  const facetNrm = new THREE.DataTexture(facetN, facets.count, frames, THREE.RGBAFormat, THREE.FloatType);
  facetNrm.needsUpdate = true;

  // ---- shared geometry (triangle soup of valid tris)
  const geo = new THREE.BufferGeometry();
  const gp = new Float32Array(corners * 3);
  const guv = new Float32Array(corners * 2);
  const gPoint = new Float32Array(corners);
  const gCorner = new Float32Array(corners);
  for (let c = 0; c < corners; c++) {
    // when flipping winding swap corners 1 and 2 of each triangle, keep the
    // corner id pointing at the normal of the vertex it represents
    const local = c % 3;
    const srcC = flipWinding && local > 0 ? c - local + (3 - local) : c;
    const v = tris[srcC];
    const p = pid[v];
    gp[c * 3] = pos[p * 3]; gp[c * 3 + 1] = pos[p * 3 + 1]; gp[c * 3 + 2] = 0;
    guv[c * 2] = uvA.getX(v); guv[c * 2 + 1] = uvA.getY(v);
    gPoint[c] = p; gCorner[c] = srcC;
  }
  geo.setAttribute("position", new THREE.BufferAttribute(gp, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(guv, 2));
  geo.setAttribute("aPoint", new THREE.BufferAttribute(gPoint, 1));
  geo.setAttribute("aCorner", new THREE.BufferAttribute(gCorner, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.hypot(maxX - minX, maxY - minY) * 0.6);

  // ---- perceived crumple remap: progress -> frame such that the radius
  // shrinks evenly (the sim spends many frames on almost-flat states)
  const r0 = radius[0], r1 = radius[frames - 1];
  const frameFor = (c: number) => {
    if (c <= 0) return 0;
    if (c >= 1) return frames - 1;
    const target = r0 + (r1 - r0) * c;
    for (let f = 1; f < frames; f++) {
      if (radius[f] <= target) {
        const a = radius[f - 1], b = radius[f];
        return f - 1 + (a === b ? 1 : (a - target) / (a - b));
      }
    }
    return frames - 1;
  };

  (g as THREE.BufferGeometry).dispose();

  return { geometry: geo, posTex, nrmTex, facetMap, facetNrm, facetCount: facets.count, fineCount, frames, points: pointCount, corners, flat: { w: maxX - minX, h: maxY - minY }, radius, frameFor };
}
