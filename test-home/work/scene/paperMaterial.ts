import * as THREE from "three";
import type { VATAsset } from "./vat";

/**
 * Two-sided photographic print.
 *  front (gl_FrontFacing): the photograph, semi-gloss lustre surface, a hair-thin
 *          white core line at the cut edge
 *  back:   matte off-white photo paper with a pencil note (own canvas texture),
 *          never a mirrored copy of the photo
 * Geometry comes either from the VAT textures (mode "vat") or from ordinary
 * vertex attributes (mode "plain", used by the boat fold mesh).
 */

export type PaperUniforms = {
  uFrame: { value: number };
  uBack: { value: THREE.Texture | null };
  uFlipU: { value: number };
  uEdge: { value: number };
  uFacetMix: { value: number };
  uFacetFine: { value: number };
  uFoldK: { value: number };
  uVatW: { value: number };
  uRoughFront: { value: number };
  uBoatRule: { value: number };
  uFoldA: { value: THREE.Vector4 };
  uCornerA: { value: THREE.Vector4 };
  uCornerS: { value: THREE.Vector4 };
};

const shared = {
  uVatPos: { value: null as THREE.Texture | null },
  uVatNrm: { value: null as THREE.Texture | null },
  uPoints: { value: 0 },
  uCorners: { value: 0 },
  uFrames: { value: 1 },
  uFacetMap: { value: null as THREE.Texture | null },
  uFacetNrm: { value: null as THREE.Texture | null },
  uFineCount: { value: 0 },
  uSheet: { value: new THREE.Vector2(0.5, 0.7) },
};

export function bindVAT(vat: VATAsset) {
  shared.uVatPos.value = vat.posTex;
  shared.uVatNrm.value = vat.nrmTex;
  shared.uPoints.value = vat.points;
  shared.uCorners.value = vat.corners;
  shared.uFrames.value = vat.frames;
  shared.uFacetMap.value = vat.facetMap;
  shared.uFacetNrm.value = vat.facetNrm;
  shared.uFineCount.value = vat.fineCount;
  shared.uSheet.value.set(vat.flat.w / 2, vat.flat.h / 2);
}

const VAT_HEAD = /* glsl */ `
uniform sampler2D uVatPos;
uniform sampler2D uVatNrm;
uniform float uPoints;
uniform float uCorners;
uniform float uFrames;
uniform float uFrame;
attribute float aPoint;
attribute float aCorner;
ivec2 vatIdx(int i, ivec2 s) { return ivec2(i - (i / s.x) * s.x, i / s.x); }
vec3 vatP(int f) {
  ivec2 s = textureSize(uVatPos, 0);
  return texelFetch(uVatPos, vatIdx(f * int(uPoints + .5) + int(aPoint + .5), s), 0).xyz;
}
vec3 vatN(int f) {
  ivec2 s = textureSize(uVatNrm, 0);
  return texelFetch(uVatNrm, vatIdx(f * int(uCorners + .5) + int(aCorner + .5), s), 0).xyz;
}
// ---- rigid crease system for partly crumpled prints
uniform vec2 uSheet;     // half width, half height (sim units)
uniform float uFoldK;    // 0..1 fold amount
uniform float uVatW;     // 0..1 blend into the VAT crumple
uniform vec4 uFoldA;     // long crease: point xy, line angle, max fold angle
uniform vec4 uCornerA;   // corner folds: max angle per corner (signed: + forward)
uniform vec4 uCornerS;   // corner folds: size as fraction of the width
vec3 rotAbout(vec3 v, vec3 o, vec3 k, float a) {
  v -= o;
  return o + v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1. - cos(a));
}
void creaseFold(vec2 rest, out vec3 p, out vec3 n) {
  p = vec3(rest, 0.);
  n = vec3(0., 0., 1.);
  for (int i = 0; i < 4; i++) {
    vec2 cs = vec2((i == 0 || i == 3) ? -1. : 1., (i < 2) ? 1. : -1.);
    vec2 C = cs * uSheet;
    float sz = uCornerS[i] * uSheet.x * 2.;
    vec2 P1 = C - vec2(cs.x * sz, 0.);
    vec2 P2 = C - vec2(0., cs.y * sz * 1.2);
    vec2 d = normalize(P2 - P1);
    vec2 nn = vec2(-d.y, d.x);
    if (dot(rest - P1, nn) * dot(C - P1, nn) > 0.) {
      // forward folds rotate the flap toward the viewer (+z)
      float a = uCornerA[i] * uFoldK;
      vec3 k = vec3(d, 0.) * sign(dot(cross(vec3(d, 0.), vec3(C - P1, 0.)), vec3(0., 0., 1.)));
      p = rotAbout(p, vec3(P1, 0.), k, a);
      n = rotAbout(n, vec3(0.), k, a);
    }
  }
  vec2 o = uFoldA.xy;
  vec2 d = vec2(cos(uFoldA.z), sin(uFoldA.z));
  vec2 nn = vec2(-d.y, d.x);
  if (dot(rest - o, nn) > 0.) {
    float a = uFoldA.w * uFoldK;
    p = rotAbout(p, vec3(o, 0.), vec3(d, 0.), a);
    n = rotAbout(n, vec3(0.), vec3(d, 0.), a);
  }
}
`;

const VAT_NORMAL = /* glsl */ `
  float vfF = clamp(uFrame, 0., uFrames - 1.);
  int vf0 = int(floor(vfF));
  int vf1 = min(vf0 + 1, int(uFrames + .5) - 1);
  float vft = vfF - float(vf0);
  vec3 vatPos = mix(vatP(vf0), vatP(vf1), vft);
  vec3 vatNr = normalize(mix(vatN(vf0), vatN(vf1), vft));
  vec3 fP, fN;
  creaseFold(position.xy, fP, fN);
  vatPos = mix(fP, vatPos, uVatW);
  vec3 objectNormal = normalize(mix(fN, vatNr, uVatW));
  #ifdef USE_TANGENT
    vec3 objectTangent = vec3( tangent.xyz );
  #endif
`;

const VAT_POS_ONLY = /* glsl */ `
  float vfF = clamp(uFrame, 0., uFrames - 1.);
  int vf0 = int(floor(vfF));
  int vf1 = min(vf0 + 1, int(uFrames + .5) - 1);
  vec3 vatPos = mix(vatP(vf0), vatP(vf1), vfF - float(vf0));
  vec3 fP, fN;
  creaseFold(position.xy, fP, fN);
  vec3 transformed = mix(fP, vatPos, uVatW);
`;

const FRAG_HEAD = /* glsl */ `
uniform sampler2D uBack;
uniform sampler2D uFacetMap;
uniform sampler2D uFacetNrm;
uniform float uFacetMix;
uniform float uFacetFine;
uniform float uFineCount;
uniform float uFrame;
uniform float uFrames;
uniform mat3 normalMatrix;
vec3 facetN(int id, int f) { return texelFetch(uFacetNrm, ivec2(id, f), 0).xyz; }
uniform float uFlipU;
uniform float uEdge;
uniform float uRoughFront;
uniform float uBoatRule;
#ifdef PAPER_PLAIN
varying vec3 vObjN;
varying float vHull;
varying float vSide;
#endif
`;

const FRAG_MAP = /* glsl */ `
  vec2 pUv = vec2(mix(vMapUv.x, 1. - vMapUv.x, uFlipU), 1. - vMapUv.y);
  float edgeD = min(min(pUv.x, 1. - pUv.x), min(pUv.y, 1. - pUv.y));
  bool showPhoto = gl_FrontFacing;
  #ifdef PAPER_PLAIN
  if (uBoatRule > 0.5) {
    // finished boat: white paper on the outside of the hull, the photograph
    // everywhere you look into the boat (inner walls, deck, sail)
    vec3 nVis = normalize(vObjN) * (gl_FrontFacing ? 1. : -1.);
    bool outerHull = vHull > 0.5 && dot(nVis, vec3(0., -0.35, vSide)) > 0.;
    showPhoto = !outerHull;
  }
  #endif
  if (showPhoto) {
    vec4 tex = texture2D(map, pUv);
    // cut edge: the white paper core shows as a hair line around the print
    tex.rgb = mix(vec3(0.93, 0.92, 0.89), tex.rgb, smoothstep(uEdge * 0.6, uEdge, edgeD));
    diffuseColor *= tex;
  } else {
    vec4 tex = texture2D(uBack, vec2(1. - pUv.x, pUv.y));
    diffuseColor *= tex;
  }
`;

const FRAG_FACET = /* glsl */ `
#include <normal_fragment_begin>
if (uFacetMix > 0.001) {
  ivec2 ms = textureSize(uFacetMap, 0);
  vec4 fm = texelFetch(uFacetMap, ivec2(clamp(vMapUv, 0., 0.9999) * vec2(ms)), 0);
  int fid = int(fm.r * 255. + .5) + int(fm.g * 255. + .5) * 256;
  int cid = int(uFineCount + .5) + int(fm.b * 255. + .5) + int(fm.a * 255. + .5) * 256;
  float ff = clamp(uFrame, 0., uFrames - 1.);
  int f0 = int(floor(ff));
  int f1 = min(f0 + 1, int(uFrames + .5) - 1);
  float ft = ff - float(f0);
  vec3 nF = mix(facetN(fid, f0), facetN(fid, f1), ft);
  vec3 nC = mix(facetN(cid, f0), facetN(cid, f1), ft);
  vec3 fo = normalize(mix(nC, nF, uFacetFine));
  vec3 fv = normalize(normalMatrix * fo) * faceDirection;
  normal = normalize(mix(normal, fv, uFacetMix));
}
`;

const FRAG_ROUGH = /* glsl */ `
  float roughnessFactor = showPhoto ? uRoughFront : 0.88;
`;

export function createPaperMaterial(mode: "vat" | "plain", front: THREE.Texture, back: THREE.Texture) {
  const uniforms: PaperUniforms = {
    uFrame: { value: 0 },
    uBack: { value: back },
    uFlipU: { value: 0 },
    uEdge: { value: 0.0035 },
    uFacetMix: { value: mode === "vat" ? 0.75 : 0 },
    uFacetFine: { value: 1 },
    uFoldK: { value: 0 },
    uRoughFront: { value: mode === "vat" ? 0.55 : 0.72 },
    uBoatRule: { value: 0 },
    uVatW: { value: 1 },
    uFoldA: { value: new THREE.Vector4(0, 0, Math.PI / 2, 0) },
    uCornerA: { value: new THREE.Vector4() },
    uCornerS: { value: new THREE.Vector4(0.2, 0.2, 0.2, 0.2) },
  };
  const mat = new THREE.MeshStandardMaterial({
    map: front,
    roughness: 0.5,
    metalness: 0,
    side: THREE.DoubleSide,
    envMapIntensity: mode === "vat" ? 0.55 : 0.4,
    flatShading: mode === "plain",
  });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared, uniforms);
    if (mode === "vat") {
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\n" + VAT_HEAD)
        .replace("#include <beginnormal_vertex>", VAT_NORMAL)
        .replace("#include <begin_vertex>", "vec3 transformed = vatPos;");
    } else {
      sh.defines = { ...(sh.defines || {}), PAPER_PLAIN: "" };
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aHull;\nattribute float aSide;\nvarying vec3 vObjN;\nvarying float vHull;\nvarying float vSide;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvObjN = normal; vHull = aHull; vSide = aSide;");
    }
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\n" + FRAG_HEAD)
      .replace("#include <map_fragment>", FRAG_MAP)
      .replace("#include <normal_fragment_begin>", mode === "vat" ? FRAG_FACET : "#include <normal_fragment_begin>")
      .replace("#include <roughnessmap_fragment>", FRAG_ROUGH);
  };
  mat.customProgramCacheKey = () => "paper-" + mode;

  let depth: THREE.MeshDepthMaterial | undefined;
  if (mode === "vat") {
    depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    depth.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, shared, uniforms);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\n" + VAT_HEAD)
        .replace("#include <begin_vertex>", VAT_POS_ONLY);
    };
    depth.customProgramCacheKey = () => "paper-depth-vat";
  }
  return { material: mat, depth, uniforms };
}
