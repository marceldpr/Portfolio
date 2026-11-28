import { mountPrinciplesReveal } from './alana-principles-reveal.js';
import { initTextMotion } from './test-2-text-motion.js';
import { mountSummaryAssembly } from './alana-summary-assembly.js';
import { mountMuralAssembly } from './alana-mural.js';
import { mountIllustrationScenes } from './alana-illustration-scenes.js';

const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
mountPrinciplesReveal(motionPreference);
mountSummaryAssembly(motionPreference);
mountMuralAssembly(motionPreference);
mountIllustrationScenes(motionPreference);
// Reveal each text block and image independently, including future content.
// Keep the bespoke assembly, marquee, and sequential screen animations intact.
const customMotion = '.ds-principles-reveal, .ds-summary-assembly, .mural-canvas, .illustration-scenes-canvas, .sticker-marquee, .product-screens';
document.querySelectorAll('[data-reveal]').forEach((element) => {
  if (!element.matches('.product-screens')) element.removeAttribute('data-reveal');
});
const revealCandidates = document.querySelectorAll(
  'main :is(h1, h2, h3, p, li, dt, dd, blockquote, figcaption, img), ' +
  '.site-header .identity, .site-header nav a, ' +
  '.contact-footer :is(h2, h3, p, img), .footer-contact > a'
);
revealCandidates.forEach((element) => {
  if (element.closest(customMotion) || element.parentElement.closest('[data-reveal]')) return;
  element.setAttribute('data-reveal', '');
  const previous = element.previousElementSibling;
  const order = previous?.hasAttribute('data-reveal')
    ? Math.min(Number(previous.dataset.revealOrder || 0) + 1, 3)
    : 0;
  element.dataset.revealOrder = String(order);
});
if ('IntersectionObserver' in window) {
  const headingSelector = 'main :is(h1, h2, h3, blockquote):not([data-count]), .contact-footer :is(h2, h3)';
  const paragraphSelector = 'main :is(p, dt, dd, figcaption), .contact-footer p';
  document.querySelectorAll(`${headingSelector}, ${paragraphSelector}`).forEach((element) => {
    element.removeAttribute('data-reveal');
    element.setAttribute('data-text-motion', '');
  });
  initTextMotion({ headingSelector, paragraphSelector, paragraphDelay: 100, paragraphDurationScale: .5, paragraphMaxDuration: 1400 });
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
