import { createScene } from "./scene";
import { introDuration, paintProjection, type Caption, type Palette } from "./projection";
import { clamp } from "./clamp";
import { makeTextMotion } from "./text-motion";

export type SceneElements = {
  /** The tall scroll track; its scroll progress drives the camera. */
  story: HTMLElement;
  /** The sticky full-window stage inside it. */
  stage: HTMLElement;
  /** 2D poster canvas: the texture for the scene, and the fallback without WebGL or with reduced motion. */
  artwork: HTMLCanvasElement;
  /** WebGL canvas. */
  canvas: HTMLCanvasElement;
  dividers: SVGSVGElement;
  hint: HTMLElement;
  header: HTMLElement;
  /** Class set on the story while the 3D scene runs (one camera move in a 210svh track). */
  sceneClass: string;
};

export function mountScene({ story, stage, artwork, canvas, dividers, hint, header, sceneClass }: SceneElements) {
  const root = document.documentElement;
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  const ctx = artwork.getContext("2d");
  const textMotion = makeTextMotion(preference);
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const size = new ResizeObserver(schedule);

  let scene: ReturnType<typeof createScene> | undefined;
  let contextLost = false;
  let ready = false;
  let attempted = false;
  let palette: Palette | undefined;
  let width = 0;
  let height = 0;
  let dirty = true;
  let introStart: number | undefined;
  let entering = false;
  let frame = 0;
  let lastTime: number | undefined;
  let progress: number | undefined;

  function refreshTheme() {
    const css = getComputedStyle(root);
    palette = {
      dark: root.dataset.theme !== "light",
      background: css.getPropertyValue("--bg-primary").trim(),
      ink: css.getPropertyValue("--text-primary").trim(),
      accent: css.getPropertyValue("--accent").trim(),
    };
    scene?.setPalette(palette);
    dirty = true;
    schedule();
  }

  function schedule() {
    if (!frame && ready && palette && !signal.aborted) frame = requestAnimationFrame(render);
  }

  function render(now: number) {
    frame = 0;
    const dt = lastTime === undefined ? 16.7 : Math.min(50, now - lastTime);
    lastTime = now;
    if (document.hidden || !ctx || !palette) return;

    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    const canOrbit = scene && !contextLost && !preference.matches;
    // The overlay must participate in layout before measuring its projection frame.
    canvas.hidden = !canOrbit;
    dividers.toggleAttribute("hidden", !canOrbit);
    if (w !== width || h !== height) {
      width = w;
      height = h;
      if (canOrbit) scene?.resize(w, h);
      dirty = true;
    }

    // Scroll progress through the track, 0 at the top and 1 at the bottom.
    const target = canOrbit ? clamp(-story.getBoundingClientRect().top / Math.max(1, story.offsetHeight - window.innerHeight)) : 0;
    introStart ??= now;
    const elapsed = preference.matches || target > 0.004 ? Infinity : now - introStart;
    if (elapsed >= introDuration) introStart = -Infinity;
    let caption: Caption | undefined;
    if (dirty || elapsed < introDuration || entering) {
      caption = paintProjection(artwork, ctx, w, h, palette, elapsed);
      dirty = false;
      stage.classList.add("is-painted");
    }
    entering = elapsed < introDuration;
    progress ??= target;
    const delta = target - progress;
    // The camera eases after the scroll (time constant 66 ms).
    progress = Math.abs(delta) < 0.00028 ? target : progress + delta * (1 - Math.exp(-dt / 66));

    if (canOrbit) scene?.render(progress, caption);
    artwork.hidden = Boolean(canOrbit);
    hint.hidden = !canOrbit;
    hint.style.opacity = String(Math.max(0, 1 - progress / 0.14));
    if (entering || progress !== target) schedule();
  }

  function updateScene() {
    const enable = ready && ctx && !contextLost && !preference.matches;
    if (enable && !attempted) {
      attempted = true;
      try {
        scene = createScene(canvas, artwork, dividers);
        if (palette) scene.setPalette(palette);
      } catch {
        // The flat poster is still available if WebGL cannot start.
      }
    }
    story.classList.toggle(sceneClass, Boolean(enable && scene));
    width = 0;
    dirty = true;
    schedule();
  }

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    contextLost = true;
    updateScene();
  }, { signal });
  canvas.addEventListener("webglcontextrestored", () => {
    contextLost = false;
    updateScene();
  }, { signal });
  preference.addEventListener("change", updateScene, { signal });
  document.addEventListener("visibilitychange", schedule, { signal });
  window.addEventListener("scroll", schedule, { passive: true, signal });
  size.observe(stage);

  Promise.allSettled([document.fonts.load('700 120px "Inter"'), document.fonts.load('400 32px "Inter"')]).then(() => {
    if (signal.aborted) return;
    ready = true;
    updateScene();
    refreshTheme();
    textMotion.reveal(header);
  });

  return {
    refreshTheme,
    dispose() {
      lifetime.abort();
      size.disconnect();
      cancelAnimationFrame(frame);
      textMotion.destroy();
      scene?.dispose();
    },
  };
}
