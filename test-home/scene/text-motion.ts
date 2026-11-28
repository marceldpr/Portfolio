import { clamp } from "./clamp";

// Letter-by-letter rise, shared by the canvas poster (characterOpacity / characterOffset)
// and the DOM header (makeTextMotion).
const delay = 100;
const each = 30;
const duration = 700;
const offset = 0.45;
const ease = (t: number) => 1 - (1 - t) ** 4;
const easeCSS = `linear(${Array.from({ length: 49 }, (_, i) => ease(i / 48).toFixed(5)).join(",")})`;
const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("en", { granularity: "grapheme" }) : null;
export const glyphs = (text: string) =>
  segmenter ? [...segmenter.segment(text)].map(({ segment }) => segment) : [...text];

export function characterOpacity(index: number, elapsed: number) {
  return ease(clamp((elapsed - delay - index * each) / duration));
}

export function characterDuration(text: string) {
  return delay + duration + Math.max(0, glyphs(text.replace(/\s/g, "")).length - 1) * each;
}

export function characterOffset(opacity: number) {
  return offset * (1 - opacity);
}

type Group = { visible: HTMLElement; characters: HTMLElement[] };

export function makeTextMotion(preference: MediaQueryList) {
  const scopes = new WeakMap<Element, Group[]>();
  const animations = new Set<Animation>();
  const running = new WeakMap<Element, Animation>();
  const easing = CSS.supports("animation-timing-function", easeCSS) ? easeCSS : "cubic-bezier(.165,.84,.44,1)";

  function animate(nodes: HTMLElement[], mode: "fade" | "motion") {
    for (const [index, node] of nodes.entries()) {
      running.get(node)?.cancel();
      const animation = mode === "fade"
        ? node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out", fill: "backwards" })
        : node.animate([{ opacity: 0, transform: "translateY(.45em)" }, { opacity: 1, transform: "translateY(0)" }],
          { duration, delay: delay + index * each, easing, fill: "backwards" });
      animations.add(animation);
      running.set(node, animation);
      animation.finished.then(() => animations.delete(animation), () => animations.delete(animation));
    }
  }

  function split(node: Text): Group {
    const text = node.data;
    const wrapper = document.createElement("span");
    wrapper.className = "motion-value";
    const readable = document.createElement("span");
    readable.className = "sr-only";
    readable.textContent = text;
    const visible = document.createElement("span");
    visible.setAttribute("aria-hidden", "true");
    const characters: HTMLElement[] = [];
    for (const token of text.split(/(\s+)/)) {
      if (!token) continue;
      if (!token.trim()) {
        visible.append(token);
        continue;
      }
      const word = document.createElement("span");
      word.className = "motion-word";
      for (const glyph of glyphs(token)) {
        const char = document.createElement("span");
        char.className = "motion-char";
        char.textContent = glyph;
        word.append(char);
        characters.push(char);
      }
      visible.append(word);
    }
    wrapper.append(readable, visible);
    node.replaceWith(wrapper);
    return { visible, characters };
  }

  function play({ visible, characters }: Group) {
    if (preference.matches) animate([visible], "fade");
    else animate(characters, "motion");
  }

  function reveal(scope: Element | null, again = false) {
    if (!scope || typeof Element.prototype.animate !== "function") return;
    const previous = scopes.get(scope);
    if (previous && !again) return;
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const text = node as Text;
        return text.data.trim() && !text.parentElement?.closest('[aria-hidden="true"], .sr-only, .motion-value, [hidden]')
          ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    const groups = [...(previous ?? []).filter(({ visible }) => scope.contains(visible)), ...nodes.map(split)];
    scopes.set(scope, groups);
    for (const group of groups) play(group);
  }

  function stop() {
    for (const animation of animations) animation.cancel();
    animations.clear();
  }
  preference.addEventListener("change", stop);
  return { reveal, destroy() { stop(); preference.removeEventListener("change", stop); } };
}
