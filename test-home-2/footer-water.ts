import * as THREE from "three";
import { createWater } from "../test-home/work/scene/water";

export function mountFooterWater(footer: HTMLElement) {
  const canvas = footer.querySelector<HTMLCanvasElement>(".footer-water")!;
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.05, 60);
  const water = createWater();
  water.mesh.position.y = -0.62;
  water.uniforms.uReveal.value = 1;
  scene.add(water.mesh);
  let renderer: THREE.WebGLRenderer | undefined;
  let frame = 0;
  let visible = false;
  let time = 0;
  let previous = 0;
  let lost = false;
  const lifetime = new AbortController();

  function render(now: number) {
    frame = 0;
    if (!renderer || !visible || document.hidden || lost) return;
    if (previous) time += Math.min((now - previous) / 1000, 0.05);
    previous = now;
    water.uniforms.uTime.value = time;
    water.uniforms.uCalm.value = preference.matches ? 0 : 1;
    renderer.render(scene, camera);
    if (!preference.matches) frame = requestAnimationFrame(render);
  }

  function resize() {
    if (!renderer) return;
    renderer.setSize(footer.clientWidth, footer.clientHeight, false);
    camera.aspect = footer.clientWidth / footer.clientHeight;
    camera.position.set(0, 0.5, 4.8);
    camera.lookAt(0, -0.38, -0.4);
    camera.updateProjectionMatrix();
    schedule();
  }

  function schedule() {
    cancelAnimationFrame(frame);
    previous = 0;
    if (!visible || document.hidden || lost) return;
    if (!renderer) {
      try {
        renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
        renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
        renderer.setClearColor(0, 0);
        renderer.toneMapping = THREE.NeutralToneMapping;
        resize();
        return;
      } catch { lost = true; return; }
    }
    frame = requestAnimationFrame(render);
  }

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  });
  observer.observe(footer);
  const sizing = new ResizeObserver(resize);
  sizing.observe(footer);
  preference.addEventListener("change", schedule, { signal: lifetime.signal });
  document.addEventListener("visibilitychange", schedule, { signal: lifetime.signal });
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    lost = true;
    cancelAnimationFrame(frame);
    canvas.hidden = true;
  }, { signal: lifetime.signal });

  return { dispose() {
    lifetime.abort();
    observer.disconnect();
    sizing.disconnect();
    cancelAnimationFrame(frame);
    water.mesh.geometry.dispose();
    water.mesh.material.dispose();
    renderer?.dispose();
  } };
}
