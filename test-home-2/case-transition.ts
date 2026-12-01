import type { Entry } from "../test-home/work/content/entries";

let opening = false;

function reset() {
  opening = false;
  document.querySelector(".case-cover-snapshot")?.remove();
  document.documentElement.classList.remove("case-leaving", "case-flip");
}

window.addEventListener("pageshow", reset);
if (import.meta.hot) import.meta.hot.dispose(reset);

export function openCase(entry: Entry, image: HTMLCanvasElement, bounds: DOMRect) {
  if (opening) return;
  opening = true;
  const projectIndex = Number(entry.no) - 1;
  history.replaceState({ ...history.state, portfolioProject: projectIndex }, "", "#work-section");
  const href = entry.href;
  const animate = "onpagereveal" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const variant = href === "/work/copilot-agent-builder/" ? "flip" : "default";
  try {
    sessionStorage.setItem("portfolio-case-entry", JSON.stringify({ href, at: Date.now(), animate, variant }));
    sessionStorage.setItem("portfolio-case-return-project", String(projectIndex));
  } catch { /* Navigation also works when storage is disabled. */ }

  if (!animate) { location.assign(href); return; }

  // Give the WebGL print its own DOM snapshot so the browser can carry that
  // exact frame between documents, independently of the surrounding papers.
  const cover = document.createElement("canvas");
  cover.className = "case-cover-snapshot";
  cover.setAttribute("aria-hidden", "true");
  cover.width = image.width;
  cover.height = image.height;
  cover.getContext("2d")?.drawImage(image, 0, 0);
  cover.style.setProperty("--cover-left", `${bounds.left}px`);
  cover.style.setProperty("--cover-top", `${bounds.top}px`);
  cover.style.setProperty("--cover-size", `${bounds.width}px`);
  document.body.append(cover);
  document.documentElement.classList.add("case-leaving");
  if (variant === "flip") document.documentElement.classList.add("case-flip");
  requestAnimationFrame(() => requestAnimationFrame(() => location.assign(href)));
}

export function returningProject(): number {
  if (location.hash !== "#work-section") return 0;
  let index = history.state?.portfolioProject;
  try {
    if (index === undefined && document.referrer && new URL(document.referrer).pathname !== location.pathname) {
      index = Number(sessionStorage.getItem("portfolio-case-return-project"));
    }
    sessionStorage.removeItem("portfolio-case-return-project");
  } catch { /* A fresh visit starts with Copilot. */ }
  return Number.isInteger(index) && index >= 0 && index < 5 ? index : 0;
}
