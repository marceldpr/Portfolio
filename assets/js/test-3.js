import Lenis from 'lenis';
import lottie from 'lottie-web/build/player/lottie_light';
import { initCopilotAurora } from './copilot-aurora.js';
import { initTextMotion } from './test-2-text-motion.js';
import researchChartUrl from '../img/test-3/chart-research.svg?url';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let lenis;
let touchActive = false;
let holdingTouch = false;
function releaseTouch() {
  touchActive = false;
  if (holdingTouch) lenis?.start();
  holdingTouch = false;
}
window.addEventListener('touchstart', () => { touchActive = true; }, { passive: true });
window.addEventListener('touchend', releaseTouch, { passive: true });
window.addEventListener('touchcancel', releaseTouch, { passive: true });
window.addEventListener('blur', releaseTouch);
function syncSmoothScroll() {
  releaseTouch();
  lenis?.destroy();
  lenis = reduced.matches ? null : new Lenis({ duration: 1, autoRaf: true, syncTouch: true, anchors: { offset: -110 } });
}
syncSmoothScroll();
reduced.addEventListener('change', syncSmoothScroll);
initCopilotAurora({
  scrollToReveal: (position, duration, easing) => lenis?.scrollTo(position, {
    duration,
    lock: true,
    easing,
    // A swipe can outlast the short animation. Consume its remaining movement,
    // then restore scrolling for the next gesture without carrying over inertia.
    onComplete: () => {
      if (touchActive) {
        holdingTouch = true;
        lenis?.stop();
      }
    },
  }),
});

// Animate the SVG logos once, leaving the chart's axes and labels stationary.
const chart = document.querySelector('[data-chart]');
function initChart() {
  const svg = chart.contentDocument?.documentElement;
  if (!svg || svg.localName !== 'svg' || svg.dataset.initialized) return;
  svg.dataset.initialized = 'true';
  const logos = [...svg.querySelectorAll('[data-chart-logo]')]
    .sort((a, b) => Number(a.dataset.chartLogo) - Number(b.dataset.chartLogo));
  let animations = [];
  const chartObserver = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting || entry.intersectionRatio < .8) return;
    svg.classList.remove('chart-pending');
    if (!reduced.matches) {
      animations = logos.map((logo, index) => logo.animate([
        { opacity: 0, transform: 'translateY(20px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ], { duration: 1100, delay: 350 + index * 320, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }));
    }
    chartObserver.disconnect();
  }, { threshold: .8, rootMargin: '-100px 0px -10% 0px' });
  if (!reduced.matches) svg.classList.add('chart-pending');
  chartObserver.observe(chart);
  reduced.addEventListener('change', () => {
    if (!reduced.matches) return;
    svg.classList.remove('chart-pending');
    animations.forEach(animation => animation.cancel());
    chartObserver.disconnect();
  });
}
chart.addEventListener('load', initChart);
chart.data = researchChartUrl;
initChart();

function initTopicSketches(reduced) {
  const sketches = [];
  const sync = () => sketches.forEach(({ animation, container, visible }) => {
    container.dataset.static = String(reduced.matches);
    if (visible && !document.hidden && !reduced.matches) animation.play();
    else animation.pause();
  });
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(({ target, isIntersecting }) => {
      const sketch = sketches.find(({ container }) => container === target);
      if (sketch) sketch.visible = isIntersecting;
    });
    sync();
  });
  document.querySelectorAll('svg.t3-topic-mark').forEach((fallback, index) => {
    const container = document.createElement('div');
    container.className = 't3-topic-mark';
    container.setAttribute('aria-hidden', 'true');
    const drawing = document.createElement('div');
    drawing.className = 't3-topic-mark-animation';
    fallback.replaceWith(container);
    fallback.classList.replace('t3-topic-mark', 't3-topic-mark-fallback');
    container.append(fallback, drawing);
    const animation = lottie.loadAnimation({
      container: drawing,
      renderer: 'svg',
      loop: true,
      autoplay: false,
      path: `/assets/animations/test-2/scribble-${[11, 3, 8][index]}.json`,
    });
    animation.setSpeed(.6);
    animation.addEventListener('DOMLoaded', () => {
      container.dataset.ready = 'true';
      sync();
    });
    sketches.push({ animation, container, visible: false });
    observer.observe(container);
  });
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', sync);
  sync();
}

initTopicSketches(reduced);

const cover = document.querySelector('[data-cover-video]');
let coverVisible = false;
function syncCover() {
  const playing = coverVisible && !document.hidden && !reduced.matches;
  if (playing) cover.play().catch(() => {});
  else cover.pause();
}
new IntersectionObserver(([entry]) => {
  coverVisible = entry.isIntersecting;
  syncCover();
}, { threshold: .15 }).observe(cover);
reduced.addEventListener('change', syncCover);
document.addEventListener('visibilitychange', syncCover);

// Use the same word rolls and purple text sweep as the TidalHaus case.
// Text reveals independently; the existing media entrance stays on media only.
document.querySelectorAll('.t3-reveal').forEach(element => {
  if (!element.querySelector('img, video, object, picture')) element.classList.remove('t3-reveal');
});
initTextMotion({
  headingSelector: 'main h1, main h2, main h3',
  paragraphSelector: 'main p',
});
const observer = new IntersectionObserver(entries => {
  entries.forEach(({ target, isIntersecting }) => {
    if (!isIntersecting) return;
    target.classList.add('is-visible');
    observer.unobserve(target);
  });
}, { rootMargin: '0px 0px -6% 0px', threshold: 0 });
document.querySelectorAll('.t3-reveal').forEach(element => observer.observe(element));
document.documentElement.classList.add('t3-motion');

// Keep navigation legible as the full-width dark section passes underneath it.
const header = document.querySelector('.t3-header');
const darkSection = document.querySelector('[data-header-theme="dark"]');
let themeFrame = 0;
function updateHeaderTheme() {
  themeFrame = 0;
  const { top, bottom } = darkSection.getBoundingClientRect();
  const midpoint = header.offsetHeight / 2;
  header.dataset.dark = String(top <= midpoint && bottom > midpoint);
}
function scheduleHeaderTheme() {
  if (!themeFrame) themeFrame = requestAnimationFrame(updateHeaderTheme);
}
addEventListener('scroll', scheduleHeaderTheme, { passive: true });
addEventListener('resize', scheduleHeaderTheme);
updateHeaderTheme();
