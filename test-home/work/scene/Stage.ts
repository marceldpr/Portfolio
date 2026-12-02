import * as THREE from "three";
import gsap from "gsap";
import { loadVAT, type VATAsset } from "./vat";
import { bindVAT, createPaperMaterial, type PaperUniforms } from "./paperMaterial";
import { setupLighting } from "./lighting";
import { loadPhoto, fitPhoto, updatePhoto, makeBackTexture } from "./textures";
import { FoldSheet } from "./boat";
import { AnimatedCover } from "./animatedCover";
import { createWater, waveHeight } from "./water";
import type { Entry } from "../content/entries";
import { store, type Phase } from "../lib/store";
import previewImages from "../content/previews.json";

const previews: Record<string, string> = previewImages;

type Sheet = {
  group: THREE.Group;
  mesh: THREE.Mesh;
  uniforms: PaperUniforms;
  tumble: THREE.Quaternion;
  flip: number;
  photo: THREE.Texture;
  back: THREE.Texture;
  crumple: number;
  animation?: AnimatedCover;
};

const sat = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// distance from centre (in entries) -> world x. Gaps shrink as sheets fold up.
const X_TABLE = [0, 0.8, 1.42, 1.9, 2.34];
function xAt(ad: number) {
  if (ad >= X_TABLE.length - 1) return X_TABLE[X_TABLE.length - 1] + (ad - (X_TABLE.length - 1)) * 0.46;
  const i = Math.floor(ad);
  return lerp(X_TABLE[i], X_TABLE[i + 1], ad - i);
}
/** crumple progress from distance: 0 at the centre, a partly crumpled print at 1, a tight ball from ~2 */
export function crumpleAt(ad: number) {
  if (ad <= 0) return 0;
  if (ad < 1) return 0.4 * Math.pow(ad, 1.1);
  return 0.4 + 0.6 * Math.pow(sat((ad - 1) / 1.4), 0.85);
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export class Stage {
  // all prints in the browsing row are scaled down this much, and sit along
  // a shallow arc (ARC_DEPTH at the centre, easing flat by ARC_MAX_AD out)
  // rather than a flat line — shared with sheetBottomPx/sheetEdgesPx so the
  // caption stays aligned to the actual (scaled, arced) print.
  static readonly SHEET_SCALE = 0.85;
  static readonly ARC_DEPTH = 0.14;
  static readonly ARC_MAX_AD = 2.6;
  // phones: room the centre print leaves under it (gap + caption + 64px + counter and ticks + hero line + edge)
  static readonly PHONE_RESERVE_PX = 236;
  // entrance reveal timing (seconds): starts just after the ghost title's
  // first word, then one print after another
  static readonly ENT_DELAY = 0.35;
  static readonly ENT_STAGGER = 0.09;
  static readonly ENT_DUR = 0.8;
  renderer!: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(26, 1, 0.05, 60);
  vat!: VATAsset;
  sheets: Sheet[] = [];
  fold!: FoldSheet;
  foldUniforms!: PaperUniforms;
  foldMat!: THREE.Material;
  boat = new THREE.Group(); // carries the fold mesh
  water = createWater();
  key!: THREE.DirectionalLight;
  refl!: THREE.Mesh;
  reflMat!: THREE.MeshStandardMaterial;
  reflUniforms!: PaperUniforms;

  // slider
  pos = 2;
  vel = 0;
  target = 2;
  dragging = false;
  private wheelMode = false;
  private wheelTarget = 0;
  private wheelAt = 0;
  private wheelFrom = 0;
  private wheelCommitted = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragStartPos = 0;
  private lastX = 0;
  private lastT = 0;
  private dragVel = 0;
  private dragAxis: "x" | "y" | null = null;
  private pointerId: number | null = null;
  private downAt = 0;

  // transition state
  away = 0; // neighbours leave
  camMix = 0; // 0 browsing -> 1 reading
  boatMix = 0; // boat placement 0 = sheet centre -> 1 on water
  boatLift = 0; // extra height above the water before touch-down
  boatDX = 0; // sail-out offset for next entry
  foldProgress = 0;
  bob = 0; // idle bob strength
  time = 0;
  frameMs = 16;
  tl: gsap.core.Timeline | null = null;
  private w = 1;
  private h = 1;
  private ro?: ResizeObserver;
  private disposed = false;
  private isActive = false;
  coversVisible = false;
  get active() { return this.isActive; }
  set active(value: boolean) {
    this.isActive = value;
    if (!value) this.sheets.forEach((sheet) => sheet.animation?.setPlaying(false));
  }
  private pauseHiddenCovers = () => {
    if (document.hidden) this.sheets.forEach((sheet) => sheet.animation?.setPlaying(false));
  };

  hover: "none" | "open" | "side" = "none";
  // one-shot staggered reveal for the browsing row, played once right after
  // init() resolves (see App.tsx) — each print rises up into its resting
  // layout position in turn, instead of the whole row popping in at once.
  // Infinity = waiting (prints held fully transparent until playEntrance()),
  // -1 = finished, otherwise the this.time it was triggered.
  private entranceAt = Number.POSITIVE_INFINITY;

  private canvas: HTMLCanvasElement;
  private entries: Entry[];

  constructor(canvas: HTMLCanvasElement, entries: Entry[], private arrangement: "arc" | "diagonal" = "arc") {
    this.canvas = canvas;
    this.entries = entries;
    if (arrangement === "diagonal") this.pos = this.target = 0;
  }

  private sheetAspect() {
    return this.arrangement === "diagonal" ? 1 : this.vat ? this.vat.flat.w / this.vat.flat.h : 0.75;
  }

  async init() {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: "high-performance" }));
    r.setClearColor(0x000000, 0);
    r.outputColorSpace = THREE.SRGBColorSpace;
    const lights = setupLighting(r, this.scene);
    this.key = lights.key;
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.canvas.parentElement || this.canvas);

    // fonts first: the backs of the prints carry pencil notes drawn to canvas
    const fontsReady = Promise.race([
      Promise.all([
        document.fonts.load('700 44px "Inter"'),
        document.fonts.load('400 13px "Inter"'),
      ]),
      new Promise((res) => setTimeout(res, 2500)),
    ]);

    const selected = Math.max(0, Math.min(this.entries.length - 1, Math.round(this.target)));
    // Only the selected full-quality cover gates readiness. Other sheets use
    // embedded previews until their stills finish downloading in the background.
    const photoJobs = this.entries.map((entry, index) => loadPhoto(
      index === selected ? entry.photo : previews[entry.photo] || entry.photo,
      r, index === selected ? "high" : "low",
    ));
    const [vat, photos] = await Promise.all([loadVAT(), Promise.all(photoJobs), fontsReady]);
    if (this.disposed) { photos.forEach(photo => photo.dispose()); return; }
    this.vat = vat;
    bindVAT(vat);

    const aspect = this.sheetAspect();
    const widthScale = aspect / (vat.flat.w / vat.flat.h);
    photos.forEach((photo, index) => { photos[index] = fitPhoto(photo, aspect); });
    const s = 1 / vat.flat.h;
    const rand = rng(20260918);
    this.entries.forEach((e, i) => {
      const back = makeBackTexture(e, r, aspect);
      const { material, depth, uniforms } = createPaperMaterial("vat", photos[i], back);
      const mesh = new THREE.Mesh(vat.geometry, material);
      mesh.customDepthMaterial = depth;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      // transparent so the entrance can fade it in. Left on for good (at
      // opacity 1 it renders the same): flipping it back to opaque would
      // force a shader recompile right after the reveal, and toggling
      // castShadow mid-fade made the crumples' self-shadowing and shading
      // pop in late on top of an already-visible, flat-looking print.
      material.transparent = true;
      material.opacity = 0;
      const flip = i % 2;
      mesh.scale.set((flip ? -s : s) * widthScale, s, s);
      uniforms.uFlipU.value = flip;
      const group = new THREE.Group();
      group.add(mesh);
      this.scene.add(group);
      const axis = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
      const tumble = new THREE.Quaternion().setFromAxisAngle(axis, 1.3 + rand() * 1.5);
      // this print's own crease pattern for the partly crumpled state
      const fw = vat.flat.w, fh = vat.flat.h;
      const sideSign = rand() < 0.5 ? -1 : 1;
      uniforms.uFoldA.value.set((rand() - 0.5) * 0.1 * fw, (rand() - 0.5) * 0.16 * fh, Math.PI / 2 + (rand() - 0.5) * 0.3, sideSign * (0.62 + rand() * 0.38));
      const ca = [0, 1, 2, 3].map(() => {
        const r0 = rand();
        if (r0 < 0.45) return 1.9 + rand() * 0.8; // dog-ear toward the viewer: white back shows
        if (r0 < 0.8) return -(1.0 + rand() * 1.2); // bent away
        return 0.35 + rand() * 0.5; // just bent
      });
      uniforms.uCornerA.value.set(ca[0], ca[1], ca[2], ca[3]);
      uniforms.uCornerS.value.set(0.14 + rand() * 0.15, 0.14 + rand() * 0.15, 0.14 + rand() * 0.15, 0.14 + rand() * 0.15);
      const animation = i === selected && e.video ? new AnimatedCover(photos[i], e.video) : undefined;
      this.sheets.push({ group, mesh, uniforms, tumble, flip, photo: photos[i], back, crumple: 0, animation });
    });

    // boat fold mesh (hidden until a print is opened)
    const fm = createPaperMaterial("plain", photos[0], this.sheets[0].back);
    this.foldMat = fm.material;
    this.foldUniforms = fm.uniforms;
    this.fold = new FoldSheet(aspect, fm.material);
    this.fold.mesh.castShadow = true;
    this.fold.mesh.receiveShadow = true;
    this.boat.add(this.fold.mesh);
    // soft mirror image on the water
    const rm = createPaperMaterial("plain", photos[0], this.sheets[0].back);
    this.reflMat = rm.material as THREE.MeshStandardMaterial;
    this.reflUniforms = rm.uniforms;
    this.reflMat.transparent = true;
    this.reflMat.depthWrite = false;
    this.reflMat.opacity = 0;
    // the mirror image lives strictly under the water surface
    this.reflMat.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), this.waterY)];
    this.renderer.localClippingEnabled = true;
    this.refl = new THREE.Mesh(this.fold.mesh.geometry, this.reflMat);
    this.refl.matrixAutoUpdate = false;
    this.refl.frustumCulled = false;
    this.refl.renderOrder = 0;
    this.scene.add(this.refl);
    this.boat.visible = false;
    this.scene.add(this.boat);
    this.scene.add(this.water.mesh);
    this.water.mesh.visible = false;



    // warm up programs so the first open does not hitch
    this.layout();
    this.renderer.compile(this.scene, this.camera);
    // compile() skips the shadow-map depth programs; one throwaway render
    // (prints are still at opacity 0 here, so nothing shows) builds those
    // too, so lighting and self-shadowing are ready the moment prints fade in
    this.renderer.render(this.scene, this.camera);

    this.pos = this.target = store.get().index;
    this.bindInput();
    document.addEventListener("visibilitychange", this.pauseHiddenCovers);
    gsap.ticker.add(this.tick);
    this.onLayout?.();

    // Closest neighbours first; keep working while the origami introduction plays.
    this.entries.map((entry, index) => ({ entry, index }))
      .filter(({ index }) => index !== selected)
      .sort((a, b) => Math.abs(a.index - selected) - Math.abs(b.index - selected))
      .forEach(({ entry, index }) => {
        void loadPhoto(entry.photo, r).then(photo => {
          if (this.disposed) { photo.dispose(); return; }
          const sheet = this.sheets[index];
          updatePhoto(sheet.photo, photo);
          if (entry.video) sheet.animation = new AnimatedCover(sheet.photo, entry.video);
        });
      });
  }

  dispose() {
    this.disposed = true;
    gsap.ticker.remove(this.tick);
    this.tl?.kill();
    this.ro?.disconnect();
    this.unbindInput?.();
    document.removeEventListener("visibilitychange", this.pauseHiddenCovers);
    this.sheets.forEach((sheet) => sheet.animation?.dispose());
    document.body.classList.remove("is-dragging");
    this.renderer?.dispose();
  }

  // ---------------------------------------------------------------- layout
  private framing() {
    const aspect = this.w / this.h;
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const mobile = this.w <= 700 || aspect < 0.85;
    // leave room for the title above and the caption + counter + scale below
    // (420px of the height on desktop)
    const diagonal = this.arrangement === "diagonal";
    const fracH = mobile ? 0.44 : diagonal ? 0.51 : Math.min(0.57, Math.max(0.42, (this.h - 420) / this.h));
    const fracW = mobile ? 0.62 : 0.4;
    const sheetW = this.sheetAspect();
    const dH = 1 / (fracH * 2 * tan);
    const dW = sheetW / (fracW * aspect * 2 * tan);
    const dist = Math.max(dH, dW);
    const visH = 2 * dist * tan;
    // vertical position of the slider centre (ndc): a little above the middle,
    // for breathing room below the prints
    let ndcY = mobile ? 0.06 : diagonal ? -0.01 : 0.1;
    if (mobile) {
      // short phones (e.g. 375 × 667): lift the row until the caption, counter and hero line fit under it
      const bottom = -Stage.ARC_DEPTH - 0.5 * Stage.SHEET_SCALE;
      ndcY = Math.max(ndcY, 1 - (2 * bottom) / visH - (2 * (this.h - Stage.PHONE_RESERVE_PX)) / this.h);
    }
    if (diagonal && this.w <= 700) {
      // Anchor the active image below the heading, independent of section height.
      const imageTop = 120 + this.w * 0.156;
      const pixelsPerWorld = this.h / visH;
      const imageCenter = imageTop + Stage.SHEET_SCALE * pixelsPerWorld / 2;
      ndcY = 1 - 2 * (imageCenter - Stage.ARC_DEPTH * pixelsPerWorld) / this.h;
    } else if (diagonal) ndcY += mobile ? 240 / this.h : 0.15;
    return { dist, visH, mobile, ndcY };
  }

  private browseCam(out: { pos: THREE.Vector3; look: THREE.Vector3 }) {
    const f = this.framing();
    const yOff = -f.ndcY * f.visH / 2;
    out.pos.set(0, yOff, f.dist);
    out.look.set(0, yOff, 0);
  }
  private readCam(out: { pos: THREE.Vector3; look: THREE.Vector3 }) {
    const f = this.framing();
    if (f.mobile) {
      out.pos.set(0, 0.9, f.dist * 0.82);
      out.look.set(0, -0.62, -0.9);
    } else {
      out.pos.set(0, 0.5, f.dist * 0.98);
      out.look.set(0, -0.38, -0.4);
    }
  }
  waterY = -0.62;

  private homeCache: THREE.Vector3 | null = null;
  /** where the boat sits while reading: projected onto the water from a screen position */
  private boatHome(out: THREE.Vector3) {
    if (this.homeCache) return out.copy(this.homeCache);
    const f = this.framing();
    const cam = new THREE.PerspectiveCamera(this.camera.fov, this.w / this.h, 0.05, 60);
    const c = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
    this.readCam(c);
    cam.position.copy(c.pos);
    cam.lookAt(c.look);
    cam.updateMatrixWorld();
    // desktop: low in the frame (ndc y −0.52), under the entry text
    const ndc = f.mobile ? new THREE.Vector2(0.02, 0.36) : new THREE.Vector2(0, -0.52);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, cam);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.waterY);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, hit)) hit.set(-0.6, this.waterY, -0.3);
    this.homeCache = hit.clone();
    out.copy(hit);
    return out;
  }

  // kicks off the one-shot "rise into place, one after another" reveal for
  // the browsing row — call once, right after the stage has its first real
  // layout (see App.tsx, right after phase flips to "browsing").
  playEntrance() {
    this.entranceAt = this.time;
  }

  private endEntrance() {
    this.entranceAt = -1;
    for (const sh of this.sheets) {
      const mat = sh.mesh.material as THREE.MeshStandardMaterial;
      mat.opacity = 1;
    }
  }

  private layout() {
    const n = this.sheets.length;
    const diagonal = this.arrangement === "diagonal";
    const mobile = this.framing().mobile;
    if (this.entranceAt >= 0 && this.entranceAt !== Number.POSITIVE_INFINITY &&
        this.time - this.entranceAt > Stage.ENT_DELAY + (n - 1) * Stage.ENT_STAGGER + Stage.ENT_DUR) {
      this.endEntrance();
    }
    for (let i = 0; i < n; i++) {
      const sh = this.sheets[i];
      const d = i - this.pos;
      const ad = Math.abs(d);
      const sg = Math.sign(d) || 0;
      const c = crumpleAt(ad);
      sh.crumple = c;
      sh.uniforms.uFrame.value = this.vat.frameFor(c);
      sh.uniforms.uFacetFine.value = smooth(0.55, 0.95, c);
      // partly crumpled: rigid creases; then into the simulated crumple
      sh.uniforms.uFoldK.value = smooth(0, 0.44, c);
      const vw = smooth(0.4, 0.8, c);
      sh.uniforms.uVatW.value = vw;
      sh.uniforms.uFacetMix.value = 0.75 * vw;
      const g = sh.group;
      const awayK = ad < 0.5 ? 0 : this.away; // centre print stays
      // entrance reveal: each print, in index order, fades in from fully
      // transparent while drifting up a little into its resting spot
      let entK = 1;
      if (this.entranceAt >= 0) {
        const raw = sat((this.time - this.entranceAt - Stage.ENT_DELAY - i * Stage.ENT_STAGGER) / Stage.ENT_DUR);
        entK = raw * raw * (3 - 2 * raw);
      }
      const mat = sh.mesh.material as THREE.MeshStandardMaterial;
      mat.opacity = entK;
      const entRise = (1 - entK) * 0.22;
      const neighbourScale = lerp(1, mobile ? 0.34 : 0.56, smooth(0, 1, ad)) + (mobile ? 0 : 0.18 * smooth(1, 2, ad));
      g.scale.setScalar(Stage.SHEET_SCALE * (diagonal ? neighbourScale : 1));
      // a shallow arc across the row instead of a flat line: the centre
      // print sits a touch lower, the outer ones a touch higher, easing
      // back to flat past ~ARC_MAX_AD entries out
      const yArc = diagonal && mobile
        ? -Stage.ARC_DEPTH + 0.12 * Math.min(ad, 1) - entRise
        : diagonal
        ? -Stage.ARC_DEPTH - sg * (Math.min(ad, 1) * (sg > 0 ? (mobile ? 0.28 : 0.43) : 0.1) + Math.max(0, ad - 1) * 0.32) - entRise
        : -Stage.ARC_DEPTH * (1 - smooth(0, Stage.ARC_MAX_AD, ad)) - entRise;
      g.position.set(
        sg * xAt(ad) * (diagonal ? (mobile ? 0.82 : 1.12) : 1) + sg * awayK * (2.6 + ad * 0.4),
        yArc - awayK * 0.25,
        -0.36 * Math.min(ad, 2.6) - awayK * 0.6,
      );
      // neighbours turn toward the centre so their folds are seen from the side
      const yaw = -sg * (0.72 * smooth(0, 1, ad) - 0.3 * smooth(1, 2.4, ad));
      const tumbleK = Math.pow(c, 1.3);
      this.tq.identity().slerp(sh.tumble, tumbleK);
      this.te.set(0, yaw, 0);
      g.quaternion.setFromEuler(this.te).multiply(this.tq);
      // Keep the active print and its immediate neighbors on phones.
      const inMobileWindow = !mobile || Math.abs(i - Math.round(this.pos)) <= 1;
      g.visible = inMobileWindow && !(this.away > 0.995 && ad >= 0.5) && !(this.boat.visible && ad < 0.5);
    }
  }

  private tq = new THREE.Quaternion();
  private te = new THREE.Euler();
  private camVec = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  private camVec2 = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  private boatTarget = new THREE.Vector3();

  private tick = (_t: number, deltaMs: number) => {
    const playCover = this.active && this.coversVisible && !document.hidden && !store.get().reduced && store.get().phase === "browsing" && !this.dragging;
    this.sheets.forEach((sheet, index) => {
      sheet.animation?.setPlaying(playCover && index === this.target && Math.abs(this.pos - index) < 0.02);
    });
    if (!this.vat || !this.active || document.hidden) return;
    const dt = Math.min(0.05, deltaMs / 1000);
    this.frameMs = this.frameMs * 0.9 + deltaMs * 0.1;
    this.time += dt;
    // slider physics: critically damped spring toward target when not dragging
    if (this.wheelMode && !this.dragging) {
      // Lenis-style: the position eases exponentially toward the wheel target;
      // after a short pause the target settles on the nearest entry
      const max = this.sheets.length - 1;
      if (!this.wheelCommitted && performance.now() - this.wheelAt > 170) {
        // directional settle, like a swipe: a small push goes to the next entry
        const d = this.wheelTarget - this.wheelFrom;
        const n = Math.abs(d) < 0.12 ? 0 : Math.sign(d) * Math.max(1, Math.round(Math.abs(d)));
        this.wheelTarget = Math.min(max, Math.max(0, this.wheelFrom + n));
        this.target = this.wheelTarget;
        this.wheelCommitted = true;
      }
      const prev = this.pos;
      const k = store.get().reduced ? 30 : 7.5;
      this.pos += (this.wheelTarget - this.pos) * (1 - Math.exp(-dt * k));
      this.vel = (this.pos - prev) / Math.max(dt, 1e-3);
      if (this.wheelCommitted && Math.abs(this.target - this.pos) < 5e-4) {
        this.pos = this.target; this.vel = 0; this.wheelMode = false;
      }
    } else if (!this.dragging) {
      const k = store.get().reduced ? 260 : 95;
      const c = 2 * Math.sqrt(k);
      const a = k * (this.target - this.pos) - c * this.vel;
      this.vel += a * dt;
      this.pos += this.vel * dt;
      if (Math.abs(this.target - this.pos) < 5e-4 && Math.abs(this.vel) < 5e-3) { this.pos = this.target; this.vel = 0; }
    }
    const nearest = Math.round(Math.min(this.sheets.length - 1, Math.max(0, this.pos)));
    const ph = store.get().phase;
    if (ph === "browsing" && nearest !== store.get().index) store.set({ index: nearest });

    this.layout();

    // camera
    this.browseCam(this.camVec);
    this.readCam(this.camVec2);
    const m = this.camMix;
    this.camera.position.lerpVectors(this.camVec.pos, this.camVec2.pos, m);
    const look = new THREE.Vector3().lerpVectors(this.camVec.look, this.camVec2.look, m);
    this.camera.lookAt(look);

    // boat
    if (this.boat.visible) {
      this.fold.setProgress(this.foldProgress);
      this.foldUniforms.uBoatRule.value = this.fold.boatRule;
      this.reflUniforms.uBoatRule.value = this.fold.boatRule;
      this.boatHome(this.boatTarget);
      const bm = this.boatMix;
      const c = this.fold.W / 2;
      const mobile = this.framing().mobile;
      // bm=0 is also the pose the centre print itself sits in while browsing
      // (scaled by SHEET_SCALE, not full size) — starting the fold/boat
      // group's scale there instead of at 1 is what makes the swap between
      // "flat print" and "boat" invisible instead of a jump-cut
      const sc = lerp(Stage.SHEET_SCALE, mobile ? 1.15 : 1.42, bm);
      // keel sits a fixed few pixels under the surface (measured on screen in
      // the reading view), whatever the boat's scale
      this.readCam(this.camVec2);
      const camD = this.camVec2.pos.distanceTo(this.boatTarget);
      const pxPerWorld = this.h / (2 * camD * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
      const draft = (mobile ? 22 : 34) / pxPerWorld;
      const restY = this.waterY - draft + c * sc;
      const tx = this.boatTarget.x + this.boatDX, tz = this.boatTarget.z;
      const calm = store.get().reduced ? 0 : 1;
      this.water.uniforms.uCalm.value = calm;
      const wave = waveHeight(tx, tz, this.time * calm);
      const bobK = this.bob * calm;
      // matches the centre print's own resting y (the arc's lowest point,
      // same constant used in layout()) rather than the world origin, for
      // the same jump-free-swap reason as the scale above
      const centre = new THREE.Vector3(0, -Stage.ARC_DEPTH, 0);
      const onWater = new THREE.Vector3(tx, restY + wave * bobK + this.boatLift, tz);
      this.boat.position.lerpVectors(centre, onWater, bm);
      // turn the print early so each fold is seen in depth, not edge-on
      const turn = smooth(0.0, 0.32, this.foldProgress);
      const yaw = lerp(-0.5 * turn, -0.62, bm);
      const pitch = lerp(0.28 * turn * (1 - smooth(0.5, 0.9, this.foldProgress)), 0.05, bm) + Math.sin(this.time * 1.1) * 0.022 * bobK;
      const roll = Math.sin(this.time * 0.8 + 0.6) * 0.035 * bobK;
      this.boat.rotation.set(pitch, yaw, roll, "YXZ");
      this.boat.scale.setScalar(sc);
      const touch = sat(1 - this.boatLift * 6) * this.water.uniforms.uReveal.value * bm;
      this.water.uniforms.uBoat.value.set(onWater.x, onWater.z, touch);
      this.boat.updateMatrixWorld();
      const mirror = new THREE.Matrix4().makeTranslation(0, 2 * this.waterY, 0).multiply(new THREE.Matrix4().makeScale(1, -1, 1));
      this.refl.matrix.copy(mirror).multiply(this.boat.matrixWorld);
      this.refl.matrixWorldNeedsUpdate = true;
      this.reflMat.opacity = 0.1 * touch;
      this.refl.visible = touch > 0.01;
    } else if (this.refl) {
      this.refl.visible = false;
    }
    this.water.uniforms.uTime.value = this.time;
    this.water.mesh.visible = this.water.uniforms.uReveal.value > 0.001;
    this.water.mesh.position.y = this.waterY;

    // shadow camera follows the action
    this.key.target.position.set(0, -0.3, 0);
    this.renderer.render(this.scene, this.camera);
  };

  /** screen y (px) of the bottom edge of the flat centre print in the browsing view */
  sheetBottomPx() {
    const c = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
    this.browseCam(c);
    const cam = new THREE.PerspectiveCamera(this.camera.fov, this.w / this.h, 0.05, 60);
    cam.position.copy(c.pos); cam.lookAt(c.look); cam.updateMatrixWorld();
    // the centre print (ad=0) sits at y = -ARC_DEPTH, scaled by SHEET_SCALE
    const p = new THREE.Vector3(0, -Stage.ARC_DEPTH - 0.5 * Stage.SHEET_SCALE, 0).project(cam);
    return (-p.y * 0.5 + 0.5) * this.h;
  }
  /** screen x (px) of the left/right edges of the flat centre print, so the
   * caption under it can align to the photo itself rather than the viewport */
  sheetEdgesPx() {
    const c = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
    this.browseCam(c);
    const cam = new THREE.PerspectiveCamera(this.camera.fov, this.w / this.h, 0.05, 60);
    cam.position.copy(c.pos); cam.lookAt(c.look); cam.updateMatrixWorld();
    const sheetW = this.sheetAspect() * Stage.SHEET_SCALE;
    const y = -Stage.ARC_DEPTH;
    const pl = new THREE.Vector3(-sheetW / 2, y, 0).project(cam);
    const pr = new THREE.Vector3(sheetW / 2, y, 0).project(cam);
    // "right" as a distance from the viewport's right edge, so callers can
    // use it directly as a CSS `right` offset without needing this.w
    return { left: (pl.x * 0.5 + 0.5) * this.w, right: (1 - (pr.x * 0.5 + 0.5)) * this.w };
  }
  onLayout?: () => void;
  onOpen?: (index: number, image: HTMLCanvasElement) => void;

  resize() {
    const el = this.canvas.parentElement || this.canvas;
    const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
    this.w = w; this.h = h;
    // pixel ratio capped at 2 everywhere: sharper MSAA edges on high-DPI
    // screens soften the faceted look of the baked crumple mesh
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.homeCache = null;
    this.onLayout?.();
  }

  // ---------------------------------------------------------------- input
  private unbindInput?: () => void;

  private screenOf(i: number) {
    const sh = this.sheets[i];
    const p = sh.group.getWorldPosition(new THREE.Vector3());
    const ndc = p.clone().project(this.camera);
    const x = (ndc.x * 0.5 + 0.5) * this.w, y = (-ndc.y * 0.5 + 0.5) * this.h;
    // approximate on-screen radius of the print at its current crumple
    const frame = this.vat.frameFor(sh.crumple);
    const rad = this.vat.radius[Math.round(frame)] / this.vat.flat.h;
    const dist = this.camera.position.distanceTo(p);
    const pxPerWorld = this.h / (2 * dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    const halfW = sh.crumple < 0.05 ? this.sheetAspect() / 2 : rad;
    const halfH = sh.crumple < 0.05 ? 0.5 : rad;
    return { x, y, rx: halfW * pxPerWorld * 1.05, ry: halfH * pxPerWorld * 1.05 };
  }

  pick(clientX: number, clientY: number): number {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    let best = -1, bestD = Infinity;
    for (let i = 0; i < this.sheets.length; i++) {
      if (!this.sheets[i].group.visible) continue;
      const s = this.screenOf(i);
      const nx = (x - s.x) / s.rx, ny = (y - s.y) / s.ry;
      const d = nx * nx + ny * ny;
      if (d <= 1 && d < bestD) { best = i; bestD = d; }
    }
    return best;
  }

  private pxPerIndex() {
    const f = this.framing();
    const pxPerWorld = this.h / f.visH;
    return X_TABLE[1] * pxPerWorld * 1.15;
  }

  private bindInput() {
    const el = this.canvas;
    const onDown = (e: PointerEvent) => {
      if (store.get().phase !== "browsing" || this.pointerId !== null) return;
      if (e.button !== 0) return;
      this.pointerId = e.pointerId;
      this.dragStartX = this.lastX = e.clientX;
      this.dragStartY = e.clientY;
      this.dragStartPos = this.pos;
      this.lastT = performance.now();
      this.downAt = this.lastT;
      this.dragVel = 0;
      this.dragAxis = e.pointerType === "mouse" ? "x" : null;
      if (this.dragAxis === "x") this.startDrag(e);
    };
    const onMove = (e: PointerEvent) => {
      if (this.pointerId !== e.pointerId) {
        if (this.active && e.pointerType === "mouse" && store.get().phase === "browsing") this.updateHover(e.clientX, e.clientY);
        return;
      }
      const dx = e.clientX - this.dragStartX, dy = e.clientY - this.dragStartY;
      if (!this.dragAxis) {
        if (Math.hypot(dx, dy) < 8) return;
        this.dragAxis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        if (this.dragAxis === "y") { this.pointerId = null; return; } // let the page scroll
        this.startDrag(e);
      }
      if (!this.dragging) return;
      const now = performance.now();
      const raw = this.dragStartPos - dx / this.pxPerIndex();
      this.pos = this.rubber(raw);
      const vdt = Math.max(1, now - this.lastT);
      const inst = -(e.clientX - this.lastX) / this.pxPerIndex() / (vdt / 1000);
      this.dragVel = this.dragVel * 0.75 + inst * 0.25;
      this.lastX = e.clientX; this.lastT = now;
    };
    const onUp = (e: PointerEvent) => {
      if (this.pointerId !== e.pointerId) return;
      const moved = Math.hypot(e.clientX - this.dragStartX, e.clientY - this.dragStartY);
      const quick = performance.now() - this.downAt < 600;
      const wasDrag = moved > 6;
      this.pointerId = null;
      if (this.dragging) {
        this.dragging = false;
        el.releasePointerCapture?.(e.pointerId);
        document.body.classList.remove("is-dragging");
      }
      if (!wasDrag && quick) {
        this.handleClick(e.clientX, e.clientY);
        return;
      }
      if (wasDrag) {
        // release: project with velocity, snap to the nearest entry
        const projected = this.pos + this.dragVel * 0.16;
        this.vel = this.dragVel;
        this.target = Math.round(Math.min(this.sheets.length - 1, Math.max(0, projected)));
        if (Math.abs(this.target - this.dragStartPos) > 3) this.target = Math.round(this.dragStartPos + Math.sign(this.target - this.dragStartPos) * 3);
      }
    };
    const onCancel = (e: PointerEvent) => {
      if (this.pointerId !== e.pointerId) return;
      this.pointerId = null;
      this.dragging = false;
      document.body.classList.remove("is-dragging");
      this.target = Math.round(Math.min(this.sheets.length - 1, Math.max(0, this.pos)));
    };
    const onLeave = () => this.setHover("none");
    const onWheel = (e: WheelEvent) => {
      if (e.defaultPrevented) return;
      const st = store.get();
      if (st.phase !== "browsing" || st.about || st.lightbox || this.dragging) return;
      // Embedded in a scrolling homepage: only horizontal or Shift-wheel input browses prints.
      if (!e.shiftKey && Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.h : 1;
      const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * unit;
      if (!this.wheelMode) {
        this.wheelMode = true;
        this.wheelTarget = this.pos;
        this.wheelFrom = Math.round(this.target);
        this.wheelCommitted = false;
      } else if (this.wheelCommitted) {
        // scrolling again while settling: continue from the committed entry
        this.wheelFrom = this.wheelTarget;
        this.wheelCommitted = false;
      }
      const max = this.sheets.length - 1;
      // one mouse-wheel notch is about a third of an entry (enough to step);
      // trackpads stream small deltas that add up
      this.wheelTarget = Math.min(max + 0.18, Math.max(-0.18, this.wheelTarget + d / (this.pxPerIndex() * 0.62)));
      this.wheelAt = performance.now();
      this.setHover("none");
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    el.addEventListener("pointerleave", onLeave);
    this.unbindInput = () => {
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("wheel", onWheel);
    };
  }

  private startDrag(e: PointerEvent) {
    this.dragging = true;
    this.wheelMode = false;
    this.setHover("none");
    this.vel = 0;
    this.canvas.setPointerCapture?.(e.pointerId);
    document.body.classList.add("is-dragging");
  }

  private rubber(raw: number) {
    const max = this.sheets.length - 1;
    if (raw < 0) return -0.45 * (1 - Math.exp(raw / 0.45));
    if (raw > max) return max + 0.45 * (1 - Math.exp(-(raw - max) / 0.45));
    return raw;
  }

  private setHover(h: "none" | "open" | "side") {
    if (h === this.hover) return;
    this.hover = h;
    this.onHover?.(h);
  }
  onHover?: (h: "none" | "open" | "side") => void;

  private updateHover(cx: number, cy: number) {
    const i = this.pick(cx, cy);
    if (i < 0) this.setHover("none");
    else this.setHover(i === this.target && Math.abs(this.pos - this.target) < 0.02 ? "open" : "side");
  }

  private handleClick(cx: number, cy: number) {
    const i = this.pick(cx, cy);
    if (i < 0) return;
    const settled = Math.abs(this.pos - this.target) < 0.12;
    if (i === this.target && settled) this.open();
    else this.goTo(i);
  }

  // ---------------------------------------------------------------- commands
  goTo(i: number) {
    if (store.get().phase !== "browsing") return;
    this.wheelMode = false;
    this.target = Math.max(0, Math.min(this.sheets.length - 1, i));
    store.set({ index: this.target });
  }
  step(d: number) {
    this.goTo(Math.round(this.target) + d);
  }

  private setPhase(p: Phase) {
    store.set({ phase: p });
  }

  private prepareFold(i: number) {
    const sh = this.sheets[i];
    (this.foldMat as THREE.MeshStandardMaterial).map = sh.photo;
    this.reflMat.map = sh.photo;
    this.reflUniforms.uBack.value = sh.back;
    this.foldUniforms.uBack.value = sh.back;
    this.fold.setProgress(0);
  }

  /** open the centred print: fold it into a boat and set it on the water */
  open() {
    if (this.entries[Math.round(this.target)]?.comingSoon) return;
    const st = store.get();
    if (st.phase !== "browsing") return;
    const i = Math.round(this.target);
    // nearly settled is good enough: finish the last hair of the snap instantly
    if (Math.abs(this.pos - i) > 0.12) { this.goTo(i); return; }
    this.pos = this.target = i;
    this.vel = 0;
    if (this.onOpen) {
      this.onOpen(i, this.sheets[i].photo.image as HTMLCanvasElement);
      return;
    }
    this.prepareFold(i);
    this.boat.visible = true;
    this.boatMix = 0; this.boatLift = 0; this.boatDX = 0; this.foldProgress = 0; this.bob = 0;
    store.set({ reading: i, index: i, landed: false });
    this.setPhase("folding");
    this.setHover("none");
    this.tl?.kill();

    if (st.reduced) {
      // reduced motion: no folding choreography, a short cross-fade instead
      const tl = (this.tl = gsap.timeline());
      tl.to(this.canvas, { opacity: 0, duration: 0.2 })
        .add(() => {
          this.away = 1; this.camMix = 1; this.foldProgress = 1; this.boatMix = 1;
          this.water.uniforms.uReveal.value = 1; this.bob = 1;
          this.water.uniforms.uRipple.value.set(0, 0, -100, 0);
        })
        .to(this.canvas, { opacity: 1, duration: 0.25 })
        .add(() => { store.set({ landed: true }); this.setPhase("reading"); });
      return;
    }

    const tl = (this.tl = gsap.timeline());
    tl.to(this, { away: 1, duration: 0.6, ease: "power3.in" }, 0)
      .to(this, { foldProgress: 1, duration: 1.75, ease: "none" }, 0.12)
      .to(this, { camMix: 1, duration: 1.7, ease: "power2.inOut" }, 0.25)
      .to(this.water.uniforms.uReveal, { value: 1, duration: 1.1, ease: "power1.out" }, 0.55)
      // the boat travels to its place above the water while it forms
      .fromTo(this, { boatLift: 0.34 }, { boatLift: 0.34, duration: 0.01 }, 0.2)
      .to(this, { boatMix: 1, duration: 1.45, ease: "power2.inOut" }, 0.3)
      // and settles onto the surface
      .to(this, { boatLift: 0, duration: 0.5, ease: "power2.in" }, 1.72)
      .add(() => {
        const b = this.boat.position;
        this.water.uniforms.uRipple.value.set(b.x, b.z, this.time, 0.04);
        store.set({ landed: true });
      }, 2.18)
      .to(this, { bob: 1, duration: 1.2, ease: "sine.inOut" }, 2.2)
      .add(() => this.setPhase("reading"), 2.45);
  }

  /** back to the archive: lift the boat, unfold it into the print, bring the slider back.
   * Works from any "open" phase, not just "reading" — if a sail/fold is still
   * mid-flight, snap it to a settled pose first so Back to journal is always
   * clickable. */
  close() {
    const st = store.get();
    if (st.phase !== "reading" && st.phase !== "folding" && st.phase !== "switching" && st.phase !== "unfolding") return;
    this.tl?.kill();
    const i = st.reading;
    if (st.phase !== "reading") {
      this.prepareFold(i);
      this.fold.setProgress(1);
      this.away = 1; this.camMix = 1; this.foldProgress = 1; this.boatMix = 1;
      this.boatLift = 0; this.boatDX = 0; this.bob = 1;
      this.water.uniforms.uReveal.value = 1;
    }
    this.setPhase("unfolding");
    store.set({ landed: false, lightbox: false });
    this.pos = this.target = i;
    this.vel = 0;
    const finish = () => {
      this.boat.visible = false;
      this.water.uniforms.uReveal.value = 0;
      this.away = 0; this.camMix = 0; this.boatMix = 0; this.foldProgress = 0;
      store.set({ index: i });
      this.setPhase("browsing");
    };
    if (st.reduced) {
      const tl = (this.tl = gsap.timeline());
      tl.to(this.canvas, { opacity: 0, duration: 0.2 }).add(finish).to(this.canvas, { opacity: 1, duration: 0.25 });
      return;
    }
    const tl = (this.tl = gsap.timeline({ onComplete: finish }));
    tl.to(this, { bob: 0, duration: 0.3, ease: "sine.out" }, 0)
      .to(this, { boatLift: 0.3, duration: 0.45, ease: "power2.out" }, 0.05)
      .to(this, { boatMix: 0, duration: 1.1, ease: "power2.inOut" }, 0.3)
      .to(this, { foldProgress: 0, duration: 1.15, ease: "none" }, 0.32)
      .to(this, { camMix: 0, duration: 1.15, ease: "power2.inOut" }, 0.25)
      .to(this.water.uniforms.uReveal, { value: 0, duration: 0.7, ease: "power1.in" }, 0.3)
      .to(this, { away: 0, duration: 0.6, ease: "power3.out" }, 1.0);
  }

  /** next entry: the boat sails out to the right, the next print's boat sails in from the left */
  nextEntry() { this.switchEntry(1); }
  /** previous entry: the mirror image — sails out left, the previous print sails in from the right */
  prevEntry() { this.switchEntry(-1); }

  private switchEntry(dir: 1 | -1) {
    const st = store.get();
    if (st.phase !== "reading") return;
    const n = (st.reading + dir + this.entries.length) % this.entries.length;
    this.setPhase("switching");
    store.set({ landed: false });
    this.tl?.kill();
    const swap = () => {
      this.prepareFold(n);
      this.fold.setProgress(1);
      this.pos = this.target = n;
      store.set({ reading: n, index: n });
    };
    if (st.reduced) {
      const tl = (this.tl = gsap.timeline());
      tl.to(this.canvas, { opacity: 0, duration: 0.2 }).add(swap).to(this.canvas, { opacity: 1, duration: 0.25 })
        .add(() => { store.set({ landed: true }); this.setPhase("reading"); });
      return;
    }
    const tl = (this.tl = gsap.timeline());
    // the wake trail: record where each leg of the sail begins, and hold it
    // at full strength (uWakeT far in the future, so the fade term is 0)
    // until the boat settles at the end.
    // `landed` (which triggers the entry text reveal) fires only once boatDX
    // has settled to 0, so the title's reveal never runs while the boat is
    // still moving.
    // dir flips which way the boat exits/enters: nextEntry sails out right
    // (+2.6) and the new boat sails in from the left; prevEntry mirrors it.
    tl.add(() => {
        this.water.uniforms.uWakeA.value.set(this.boatTarget.x, this.boatTarget.z);
        this.water.uniforms.uWakeT.value = this.time + 1e6;
      }, 0)
      .to(this, { boatDX: 2.6 * dir, duration: 1.75, ease: "power2.in" }, 0)
      .add(swap, 1.75)
      .set(this, { boatDX: -2.6 * dir }, 1.75)
      .add(() => {
        // the new boat sails in from the opposite side: a fresh trail for this leg
        this.water.uniforms.uWakeA.value.set(this.boatTarget.x - 2.6 * dir, this.boatTarget.z);
      }, 1.75)
      .to(this, { boatDX: 0, duration: 2.5, ease: "power3.out" }, 1.8)
      // power3.out makes the boat look stopped well before the tween ends —
      // ~1.1s in it's covered ~85% and is barely creeping, so the "arrived"
      // ripple (and the wake starting to fade) fires there, centred on its
      // resting spot, instead of at the mathematical end a full second later
      .add(() => {
        this.water.uniforms.uRipple.value.set(this.boatTarget.x, this.boatTarget.z, this.time, 0.026);
        this.water.uniforms.uWakeT.value = this.time;
      }, 2.9)
      .add(() => { store.set({ landed: true }); }, 4.3)
      .add(() => this.setPhase("reading"), 4.55);
  }
}
