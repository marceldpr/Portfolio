// Aurora Stream ribbon adapted for the Copilot hero.
// Reference: https://motionin.design/gallery/aurora
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { createInkLogo } from './copilot-ink.js';

const config = {
  "scale": 1.18,
  "offsetX": 0.02,
  "offsetY": 0.04,
  "rotX": 0.6,
  "rotY": -0.86,
  "rotZ": 0.16,
  "fov": 46.0,
  "cameraZ": 2.35,
  "autoRotateY": 0.0,
  "autoRotateX": 0.0,
  "camPanX": 0.0,
  "camPanY": 0.0,
  "speed": 0.78,
  "sway": 0.4,
  "flow": 0.21,
  "swayAmpA": 0.16,
  "swayFreqA": 1.8,
  "swaySpeedA": 0.3,
  "swayAmpB": 0.05,
  "swayFreqB": 4.2,
  "swaySpeedB": -0.5,
  "waveDepthFreq": 1.5,
  "waveDepthSpeed": 0.4,
  "waveYFreq": 1.4,
  "waveYSpeed": 0.22,
  "twistSwayAmp": 0.4,
  "twistSwayFreq": 0.9,
  "twistSwaySpeed": -0.3,
  "length": 1.18,
  "lineBaseX": -0.5,
  "lineSlopeX": 1.5,
  "lineBaseY": 1.02,
  "lineSlopeY": -2.04,
  "twistBase": 0.15,
  "twist": 2.7,
  "width": 0.37,
  "widthMin": 0.2,
  "taperIn": 0.07,
  "taperOut": 0.88,
  "curl": 1.2,
  "curlPower": 2.0,
  "thickness": 0.16,
  "thicknessPower": 1.0,
  "ridges": 1.0,
  "waveDepth": 0.14,
  "waveY": 0.11,
  "fiberFreq": 3215.0,
  "fineFreq": 190.0,
  "bundleScale": 70.0,
  "fiberAmount": 0.09,
  "fiberBlur": 0.08,
  "bandStart": 0.18,
  "bandEnd": 0.4,
  "bandStrength": 1.2,
  "vNuance": 0.12,
  "nuanceFreqAlong": 2.2,
  "nuanceFreqAcross": 6.5,
  "nuanceBundleFreq": 22.0,
  "rampShift": 0.0,
  "rampGamma": 1.0,
  "saturation": 1.0,
  "hueShift": 0.0,
  "rampP1": 0.16,
  "rampP2": 0.32,
  "rampP3": 0.46,
  "rampP4": 0.6,
  "rampP5": 0.8,
  "c0": "#c2dbfc",
  "c1": "#a3b0f7",
  "c2": "#c778e6",
  "c3": "#ff52a8",
  "c4": "#ff6e66",
  "c5": "#ff8f2e",
  "c6": "#ffcc66",
  "lightX": -0.18,
  "lightY": 0.5,
  "lightZ": 0.85,
  "gloss": 0.55,
  "broadAmt": 0.55,
  "broadSharpMul": 0.25,
  "tightAmt": 1.0,
  "tightSharpMul": 2.0,
  "glossSharp": 26.0,
  "glossColor": "#fffbf5",
  "light2Amt": 0.0,
  "light2X": 0.4,
  "light2Y": -0.3,
  "light2Z": 0.8,
  "crease": 0.34,
  "creasePower": 4.0,
  "edge": 1.0,
  "edgeLight": 0.0,
  "edgeWidth": 0.105,
  "edgeColor": "#ffffff",
  "volumeDark": 0.82,
  "volumeBright": 1.1,
  "ambient": 1.05,
  "opacity": 1.0
};

const vertexShader = `
  precision highp float;

  uniform float uLength, uLineBaseX, uLineSlopeX, uLineBaseY, uLineSlopeY;
  uniform float uSway, uSwayAmpA, uSwayFreqA, uPhSwayA, uSwayAmpB, uSwayFreqB, uPhSwayB;
  uniform float uWaveDepth, uWaveDepthFreq, uPhWaveDepth, uWaveY, uWaveYFreq, uPhWaveY;
  uniform float uTwistBase, uTwist, uTwistSwayAmp, uTwistSwayFreq, uPhTwistSway;
  uniform float uWidth, uWidthMin, uTaperIn, uTaperOut;
  uniform float uCurl, uCurlPower, uThickness, uThicknessPower, uRidges;
  uniform vec2 uViewport, uContactPoint, uEntryPoint;
  uniform vec4 uHeroRect;
  uniform float uExtension, uTime, uStreamWidth, uSectionBoundary;

  varying float vU;
  varying float vV;
  varying vec3  vNormal;
  varying vec3  vViewPos;
  varying vec2  vPixel;
  varying float vPath;

  vec3 centerline(float u) {
    float x = (uLineBaseX + uLineSlopeX * u) * uLength
      + uSway * (uSwayAmpA * sin(uSwayFreqA * u + uPhSwayA)
               + uSwayAmpB * sin(uSwayFreqB * u + uPhSwayB));
    float y = (uLineBaseY + uLineSlopeY * u) * uLength
      + uWaveY * sin(uWaveYFreq * u + uPhWaveY);
    float z = uWaveDepth * sin(uWaveDepthFreq * u + uPhWaveDepth);
    return vec3(x, y, z);
  }

  float twistAngle(float u) {
    return uTwistBase + uTwist * u + uSway * uTwistSwayAmp * sin(uTwistSwayFreq * u + uPhTwistSway);
  }

  float halfWidth(float u) {
    float taper = smoothstep(0.0, uTaperIn, u) * smoothstep(1.0, uTaperOut, u);
    return mix(uWidthMin, uWidth, taper);
  }

  // rounded cross-section bulge — a single dome, or pleated into uRidges leaves
  float bulge(float v) {
    if (uRidges <= 1.001) {
      return pow(max(0.0, 1.0 - v * v), 0.5 * uThicknessPower);
    }
    float a = (v * 0.5 + 0.5) * uRidges;
    float local = fract(a) * 2.0 - 1.0;
    float env = pow(max(0.0, 1.0 - v * v), 0.5);
    return pow(max(0.0, 1.0 - local * local), 0.5 * uThicknessPower) * env;
  }

  vec3 ribbonPos(float u, float v) {
    vec3 C = centerline(u);
    float du = 0.0035;
    vec3 Tn = normalize(centerline(u + du) - centerline(u - du));
    vec3 ref = vec3(0.0, 0.0, 1.0);
    vec3 side = normalize(cross(ref, Tn));
    vec3 nrm = normalize(cross(Tn, side));
    float a = twistAngle(u);
    vec3 Wd = side * cos(a) + nrm * sin(a);
    vec3 Nf = normalize(cross(Tn, Wd));
    float hw = halfWidth(u);
    vec3 p = C + v * hw * Wd;
    p += Nf * (-uCurl) * pow(abs(v), uCurlPower) * hw;   // fold / curl
    p += Nf * uThickness * bulge(v);                      // swollen body / pleats
    return p;
  }

  vec2 projectRibbon(float u, float v) {
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(ribbonPos(u, v), 1.0);
    vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
    return uHeroRect.xy + vec2(uv.x, 1.0 - uv.y) * uHeroRect.zw;
  }

  void main() {
    vPath = uv.x;
    vU = uExtension > 0.5 ? 0.55 + uv.x * 0.8 : uv.x;
    vV = uv.y * 2.0 - 1.0;
    float sourceU = uExtension > 0.5 ? 0.55 : uv.x;
    vec3 p = ribbonPos(sourceU, vV);
    float e = 0.0045;
    vec3 dpu = ribbonPos(sourceU + e, vV) - ribbonPos(sourceU - e, vV);
    vec3 dpv = ribbonPos(sourceU, min(vV + e, 1.0)) - ribbonPos(sourceU, max(vV - e, -1.0));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vViewPos = mv.xyz;
    vNormal = normalize(normalMatrix * normalize(cross(dpu, dpv)));
    vec2 pixel = projectRibbon(sourceU, vV);

    if (uExtension > 0.5) {
      // The summary stream enters independently from the left; the hero stays untouched.
      vec2 start = uEntryPoint;
      float reach = distance(start, uContactPoint);
      vec2 control1 = start + vec2(reach * 0.3, -min(reach * 0.35, 160.0));
      vec2 control2 = uContactPoint - vec2(reach * 0.3, 0.0);
      float u = uv.x;
      float t = 1.0 - u;
      vec2 center = t*t*t*start + 3.0*t*t*u*control1 + 3.0*t*u*u*control2 + u*u*u*uContactPoint;
      vec2 tangent = normalize(3.0*t*t*(control1-start) + 6.0*t*u*(control2-control1) + 3.0*u*u*(uContactPoint-control2));
      vec2 side = vec2(-tangent.y, tangent.x);
      float halfWidth = mix(uStreamWidth, uStreamWidth * 0.78, smoothstep(0.12, 1.0, u));
      float envelope = pow(sin(u * 3.14159265), 2.0);
      float sway = (sin(u * 8.0 - uTime * 1.2) * 18.0 + sin(u * 15.0 - uTime * 1.8) * 5.0) * envelope;
      float breathing = 1.0 + sin(u * 10.0 - uTime * 1.4) * 0.09 * envelope;
      vec2 crossSection = side * vV * halfWidth * breathing;
      pixel = center + crossSection + side * sway;
      vNormal = normalize(vec3(vV * 0.3, 0.2, 1.0));
    }
    if (uExtension < 0.5) {
      // Preserve the hero, then carry its ribbon smoothly out through the right edge.
      float belowHero = max(0.0, pixel.y - uSectionBoundary);
      pixel.x += belowHero * belowHero * 0.0015;
    }
    vPixel = pixel;
    vec2 clip = pixel / uViewport * vec2(2.0, -2.0) + vec2(-1.0, 1.0);
    gl_Position = vec4(clip, 0.0, 1.0);
  }

`;

const fragmentShader = `
  precision highp float;

  uniform float uOpacity, uPhFlow, uWithdraw, uHead, uExtension, uTime, uHeroTailFront;
  uniform vec2 uContactPoint, uViewport;
  uniform vec4 uCopyRect, uMediaRect;
  uniform float uSectionBoundary, uHeroLimit;
  uniform vec3  uColors[7];
  uniform float uRampP1, uRampP2, uRampP3, uRampP4, uRampP5;
  uniform float uRampShift, uRampGamma, uSaturation, uHueShift;
  uniform float uVNuance, uNuanceFreqAlong, uNuanceFreqAcross, uNuanceBundleFreq;
  uniform float uFiberFreq, uFineFreq, uBundleScale, uFiberAmount, uFiberBlur;
  uniform float uBandStart, uBandEnd, uBandStrength;
  uniform vec3  uLightDir, uLight2Dir, uGlossColor, uEdgeColor;
  uniform float uGloss, uBroadAmt, uBroadSharpMul, uTightAmt, uTightSharpMul, uGlossSharp, uLight2Amt;
  uniform float uCrease, uCreasePower, uEdge, uEdgeLight, uEdgeWidth;
  uniform float uVolumeDark, uVolumeBright, uAmbient;

  varying float vU;
  varying float vV;
  varying vec3  vNormal;
  varying vec3  vViewPos;
  varying vec2  vPixel;
  varying float vPath;

  float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    float a = hash(i), b = hash(i + vec2(1.0, 0.0)), c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  vec3 hueShift(vec3 col, float a){
    const vec3 k = vec3(0.57735);
    float cs = cos(a);
    return col * cs + cross(k, col) * sin(a) + k * dot(k, col) * (1.0 - cs);
  }

  vec3 ramp(float x) {
    vec3 c = uColors[0];
    c = mix(c, uColors[1], smoothstep(0.0,      uRampP1, x));
    c = mix(c, uColors[2], smoothstep(uRampP1,  uRampP2, x));
    c = mix(c, uColors[3], smoothstep(uRampP2,  uRampP3, x));
    c = mix(c, uColors[4], smoothstep(uRampP3,  uRampP4, x));
    c = mix(c, uColors[5], smoothstep(uRampP4,  uRampP5, x));
    c = mix(c, uColors[6], smoothstep(uRampP5,  1.0,     x));
    return c;
  }

  float fibres(float along, float across){
    float bundle = noise(vec2(across * uBundleScale, along * 2.5));
    float fine   = noise(vec2(across * uFineFreq,    along * 4.0));
    float ph = across * uFiberFreq + (bundle - 0.5) * 10.0;
    float lines = sin(ph) * 0.5 + 0.5;
    float w = fwidth(ph);
    lines = mix(lines, 0.5, clamp(w * uFiberBlur, 0.0, 1.0));
    return (bundle - 0.5) * 0.6 + (fine - 0.5) * 0.5 + (lines - 0.5) * 1.0;
  }

  void main() {
    if (uExtension > 0.5 && vPixel.y < uSectionBoundary) discard;
    // Draw above the video compositor, with a precise cutout for the cover itself.
    // This avoids Chrome leaving stale opaque rectangles around overlapping video layers.
    if (vPixel.x >= uMediaRect.x && vPixel.x <= uMediaRect.z
      && vPixel.y >= uMediaRect.y && vPixel.y <= uMediaRect.w) discard;
    float across = vV * 0.5 + 0.5;
    float along  = vU;

    // vertical (along-flow) colour nuance
    float drift  = noise(vec2(along * uNuanceFreqAlong, across * uNuanceFreqAcross));
    float bundle = noise(vec2(across * uNuanceBundleFreq, along * 1.1));
    float g = across + uRampShift
            + uVNuance * (drift - 0.5) * 2.0
            + uVNuance * 0.6 * (bundle - 0.5)
            + 0.05 * sin(along * 4.0 + uPhFlow);
    g = clamp(g, 0.0, 1.0);
    vec3 col = ramp(g);

    // ramp gamma / saturation / hue
    col = pow(max(col, 0.0), vec3(uRampGamma));
    float luma0 = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(luma0), col, uSaturation);
    col = hueShift(col, uHueShift);

    // fine silk fibres (brightness) + emphasis band
    float band = smoothstep(uBandStart - 0.02, uBandStart + 0.02, across)
               * (1.0 - smoothstep(uBandEnd - 0.02, uBandEnd + 0.02, across));
    float amt = uFiberAmount * mix(1.0, uBandStrength, band);
    col *= 1.0 + amt * fibres(along, across);

    vec3 N = normalize(vNormal);
    vec3 Vv = normalize(-vViewPos);
    float ndv = abs(dot(N, Vv));

    // volume shading — bright facing ridge, darker folds
    col *= mix(uVolumeDark, uVolumeBright, ndv);

    // gloss — broad soft sheen + tight glint (light 1) and an optional 2nd light
    vec3 H = normalize(normalize(uLightDir) + Vv);
    float nh = max(dot(N, H), 0.0);
    float broad = pow(nh, max(uGlossSharp * uBroadSharpMul, 1.0));
    float tight = pow(nh, max(uGlossSharp * uTightSharpMul, 1.0));
    col += (broad * uBroadAmt + tight * uTightAmt) * uGloss * uGlossColor;

    vec3 H2 = normalize(normalize(uLight2Dir) + Vv);
    float nh2 = max(dot(N, H2), 0.0);
    col += pow(nh2, max(uGlossSharp, 1.0)) * uLight2Amt * uGloss * uGlossColor;

    // warm fresnel fold-crease
    float crease = pow(1.0 - ndv, uCreasePower);
    col += crease * uCrease * vec3(1.0, 0.96, 0.90);

    // crisp white edge reflection on the selvedge
    float edgeProx = smoothstep(uEdge - uEdgeWidth, uEdge, abs(vV));
    col += edgeProx * uEdgeLight * uEdgeColor;

    col *= uAmbient;
    // The continuation becomes a rounder, saturated stream of the same seven colors.
    float roundness = sqrt(max(0.0, 1.0 - vV * vV));
    vec3 flowingColor = ramp(g) * (0.86 + 0.16 * roundness);
    flowingColor *= 1.0 + 0.045 * fibres(along - uTime * 0.12, across);
    flowingColor += 0.1 * pow(roundness, 14.0);
    col = mix(col, flowingColor, uExtension * smoothstep(0.0, 0.24, vPath));

    float edge = 1.0 - smoothstep(uEdge, 1.0, abs(vV));
    float ends = uExtension > 0.5 ? 1.0 : smoothstep(0.0, 0.04, vPath) * (1.0 - smoothstep(0.96, 1.0, vPath));
    float headFront = uHead * (uContactPoint.x + 2.0);
    float head = uExtension > 0.5 ? 1.0 - smoothstep(headFront - 2.0, headFront, vPixel.x) : 1.0;
    // Start withdrawal at the visible left edge, not at the offscreen source.
    // Round the trailing cap as each stream is pulled away, as in the storyboard.
    float cap = 1.0 - sqrt(max(0.0, 1.0 - vV * vV));
    float tailFront = uWithdraw * (uContactPoint.x + 24.0)
      + cap * 44.0 * smoothstep(0.0, 0.12, uWithdraw);
    float capRadius = uViewport.x * 0.07;
    float capX = vPixel.x - (uViewport.x - capRadius * 0.65);
    float roundedTop = capRadius - sqrt(max(0.0, capRadius * capRadius - capX * capX));
    float heroTailFront = uHeroTailFront + roundedTop * step(0.0, uHeroTailFront);
    float tail = uExtension > 0.5
      ? smoothstep(tailFront - 4.0, tailFront, vPixel.x)
      : smoothstep(heroTailFront - 4.0, heroTailFront, vPixel.y);
    // Soft travelling highlights make the continuation read as flowing light.
    col += uExtension * 0.07 * pow(0.5 + 0.5 * sin(vPath * 22.0 - uTime * 3.0), 12.0);
    float sectionEdge = uExtension > 0.5
      ? smoothstep(uSectionBoundary, uSectionBoundary + 24.0, vPixel.y)
      : 1.0 - smoothstep(uHeroLimit - 24.0, uHeroLimit, vPixel.y);
    float a = edge * ends * uOpacity * tail * head * sectionEdge;
    // Let the stream pass behind a soft reading area without tinting the body copy.
    vec2 reading = smoothstep(uCopyRect.xy - 48.0, uCopyRect.xy, vPixel)
      * (1.0 - smoothstep(uCopyRect.zw, uCopyRect.zw + 48.0, vPixel));
    a *= 1.0 - reading.x * reading.y * 0.96;

    gl_FragColor = vec4(col * a, a);
  }
`;

export async function initCopilotAurora({ scrollToReveal } = {}) {
  const container = document.querySelector('.t3-aurora');
  const story = document.querySelector('.t3-story');
  const hero = story?.querySelector('.t3-hero');
  const heroMedia = hero?.querySelector('.t3-hero-media');
  const summary = story?.querySelector('.t2-summary');
  const grid = summary?.querySelector('.t2-summary-grid');
  const stage = summary?.querySelector('.t3-logo-stage');
  const copy = summary?.querySelector('.t2-summary-copy');
  const body = copy?.querySelector('.t2-summary-body');
  const logo = summary?.querySelector('.t3-logo');
  if (!container || !heroMedia || !grid || !stage || !copy || !body || !logo) return;
  gsap.registerPlugin(ScrollTrigger);
  const THREE = await import('three');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: true });
  } catch {
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setClearColor(0, 0);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(config.fov, 1, .1, 100);
  camera.position.set(config.camPanX, config.camPanY, config.cameraZ);
  const geometry = new THREE.PlaneGeometry(1, 1, 420, 56);
  const uniforms = {};
  for (const [key, value] of Object.entries(config)) {
    if (typeof value === 'number') {
      uniforms[`u${key[0].toUpperCase()}${key.slice(1)}`] = { value };
    }
  }
  // These are display-space palette values, matching the ribbon's shader output.
  const colorVector = hex => {
    const value = Number.parseInt(hex.slice(1), 16);
    return new THREE.Vector3((value >> 16 & 255) / 255, (value >> 8 & 255) / 255, (value & 255) / 255);
  };
  uniforms.uColors = { value: Array.from({ length: 7 }, (_, index) => colorVector(config[`c${index}`])) };
  uniforms.uLightDir = { value: new THREE.Vector3(config.lightX, config.lightY, config.lightZ) };
  uniforms.uLight2Dir = { value: new THREE.Vector3(config.light2X, config.light2Y, config.light2Z) };
  uniforms.uGlossColor = { value: colorVector(config.glossColor) };
  uniforms.uEdgeColor = { value: colorVector(config.edgeColor) };
  const phases = {
    uPhSwayA: config.swaySpeedA,
    uPhSwayB: config.swaySpeedB,
    uPhWaveDepth: config.waveDepthSpeed,
    uPhWaveY: config.waveYSpeed,
    uPhTwistSway: config.twistSwaySpeed,
    uPhFlow: config.flow,
  };
  for (const key of Object.keys(phases)) uniforms[key] = { value: 0 };
  uniforms.uViewport = { value: new THREE.Vector2() };
  uniforms.uHeroRect = { value: new THREE.Vector4() };
  uniforms.uCopyRect = { value: new THREE.Vector4() };
  uniforms.uMediaRect = { value: new THREE.Vector4() };
  uniforms.uContactPoint = { value: new THREE.Vector2() };
  uniforms.uEntryPoint = { value: new THREE.Vector2() };
  uniforms.uSectionBoundary = { value: 0 };
  uniforms.uHeroLimit = { value: 0 };
  uniforms.uStreamWidth = { value: 110 };
  uniforms.uTime = { value: 0 };
  uniforms.uHead = { value: 0 };
  uniforms.uWithdraw = { value: 0 };
  uniforms.uHeroTailFront = { value: -24 };
  uniforms.uExtension = { value: 0 };
  const extensionUniforms = { ...uniforms, uExtension: { value: 1 } };
  const createRibbon = values => {
    const material = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms: values,
      transparent: true, premultipliedAlpha: true,
      depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(config.offsetX, config.offsetY, 0);
    mesh.rotation.set(config.rotX, config.rotY, config.rotZ);
    mesh.scale.setScalar(config.scale);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const heroRibbon = createRibbon(uniforms);
  const extension = createRibbon(extensionUniforms);
  const ink = await createInkLogo(THREE, scene, uniforms.uViewport);
  logo.dataset.ink = 'true';

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = matchMedia('(max-width: 767px)');
  const clamp = value => Math.max(0, Math.min(1, value));
  const smooth = value => { const t = clamp(value); return t*t*(3-2*t); };
  let frame = 0;
  let previousTime = 0;
  let disposed = false;
  let contextLost = false;
  let visible = true;
  let distance = 1000;
  let fillStart = 0;
  let scrollTrigger;
  let revealScrollStarted = false;
  let lastScrollPosition = scrollY;
  // Figma 16025:122503: seconds from the first automatic scroll movement.
  // Explicit tracks preserve the ray choreography; ink grows continuously after contact.
  const keyframes = {
    scroll: [[0, 0], [.25, .06], [.50, .57], [.75, .66], [1.25, .66], [1.50, 1]],
    exit: [[0, 0], [.25, .06], [.50, .42], [.75, 1]],
    head: [[0, 0], [.90, 0], [1.00, .28], [1.25, .93], [1.40, 1]],
    departure: [[0, 0], [1.65, 0], [2.15, .60], [2.30, 1]],
    tail: [[0, 0], [2.30, 0], [2.40, .20], [2.75, 1]],
    fill: [[0, 0], [1.40, 0], [3.00, 1]],
  };
  // Play the approved three-second storyboard proportionally in 0.5 seconds.
  const duration = 0.5;
  const playbackRate = 3 / duration;
  const sample = (track, time, easing = smooth) => {
    time *= playbackRate;
    for (let i = 1; i < track.length; i++) {
      const [end, value] = track[i];
      if (time > end) continue;
      const [start, previous] = track[i - 1];
      return previous + (value - previous) * easing((time - start) / (end - start));
    }
    return track[track.length - 1][1];
  };
  let transitionTime = null;
  const target = { head: 0, fill: 0, tail: 0, exit: 0, departure: 0 };
  const state = { head: 0, fill: 0, tail: 0, exit: 0, departure: 0 };
  const render = () => { if (!disposed && !contextLost) renderer.render(scene, camera); };

  // Project a coarse copy of the ribbon to locate its visible top and bottom.
  // This keeps the top-down withdrawal aligned with the visible pixels on any viewport.
  const projection = new THREE.Matrix4();
  const projected = new THREE.Vector3();
  function heroVisibleRange() {
    const phase = key => uniforms[key].value;
    const center = u => new THREE.Vector3(
      (config.lineBaseX + config.lineSlopeX * u) * config.length + config.sway *
        (config.swayAmpA * Math.sin(config.swayFreqA * u + phase('uPhSwayA')) +
         config.swayAmpB * Math.sin(config.swayFreqB * u + phase('uPhSwayB'))),
      (config.lineBaseY + config.lineSlopeY * u) * config.length +
        config.waveY * Math.sin(config.waveYFreq * u + phase('uPhWaveY')),
      config.waveDepth * Math.sin(config.waveDepthFreq * u + phase('uPhWaveDepth')),
    );
    heroRibbon.updateMatrixWorld();
    projection.copy(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(heroRibbon.matrixWorld);
    const rect = uniforms.uHeroRect.value;
    const boundary = uniforms.uSectionBoundary.value;
    const limit = Math.min(innerHeight, uniforms.uHeroLimit.value);
    let top = limit;
    let bottom = 0;
    for (let i = 0; i <= 100; i++) {
      const u = i / 100;
      const c = center(u);
      const tangent = center(u + .0035).sub(center(u - .0035)).normalize();
      const side = new THREE.Vector3(0, 0, 1).cross(tangent).normalize();
      const normal = tangent.clone().cross(side).normalize();
      const angle = config.twistBase + config.twist * u + config.sway * config.twistSwayAmp *
        Math.sin(config.twistSwayFreq * u + phase('uPhTwistSway'));
      const widthDirection = side.multiplyScalar(Math.cos(angle)).addScaledVector(normal, Math.sin(angle));
      const foldNormal = tangent.clone().cross(widthDirection).normalize();
      const taper = smooth(u / config.taperIn) * smooth((1 - u) / (1 - config.taperOut));
      const halfWidth = config.widthMin + (config.width - config.widthMin) * taper;
      for (let j = 0; j <= 12; j++) {
        const v = j / 6 - 1;
        const fold = -config.curl * Math.pow(Math.abs(v), config.curlPower) * halfWidth +
          config.thickness * Math.pow(Math.max(0, 1 - v * v), .5 * config.thicknessPower);
        projected.copy(c).addScaledVector(widthDirection, v * halfWidth).addScaledVector(foldNormal, fold).applyMatrix4(projection);
        const y = rect.y + (1 - projected.y) * .5 * rect.w;
        const below = Math.max(0, y - boundary);
        const x = rect.x + (projected.x + 1) * .5 * rect.z + below * below * .0015;
        if (x < -8 || x > innerWidth + 8 || y < -8 || y > limit + 8) continue;
        top = Math.min(top, Math.max(0, y));
        bottom = Math.max(bottom, Math.min(limit, y));
      }
    }
    return bottom > top ? [top, bottom] : [0, Math.max(0, limit)];
  }

  function updatePositions() {
    const heroRect = heroMedia.getBoundingClientRect();
    const logoRect = logo.getBoundingClientRect();
    const copyRect = copy.getBoundingClientRect();
    const bodyRect = body.getBoundingClientRect();
    const storyRect = story.getBoundingClientRect();
    visible = storyRect.bottom > 0 && storyRect.top < innerHeight;
    uniforms.uHeroRect.value.set(heroRect.left - heroRect.width * .3, heroRect.top - heroRect.height * .4, heroRect.width * 1.6, heroRect.height * 1.8);
    uniforms.uMediaRect.value.set(heroRect.left, heroRect.top, heroRect.right, heroRect.bottom);
    uniforms.uCopyRect.value.set(copyRect.left - 12, bodyRect.top - 24, copyRect.right + 12, copyRect.bottom + 12);
    const contactX = logoRect.left + logoRect.width * .08;
    const contactY = logoRect.top + logoRect.height * .5;
    uniforms.uContactPoint.value.set(contactX, contactY);
    uniforms.uEntryPoint.value.set(mobile.matches ? -90 : -160, contactY + (mobile.matches ? 120 : 200));
    uniforms.uSectionBoundary.value = summary.getBoundingClientRect().top;
    uniforms.uStreamWidth.value = mobile.matches ? 44 : 80;
    ink.rect.value.set(logoRect.left, logoRect.top, logoRect.width, logoRect.height);
    heroRibbon.visible = heroRect.bottom + heroRect.height * 2 > 0;
    container.hidden = !visible;
  }
  function paint() {
    uniforms.uHeroLimit.value = uniforms.uSectionBoundary.value + state.exit * Math.max(400, innerWidth * .45);
    uniforms.uHead.value = state.head;
    uniforms.uWithdraw.value = state.tail * 1.07;
    if (state.departure > 0 && state.departure < 1) {
      const [top, bottom] = heroVisibleRange();
      uniforms.uHeroTailFront.value = top + state.departure * (bottom - top + 24);
    } else {
      uniforms.uHeroTailFront.value = state.departure === 0 ? -24 : innerHeight + 24;
    }
    if (state.departure === 1) heroRibbon.visible = false;
    extension.visible = !reduced.matches && state.head > .001 && state.tail < .999;
    ink.fill.value = state.fill;
    ink.motion.value = reduced.matches ? 0 : 1;
    logo.toggleAttribute('data-complete', state.fill === 1);
    summary.dataset.fill = state.fill.toFixed(3);
    story.dataset.stream = state.head.toFixed(3);
    story.dataset.heroExit = state.exit.toFixed(3);
    story.dataset.departure = state.departure.toFixed(3);
    summary.dataset.absorbed = state.tail.toFixed(3);
    story.dataset.transitionTime = transitionTime === null ? 'idle' : transitionTime.toFixed(3);
    render();
  }
  function updateScroll() {
    if (disposed || contextLost) return;
    const movingDown = scrollY >= lastScrollPosition;
    lastScrollPosition = scrollY;
    const revealScrollStart = fillStart - Math.min(innerHeight * .42, 360);
    if (reduced.matches || scrollY < revealScrollStart - 120) {
      revealScrollStarted = false;
      transitionTime = null;
      target.head = 0;
      target.fill = reduced.matches ? 1 : 0;
      target.tail = 0;
      target.departure = 0;
    }
    if (transitionTime === null) {
      target.exit = 0;
    }
    // A partial gesture starts the complete timeline, not a separate contact timer.
    if (!reduced.matches && !revealScrollStarted && movingDown && scrollY >= revealScrollStart) {
      revealScrollStarted = true;
      transitionTime = 0;
      if (scrollY < fillStart && scrollToReveal) {
        // Travel keeps its original timing; hold the reading position until the
        // ink finishes so the tail of a touch gesture cannot skip the logo.
        scrollToReveal(fillStart, duration, t => sample(keyframes.scroll, t * duration));
      }
    }
    updatePositions();
    if (reduced.matches) Object.assign(state, target);
    paint();
    sync();
  }
  function tick(time) {
    const elapsed = Math.max(0, (time - previousTime) / 1000);
    const delta = Math.min(elapsed, .05);
    previousTime = time;
    if (transitionTime !== null) {
      transitionTime = Math.min(duration, transitionTime + elapsed);
      for (const key of Object.keys(target)) {
        target[key] = sample(keyframes[key], transitionTime, key === 'fill' ? clamp : smooth);
      }
      Object.assign(state, target);
    } else {
      const ease = 1 - Math.exp(-delta * 7);
      for (const key of Object.keys(state)) {
        state[key] += (target[key] - state[key]) * ease;
        if (Math.abs(state[key] - target[key]) < .0001) state[key] = target[key];
      }
    }
    updatePositions();
    const motionDelta = delta * (transitionTime !== null && transitionTime < duration ? playbackRate : 1);
    uniforms.uTime.value += motionDelta;
    ink.time.value = uniforms.uTime.value;
    for (const [key, speed] of Object.entries(phases)) {
      uniforms[key].value = (uniforms[key].value + motionDelta * config.speed * speed) % (Math.PI * 2);
    }
    paint();
    frame = requestAnimationFrame(tick);
  }
  function sync() {
    const running = visible && !document.hidden && !reduced.matches && !disposed && !contextLost;
    container.dataset.running = String(running);
    if (!running) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else if (!frame) {
      previousTime = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }
  function measure() {
    if (disposed || contextLost) return;
    summary.toggleAttribute('data-logo-transition', !reduced.matches);
    distance = Math.max(1100, innerHeight * 1.4);
    // Stacked mobile content needs no scroll runway between the logo and copy.
    const contentHeight = Math.max(stage.offsetHeight, copy.offsetHeight);
    if (mobile.matches) summary.style.removeProperty('--summary-scroll-height');
    else summary.style.setProperty('--summary-scroll-height', `${contentHeight + distance + 160}px`);
    summary.style.setProperty('--summary-copy-top', `${Math.min(120, innerHeight - copy.offsetHeight - 48)}px`);
    // Leave the summary at the storyboard's reading position below the fixed header.
    const revealTop = mobile.matches ? 120 : Math.min(320, innerHeight * .35);
    fillStart = grid.getBoundingClientRect().top + scrollY - revealTop;
    renderer.setSize(innerWidth, innerHeight, false);
    uniforms.uViewport.value.set(innerWidth, innerHeight);
    camera.aspect = heroMedia.offsetWidth * 1.6 / (heroMedia.offsetHeight * 1.8);
    camera.updateProjectionMatrix();
    updateScroll();
  }
  measure();
  scrollTrigger = ScrollTrigger.create({
    trigger: story, start: 'top top', end: 'bottom top',
    onUpdate: updateScroll, onRefresh: measure, invalidateOnRefresh: true,
  });
  const refresh = () => scrollTrigger.refresh();
  const resizeObserver = new ResizeObserver(refresh);
  resizeObserver.observe(heroMedia);
  resizeObserver.observe(copy);
  document.fonts.ready.then(() => { if (!disposed) refresh(); });
  reduced.addEventListener('change', refresh);
  mobile.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', sync);
  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    contextLost = true;
    delete logo.dataset.ink;
    summary.removeAttribute('data-logo-transition');
    sync();
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    logo.dataset.ink = 'true';
    refresh();
  });
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    disposed = true;
    sync();
    scrollTrigger.kill();
    resizeObserver.disconnect();
    reduced.removeEventListener('change', refresh);
    mobile.removeEventListener('change', refresh);
    document.removeEventListener('visibilitychange', sync);
    geometry.dispose();
    heroRibbon.material.dispose();
    extension.material.dispose();
    ink.dispose();
    renderer.dispose();
  });
}
