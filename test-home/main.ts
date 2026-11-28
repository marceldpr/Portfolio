import { mountScene } from "./scene/mount-scene";

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing hero element: ${selector}`);
  return element;
}

const scene = mountScene({
  story: required<HTMLElement>(".story"),
  stage: required<HTMLElement>(".poster"),
  artwork: required<HTMLCanvasElement>(".artwork"),
  canvas: required<HTMLCanvasElement>(".scene"),
  dividers: required<SVGSVGElement>(".dividers"),
  hint: required<HTMLElement>(".hint"),
  header: required<HTMLElement>(".header"),
  sceneClass: "has-scene",
});

if (import.meta.hot) import.meta.hot.dispose(() => scene.dispose());


const work = required<HTMLElement>(".selected-work");
let workController: { dispose(): void } | undefined;
let disposed = false;
const workObserver = new IntersectionObserver(async ([entry]) => {
  if (!entry.isIntersecting) return;
  workObserver.disconnect();
  const { mountWork } = await import("./work");
  if (!disposed) workController = mountWork(work);
}, { rootMargin: "500px" });
workObserver.observe(work);
if (import.meta.hot) import.meta.hot.dispose(() => {
  disposed = true;
  workObserver.disconnect();
  workController?.dispose();
});
