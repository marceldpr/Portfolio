import { ENTRIES } from "./content/entries";
import { store } from "./lib/store";
import { Stage } from "./scene/Stage";

export function mountWork(root: HTMLElement, options: {
  initialIndex?: number;
  openCase?: (entry: typeof ENTRIES[number], image: HTMLCanvasElement, bounds: DOMRect) => void;
} = {}) {
  const holder = root.querySelector<HTMLElement>(".work-canvas")!;
  const fallback = root.querySelector<HTMLElement>(".work-fallback")!;
  const caption = root.querySelector<HTMLElement>(".work-caption")!;
  const captionButton = root.querySelector<HTMLButtonElement>(".work-caption-open")!;
  const company = root.querySelector<HTMLElement>(".work-caption-company")!;
  const impact = root.querySelector<HTMLElement>(".work-caption-impact");
  const detail = root.querySelector<HTMLElement>(".work-detail")!;
  const title = root.querySelector<HTMLElement>(".work-detail-title")!;
  const kicker = root.querySelector<HTMLElement>(".work-detail-company")!;
  const summary = root.querySelector<HTMLElement>(".work-detail-summary")!;
  const link = root.querySelector<HTMLAnchorElement>(".work-case-link")!;
  const back = root.querySelector<HTMLButtonElement>(".work-back")!;
  const cursor = root.querySelector<HTMLElement>(".work-cursor")!;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  holder.append(canvas);
  const stage = new Stage(canvas, ENTRIES, root.dataset.arrangement === "diagonal" ? "diagonal" : "arc");
  if (options.initialIndex !== undefined) stage.pos = stage.target = options.initialIndex;
  if (options.openCase) stage.onOpen = (index, image) => {
    const rect = holder.getBoundingClientRect();
    const edges = stage.sheetEdgesPx();
    const width = rect.width - edges.left - edges.right;
    const bounds = new DOMRect(rect.left + edges.left, rect.top + stage.sheetBottomPx() - width, width, width);
    options.openCase?.(ENTRIES[index], image, bounds);
    // The DOM snapshot now owns this image during the page transition.
    if (document.documentElement.classList.contains("case-flip")) {
      stage.sheets[index].mesh.visible = false;
    }
  };
  const lifetime = new AbortController();
  const { signal } = lifetime;
  window.addEventListener("pageshow", () => {
    stage.sheets.forEach(sheet => { sheet.mesh.visible = true; });
  }, { signal });
  let ready = false;
  let failed = false;
  let disposed = false;
  let lastReading = -1;
  let lastPhase = "loading";
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  store.set({ reduced: preference.matches, index: stage.pos, reading: stage.pos });

  function renderUI() {
    const state = store.get();
    root.dataset.phase = state.phase;
    root.dataset.landed = String(state.landed);
    const browsing = state.phase === "loading" || state.phase === "browsing";
    caption.hidden = !ready || !browsing;
    detail.hidden = browsing;
    detail.inert = !state.landed;
    const entry = ENTRIES[state.index];
    captionButton.textContent = entry.title;
    captionButton.disabled = Boolean(entry.comingSoon);
    captionButton.setAttribute("aria-label", `${entry.comingSoon ? "Coming soon" : "Open project"}: ${entry.title}`);
    cursor.textContent = entry.comingSoon ? "Coming soon" : "Open project";
    company.textContent = entry.company;
    if (impact) impact.textContent = entry.impact;
    if (lastReading !== state.reading) {
      lastReading = state.reading;
      const project = ENTRIES[state.reading];
      title.replaceChildren(...project.title.split(" ").map((word, index) => {
        const mask = document.createElement("span");
        const text = document.createElement("span");
        text.textContent = word;
        text.style.setProperty("--word-index", String(index));
        mask.append(text, "\u00a0");
        return mask;
      }));
      kicker.textContent = `${project.company} / ${project.watch}`;
      summary.textContent = project.text;
      if (project.comingSoon) {
        link.removeAttribute("href");
        link.setAttribute("aria-disabled", "true");
        link.textContent = "Coming soon";
      } else {
        link.href = project.href;
        link.removeAttribute("aria-disabled");
        link.textContent = "Read case study";
      }
    }
    cursor.hidden = state.hover !== "open" || !browsing;
    if (state.phase === "reading" && lastPhase !== "reading") back.focus({ preventScroll: true });
    lastPhase = state.phase;
  }

  stage.onLayout = () => {
    root.style.setProperty("--work-caption-top", `${Math.round(stage.sheetBottomPx() + 18)}px`);
    const edges = stage.sheetEdgesPx();
    const imageSize = holder.clientWidth - edges.left - edges.right;
    root.style.setProperty("--work-image-size", `${imageSize}px`);
    root.style.setProperty("--work-image-top", `${stage.sheetBottomPx() - imageSize}px`);
    root.style.setProperty("--work-caption-left", `${Math.round(edges.left)}px`);
    root.style.setProperty("--work-caption-right", `${Math.round(edges.right)}px`);
  };
  stage.onHover = (hover) => store.set({ hover });
  const unsubscribe = store.subscribe(renderUI);
  renderUI();

  function showFallback() {
    if (failed) return;
    failed = true;
    ready = false;
    stage.dispose();
    root.dataset.fallback = "true";
    root.dataset.phase = "browsing";
    holder.hidden = true;
    fallback.hidden = false;
    caption.hidden = true;
    detail.hidden = true;
    cursor.hidden = true;
  }

  window.addEventListener("work-fallback", showFallback, { signal });

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    showFallback();
    window.dispatchEvent(new Event("work-fallback"));
  }, { signal });
  captionButton.addEventListener("click", () => stage.open(), { signal });
  back.addEventListener("click", () => { stage.close(); root.focus({ preventScroll: true }); }, { signal });
  root.addEventListener("pointermove", (event) => {
    const rect = root.getBoundingClientRect();
    cursor.style.setProperty("--cursor-x", `${event.clientX - rect.left}px`);
    cursor.style.setProperty("--cursor-y", `${event.clientY - rect.top}px`);
  }, { signal });
  root.addEventListener("pointerleave", () => { cursor.hidden = true; }, { signal });
  root.addEventListener("keydown", (event) => {
    if (!ready) return;
    const phase = store.get().phase;
    const interactive = (event.target as HTMLElement).closest("a, button");
    if (event.key === "Escape") {
      stage.close();
      root.focus({ preventScroll: true });
    } else if (phase === "browsing") {
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault(); stage.step(event.key === "ArrowRight" ? 1 : -1);
      } else if (event.key === "Home" || event.key === "End") {
        event.preventDefault(); stage.goTo(event.key === "Home" ? 0 : ENTRIES.length - 1);
      } else if (!interactive && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault(); stage.open();
      }
    } else if (phase === "reading" && !interactive) {
      if (event.key === "ArrowRight") { event.preventDefault(); stage.nextEntry(); }
      if (event.key === "ArrowLeft") { event.preventDefault(); stage.prevEntry(); }
    }
  }, { signal });
  preference.addEventListener("change", () => store.set({ reduced: preference.matches }), { signal });
  if (root.dataset.scrollProjects === "true") {
    let lastWheelAt = -Infinity;
    let lastStepAt = -Infinity;
    let lastDelta = 0;
    let gestureDelta = 0;
    let gestureConsumed = false;
    window.addEventListener("wheel", (event) => {
      if (document.documentElement.classList.contains("case-leaving")) { event.preventDefault(); return; }
      if (event.ctrlKey || event.metaKey || event.defaultPrevented) return;
      const now = performance.now();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
      const delta = (Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY) * unit;
      if (delta === 0) return;
      const magnitude = Math.abs(delta);
      const reversed = delta * lastDelta < 0;
      const renewed = magnitude >= 12 && magnitude > Math.abs(lastDelta) * 1.6;
      const sustained = magnitude >= 24 && magnitude >= Math.abs(lastDelta) * 0.9;
      if (now - lastWheelAt > 180 ||
          ((reversed || renewed) && now - lastStepAt > 250) ||
          (sustained && now - lastStepAt > 650)) {
        gestureDelta = 0;
        gestureConsumed = false;
      }
      lastWheelAt = now;
      lastDelta = delta;
      const bounds = root.getBoundingClientRect();
      const browsing = ready && store.get().phase === "browsing" && !stage.dragging;
      const inView = Math.abs(bounds.top) <= 48 && bounds.bottom >= innerHeight - 48;
      // The gesture that brings the gallery into view still belongs to the page.
      if (!browsing || !inView || document.documentElement.classList.contains("boat-transition")) {
        gestureConsumed = true;
        lastStepAt = now;
        return;
      }
      // Consume momentum after a step, including when that step reaches an end.
      if (gestureConsumed) { event.preventDefault(); return; }
      const direction = Math.sign(delta);
      const index = Math.round(stage.target);
      const settled = Math.abs(stage.pos - stage.target) < 0.01;
      if (settled && ((direction < 0 && index === 0) || (direction > 0 && index === ENTRIES.length - 1))) return;
      event.preventDefault();
      if (Math.abs(bounds.top) > 1) window.scrollTo({ top: scrollY + bounds.top, behavior: "instant" });
      if (gestureDelta * delta < 0) gestureDelta = 0;
      gestureDelta += delta;
      if (Math.abs(gestureDelta) < 24) return;
      stage.step(Math.sign(gestureDelta));
      gestureConsumed = true;
      lastStepAt = now;
    }, { passive: false, capture: true, signal });
  }
  const visibility = new IntersectionObserver(([entry]) => {
    stage.active = entry.isIntersecting && entry.intersectionRatio > 0;
    // Merely touching the viewport edge must not start a video download while
    // the visitor is still watching the origami introduction.
    stage.coversVisible = entry.intersectionRatio >= .25;
  }, { threshold: [0, .25] });
  visibility.observe(root);

  stage.init().then(() => {
    if (disposed || root.dataset.fallback === "true") return;
    ready = true;
    fallback.hidden = true;
    root.dataset.ready = "true";
    window.dispatchEvent(new Event("work-ready"));
    store.set({ phase: "browsing" });
    stage.playEntrance();
    stage.onLayout?.();
  }).catch((error: unknown) => {
    if (disposed) return;
    console.error("Selected work gallery:", error);
    showFallback();
    window.dispatchEvent(new Event("work-fallback"));
  });

  return {
    dispose() {
      disposed = true;
      lifetime.abort();
      visibility.disconnect();
      unsubscribe();
      stage.dispose();
      canvas.remove();
    },
  };
}
