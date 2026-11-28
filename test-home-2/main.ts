import { mountBoatHero } from "./boat-hero";
import { mountFooterWater } from "./footer-water";
import { mountFooterHeading } from "./footer-heading";
import { openCase, returningProject } from "./case-transition";

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing hero element: ${selector}`);
  return element;
}

// Let the opening grid continue behind the navigation; restore its opaque
// background as soon as the document scrolls beneath the sticky header.
const header = required<HTMLElement>(".site-header");
const headerEvents = new AbortController();
const syncHeader = () => { header.dataset.overHero = String(scrollY < 1); };
window.addEventListener("scroll", syncHeader, { passive: true, signal: headerEvents.signal });
window.addEventListener("pageshow", syncHeader, { signal: headerEvents.signal });
syncHeader();
if (import.meta.hot) import.meta.hot.dispose(() => headerEvents.abort());

const scene = mountBoatHero({
  story: required<HTMLElement>(".story"),
  stage: required<HTMLElement>(".poster"),
  artwork: required<HTMLCanvasElement>(".artwork"),
  canvas: required<HTMLCanvasElement>(".scene"),
});

if (import.meta.hot) import.meta.hot.dispose(() => scene.dispose());
const footer = mountFooterWater(required<HTMLElement>(".contact-footer"));
const footerHeading = mountFooterHeading(required<HTMLElement>("#contact-title"));
required<HTMLElement>("[data-footer-year]").textContent = String(new Date().getFullYear());
if (import.meta.hot) import.meta.hot.dispose(() => footer.dispose());
if (import.meta.hot) import.meta.hot.dispose(() => footerHeading.dispose());


const work = required<HTMLElement>(".selected-work");
let workController: { dispose(): void } | undefined;
let disposed = false;
const workObserver = new IntersectionObserver(async ([entry]) => {
  if (!entry.isIntersecting) return;
  workObserver.disconnect();
  const { mountWork } = await import("../test-home/work");
  if (!disposed) workController = mountWork(work, { openCase, initialIndex: returningProject() });
}, { rootMargin: "500px" });
workObserver.observe(work);
if (import.meta.hot) import.meta.hot.dispose(() => {
  disposed = true;
  workObserver.disconnect();
  workController?.dispose();
});
