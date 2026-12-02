import { initTextMotion } from './test-2-text-motion.js';
import { whenNearViewport } from './near-viewport.js';

const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
whenNearViewport('.ds-principles-reveal', async () => {
  const { mountPrinciplesReveal } = await import('./alana-principles-reveal.js');
  mountPrinciplesReveal(motionPreference);
});
whenNearViewport('.ds-summary-assembly', async () => {
  const { mountSummaryAssembly } = await import('./alana-summary-assembly.js');
  mountSummaryAssembly(motionPreference);
});
whenNearViewport('.mural-assembly', async () => {
  const { mountMuralAssembly } = await import('./alana-mural.js');
  mountMuralAssembly(motionPreference);
});
whenNearViewport('.illustration-scenes', async () => {
  const { mountIllustrationScenes } = await import('./alana-illustration-scenes.js');
  mountIllustrationScenes(motionPreference);
});
// Reveal each text block and image independently, including future content.
// Keep the bespoke assembly, marquee, and sequential screen animations intact.
const customMotion = '.ds-principles-reveal, .ds-summary-assembly, .mural-canvas, .illustration-scenes-canvas, .sticker-marquee, .product-screens';
document.querySelectorAll('[data-reveal]').forEach((element) => {
  if (!element.matches('.product-screens')) element.removeAttribute('data-reveal');
});
const revealCandidates = document.querySelectorAll(
  'main :is(h1, h2, h3, p, li, dt, dd, blockquote, figcaption, img), ' +
  '.site-header .identity, .site-header nav a, ' +
  '.contact-footer img'
);
revealCandidates.forEach((element) => {
  if (element.closest('.case-flip-arrived [data-case-transition]')) return;
  if (element.closest('.t2-summary-tags, .chips') || element.closest(customMotion) || element.parentElement.closest('[data-reveal]')) return;
  element.setAttribute('data-reveal', '');
  const previous = element.previousElementSibling;
  const order = previous?.hasAttribute('data-reveal')
    ? Math.min(Number(previous.dataset.revealOrder || 0) + 1, 3)
    : 0;
  element.dataset.revealOrder = String(order);
});
if ('IntersectionObserver' in window) {
  const headingSelector = 'main :is(h1, h2, h3, blockquote):not([data-count])';
  const paragraphSelector = 'main p';
  document.querySelectorAll(`${headingSelector}, ${paragraphSelector}`).forEach((element) => {
    element.removeAttribute('data-reveal');
  });
  initTextMotion({ headingSelector, paragraphSelector, quickBlockSelector: '.context-columns' });
}
const revealElements = document.querySelectorAll('[data-reveal]');
const counters = document.querySelectorAll('[data-count]');
const activeFrames = new Map();

function showFinalNumbers() {
  activeFrames.forEach((frame) => cancelAnimationFrame(frame));
  activeFrames.clear();
  counters.forEach((element) => {
    element.querySelector('span').textContent = `−${element.dataset.count}%`;
  });
}

if (!motionPreference.matches && 'IntersectionObserver' in window) {
  document.documentElement.classList.add('motion-ready');
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      revealObserver.unobserve(entry.target);
    });
  }, { threshold: 0, rootMargin: '0px 0px -48px 0px' });
  revealElements.forEach((element) => revealObserver.observe(element));

  const numberObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const element = entry.target;
      numberObserver.unobserve(element);
      const target = Number(element.dataset.count);
      const display = element.querySelector('span');
      const start = performance.now();
      function update(now) {
        const progress = Math.min((now - start) / 1400, 1);
        display.textContent = `−${Math.round(target * (1 - (1 - progress) ** 3))}%`;
        if (progress < 1) activeFrames.set(element, requestAnimationFrame(update));
        else activeFrames.delete(element);
      }
      activeFrames.set(element, requestAnimationFrame(update));
    });
  }, { threshold: .65 });
  counters.forEach((element) => numberObserver.observe(element));

  motionPreference.addEventListener('change', (event) => {
    if (!event.matches) return;
    revealObserver.disconnect();
    numberObserver.disconnect();
    document.documentElement.classList.remove('motion-ready');
    showFinalNumbers();
  });
}
