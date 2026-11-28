// The actual Copilot artwork supplies both its silhouette and final colors.
// A domain-warped ink bloom reveals it from the point where the rays make contact.
const vertexShader = `
  uniform vec2 uViewport;
  uniform vec4 uRect;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec2 pixel = uRect.xy + vec2(uv.x, 1.0 - uv.y) * uRect.zw;
    gl_Position = vec4(pixel / uViewport * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
  }
`;
const fragmentShader = `
  precision highp float;
  uniform sampler2D uArtwork;
  uniform float uFill, uTime, uMotion;
  varying vec2 vUv;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 345.45));
    p += dot(p, p + 34.345);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    mat2 turn = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      value += amplitude * noise(p);
      p = turn * p * 2.03 + 11.7;
      amplitude *= 0.5;
    }
    return value;
  }
  void main() {
    vec2 uv = vUv;
    vec3 artwork = texture2D(uArtwork, uv).rgb;
    float silhouette = 1.0 - smoothstep(0.82, 0.94, min(artwork.r, min(artwork.g, artwork.b)));
    if (silhouette < 0.001 || uFill < 0.0001) discard;

    // Pigment blooms outwards from the ray's contact point. There is no empty vessel.
    float settling = 1.0 - smoothstep(0.7, 1.0, uFill);
    float time = uTime * 0.12 * uMotion;
    vec2 flow = vec2(fbm(uv * 4.0 + vec2(time, 2.0)), fbm(uv * 4.0 + vec2(7.0, -time)));
    vec2 warped = uv + (flow - 0.5) * 0.2;
    float cloud = fbm(uv * 9.0 + flow * 3.0 - vec2(time * 0.4, 0.0));
    float grain = fbm(uv * 31.0 + flow * 4.0);
    float front = length((warped - vec2(0.08, 0.5)) * vec2(1.0, 0.94));
    front += (cloud - 0.5) * 0.23 + (grain - 0.5) * 0.035;
    float radius = mix(0.02, 1.38, uFill);
    float spread = 1.0 - smoothstep(radius - 0.016, radius + 0.012, front);
    spread = mix(spread, 1.0, smoothstep(0.94, 1.0, uFill));

    // Darker pigment gathers at the advancing, feathered edge, then settles to the artwork.
    float edge = exp(-abs(front - radius) * 34.0) * settling;
    vec3 ink = artwork * (1.0 - edge * 0.2);
    ink *= 1.0 + (cloud - 0.5) * 0.24 * settling;
    ink += (grain - 0.5) * 0.035 * settling;
    float alpha = silhouette * spread;
    gl_FragColor = vec4(ink * alpha, alpha);
  }
`;

export async function createInkLogo(THREE, scene, viewport) {
  const texture = await new THREE.TextureLoader().loadAsync(new URL('../img/test-3/copilot-logo-color.png', import.meta.url).href);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  const uniforms = {
    uViewport: viewport,
    uRect: { value: new THREE.Vector4() },
    uArtwork: { value: texture },
    uFill: { value: 0 },
    uTime: { value: 0 },
    uMotion: { value: 1 },
  };
  const geometry = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms,
    transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  scene.add(mesh);
  return {
    rect: uniforms.uRect, fill: uniforms.uFill, time: uniforms.uTime,
    motion: uniforms.uMotion,
    dispose() { geometry.dispose(); material.dispose(); texture.dispose(); },
  };
}
