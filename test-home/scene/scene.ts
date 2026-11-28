import * as T from "three";
import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import { buildSculpture } from "./architecture";
import { createFraming } from "./framing";
import { createDividers } from "./dividers";
import type { Caption, Palette } from "./projection";
import markSVG from "../assets/mark.svg?raw";

// The sculpture: every surface is printed with the poster canvas, projected from the front camera,
// so the front view reads as the flat poster and any other angle shows the pieces it was cut from.

export function createScene(canvas: HTMLCanvasElement, artwork: HTMLCanvasElement, dividerElement: SVGSVGElement) {
  // Use Marcel's actual monogram as the sculpture's cut-out.
  const marks = new SVGLoader().parse(markSVG).paths.flatMap((path) =>
    path.toShapes().map((shape) => new T.Path(shape.getPoints(24).map((point) =>
      new T.Vector2((point.x - 13) * .106, (13 - point.y) * .106),
    ))),
  );

  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
  const world = new T.Scene();
  const camera = new T.PerspectiveCamera(40, 1, .2, 150);
  const projector = new T.PerspectiveCamera(40, 1, 4, 120);
  const framing = createFraming(camera, projector);
  const dividers = createDividers(dividerElement, canvas, projector, framing.focusDistance);
  const print = new T.CanvasTexture(artwork);
  print.colorSpace = T.SRGBColorSpace;
  print.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const projectionDepth = new T.DepthTexture(1, 1, T.UnsignedIntType);
  const depthTarget = new T.WebGLRenderTarget(1, 1, { depthTexture: projectionDepth });
  const depthMaterial = new T.MeshDepthMaterial();
  const background = new T.Color();
  world.background = background;
  const shared = {
    artwork: { value: print },
    projectionDepth: { value: projectionDepth },
    caption: { value: new T.Vector4() },
    accent: { value: new T.Color() },
    projectorMatrix: { value: new T.Matrix4() },
    projectorPosition: { value: projector.position },
    background: { value: background },
    reveal: { value: 0 },
    dark: { value: 1 },
  };

  function material(studio: boolean) {
    return new T.ShaderMaterial({
      uniforms: { ...shared, studio: { value: studio } },
      vertexShader: `
        uniform mat4 projectorMatrix;
        varying vec4 printClip;
        varying vec3 worldNormal, worldPosition;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.);
          worldPosition = world.xyz;
          worldNormal = mat3(modelMatrix) * normal;
          printClip = projectorMatrix * world;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: `
        uniform sampler2D artwork, projectionDepth;
        uniform vec3 background, projectorPosition, accent;
        uniform vec4 caption;
        uniform float reveal, dark;
        uniform bool studio;
        varying vec4 printClip;
        varying vec3 worldNormal, worldPosition;

        float distanceFromDepth(float depth) {
          return 480. / (120. - 116. * depth);
        }

        void main() {
          vec3 uvz = printClip.xyz / printClip.w * .5 + .5;
          // Sample before branching so anisotropic filtering has defined derivatives.
          vec4 ink = texture2D(artwork, uvz.xy);
          float bias = .035 + min(fwidth(printClip.w), .075);
          // Keep the accent on every surface, but only print the caption on the first surface hit.
          if (all(greaterThan(uvz.xy, caption.xy)) && all(lessThan(uvz.xy, caption.zw))) {
            float hit = distanceFromDepth(texture2D(projectionDepth, uvz.xy).r);
            float occluded = smoothstep(bias, bias + .08, printClip.w - hit);
            ink.rgb = mix(ink.rgb, accent, occluded * smoothstep(.0, .20, reveal));
          }
          vec3 N = normalize(worldNormal);
          bool inside = printClip.w > 0. && all(greaterThanEqual(uvz, vec3(0.)))
            && all(lessThanEqual(uvz, vec3(1.)));
          float facing = dot(N, normalize(projectorPosition - worldPosition));
          float printed = inside ? mix(1., smoothstep(-.035, .025, facing), reveal) : 0.;

          vec3 eye = normalize(cameraPosition - worldPosition);
          vec3 light = normalize(vec3(-.56, .82, .49));
          float diffuse = max(0., dot(N, light));
          float rim = pow(1. - max(0., dot(N, eye)), 3.);
          float glint = pow(max(0., dot(N, normalize(light + eye))), 27.);
          float white = .65 + .305 * diffuse + .023 * glint;
          float black = .00084 + .0105 * diffuse * diffuse + .0055 * rim + .016 * glint;
          vec3 side = vec3(mix(white, black, dark));
          if (studio) {
            vec2 foot = (worldPosition.xz - vec2(0., .10)) / vec2(5.22, 3.25);
            float contact = exp(-3. * dot(foot, foot)) * (1. - smoothstep(0., .15, worldPosition.y));
            side = mix(background, vec3(mix(.77, .011, dark)), contact * .66);
          }
          vec3 body = mix(background, side, reveal);
          vec3 pigment = mix(ink.rgb, ink.rgb * (.69 + .31 * diffuse), reveal * (studio ? .14 : .72));
          gl_FragColor = vec4(mix(body, pigment, ink.a * printed), 1.);
          #include <colorspace_fragment>
        }
      `,
    });
  }

  buildSculpture(world, material(false), material(true), marks);

  function resize(w: number, h: number) {
    renderer.setPixelRatio(Math.min(devicePixelRatio, w / h < .82 ? 1.45 : 1.75));
    renderer.setSize(w, h, false);
    framing.resize(w / h);
    dividers.resize();
    shared.projectorMatrix.value.multiplyMatrices(projector.projectionMatrix, projector.matrixWorldInverse);
    const density = 2200 / Math.max(w, h);
    depthTarget.setSize(Math.max(1, Math.round(w * density)), Math.max(1, Math.round(h * density)));
    world.overrideMaterial = depthMaterial;
    renderer.setRenderTarget(depthTarget);
    renderer.render(world, projector);
    renderer.setRenderTarget(null);
    world.overrideMaterial = null;
  }

  function setPalette(palette: Palette) {
    background.set(palette.background);
    shared.accent.value.set(palette.accent);
    shared.dark.value = Number(palette.dark);
  }

  function render(progress: number, caption?: Caption) {
    if (caption) {
      print.needsUpdate = true;
      shared.caption.value.fromArray(caption);
    }
    shared.reveal.value = framing.setProgress(progress);
    dividers.render(camera, progress);
    renderer.render(world, camera);
  }

  function dispose() {
    dividers.dispose();
    const materials = new Set<T.Material>();
    world.traverse((object) => {
      if (!(object instanceof T.Mesh)) return;
      object.geometry.dispose();
      materials.add(object.material as T.Material);
    });
    materials.forEach((material) => material.dispose());
    print.dispose();
    depthMaterial.dispose();
    depthTarget.dispose();
    renderer.dispose();
  }

  return { resize, setPalette, render, dispose };
}
