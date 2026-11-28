import * as THREE from "three";

/**
 * Calm, light sea. Fades into the page colour toward the horizon via alpha,
 * so the water dissolves into the paper background instead of ending at a line.
 * Gentle summed waves, a soft broad highlight, a contact shadow under the boat
 * and an expanding ripple when the boat touches down.
 */
const WAVES = /* glsl */ `
uniform float uTime;
uniform vec4 uRipple; // xz centre, start time, amplitude
uniform float uCalm;  // 0 = still (reduced motion), 1 = normal
float waveH(vec2 p) {
  float t = uTime * uCalm;
  float h = 0.0;
  h += 0.0060 * sin(dot(p, vec2(0.80, 0.60)) * 6.0 + t * 0.85);
  h += 0.0042 * sin(dot(p, vec2(-0.45, 0.89)) * 9.5 + t * 1.25);
  h += 0.0024 * sin(dot(p, vec2(0.97, -0.24)) * 16.0 + t * 1.9);
  h += 0.0013 * sin(dot(p, vec2(-0.70, -0.71)) * 27.0 + t * 2.6);
  // touch-down ripple
  float rt = uTime - uRipple.z;
  if (rt > 0.0 && rt < 6.0) {
    float r = length(p - uRipple.xy);
    // the ring is born already just outside the hull and runs out fast at
    // first, then slows — so the splash reads the instant the boat touches
    // the water instead of creeping out from under the hull a second later
    float front = 0.16 + 0.55 * sqrt(rt) + rt * 0.12;
    float env = smoothstep(front + 0.02, front - 0.22, r) * smoothstep(0.0, 0.06, r);
    h += uRipple.w * exp(-rt * 0.55) * exp(-r * 1.2) * env * sin(r * 30.0 - rt * 9.0);
  }
  return h;
}
`;

const vert = /* glsl */ `
${WAVES}
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  wp.y += waveH(wp.xz);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const frag = /* glsl */ `
${WAVES}
uniform float uReveal;
uniform vec3 uBody;
uniform vec3 uDeep;
uniform vec3 uSky;
uniform vec3 uSun;
uniform vec3 uBoat; // xz + strength
uniform vec2 uWakeA; // where the current sail began
uniform float uWakeT; // time from which the trail starts fading; far in the
                       // future while the boat is actively sailing (no fade)
uniform float uFadeNear;
uniform float uFadeFar;
varying vec3 vWorld;
void main() {
  vec2 p = vWorld.xz;
  float e = 0.004;
  float hx = waveH(p + vec2(e, 0.0)) - waveH(p - vec2(e, 0.0));
  float hz = waveH(p + vec2(0.0, e)) - waveH(p - vec2(0.0, e));
  vec3 n = normalize(vec3(-hx / (2.0 * e), 1.0, -hz / (2.0 * e)));
  vec3 v = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
  float dist = length(vWorld.xz - cameraPosition.xz);
  vec3 body = mix(uBody, uDeep, smoothstep(2.0, 9.0, dist) * 0.5);
  vec3 col = mix(body, uSky, 0.18 + 0.72 * fres);
  // soft broad highlight
  vec3 h = normalize(normalize(uSun) + v);
  float spec = pow(max(dot(n, h), 0.0), 90.0);
  float sheen = pow(max(dot(n, h), 0.0), 10.0);
  col += vec3(1.0, 0.98, 0.94) * (spec * 0.55 + sheen * 0.05);
  // contact shadow under the boat
  float bd = length(p - uBoat.xy);
  col *= 1.0 - uBoat.z * 0.22 * exp(-bd * bd / 0.05);
  // wake: a foam band along the path the boat has just sailed, from where the
  // sail began (uWakeA) to its current position (uBoat.xy, same point tracked
  // for the contact shadow). It widens slightly with distance behind the
  // bow, like a real wake, and the whole band fades once uWakeT starts
  // counting down (set the moment the boat stops).
  vec2 wakeAB = uBoat.xy - uWakeA;
  float wakeLen = length(wakeAB);
  if (wakeLen > 1e-4) {
    vec2 wakeDir = wakeAB / wakeLen;
    float along = clamp(dot(p - uWakeA, wakeDir), 0.0, wakeLen);
    float perp = length(p - (uWakeA + wakeDir * along));
    float behind = wakeLen - along;
    float width = 0.03 + 0.05 * (behind / wakeLen);
    float band = exp(-perp * perp / (width * width)) * exp(-behind * 0.45);
    float decay = exp(-max(0.0, uTime - uWakeT) * 0.6);
    col += vec3(0.98, 0.99, 1.0) * band * decay * 0.22;
  }
  // fade into the page toward the horizon
  float fade = 1.0 - smoothstep(uFadeNear, uFadeFar, dist);
  gl_FragColor = vec4(col, uReveal * fade);
  #include <colorspace_fragment>
}
`;

const lin = (hex: string) => new THREE.Color(hex);

export function createWater() {
  const geo = new THREE.PlaneGeometry(30, 30, 220, 220);
  geo.rotateX(-Math.PI / 2);
  const uniforms = {
    uTime: { value: 0 },
    uRipple: { value: new THREE.Vector4(0, 0, -100, 0) },
    uCalm: { value: 1 },
    uReveal: { value: 0 },
    uBody: { value: lin("#8e9da4") },
    uDeep: { value: lin("#7d8d96") },
    uSky: { value: lin("#e9e7e1") },
    uSun: { value: new THREE.Vector3(-0.35, 0.55, -0.75) },
    uBoat: { value: new THREE.Vector3(0, 0, 0) },
    uWakeA: { value: new THREE.Vector2(0, 0) },
    uWakeT: { value: -1000 },
    uFadeNear: { value: 3.2 },
    uFadeFar: { value: 9.5 },
  };
  const mat = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

/** CPU copy of the wave field (no ripple) so the boat can ride the same surface. */
export function waveHeight(x: number, z: number, t: number) {
  const d = (ax: number, az: number) => x * ax + z * az;
  return (
    0.006 * Math.sin(d(0.8, 0.6) * 6 + t * 0.85) +
    0.0042 * Math.sin(d(-0.45, 0.89) * 9.5 + t * 1.25) +
    0.0024 * Math.sin(d(0.97, -0.24) * 16 + t * 1.9) +
    0.0013 * Math.sin(d(-0.7, -0.71) * 27 + t * 2.6)
  );
}
