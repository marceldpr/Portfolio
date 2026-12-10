import { initTextMotion } from './dependencies/test-2-text-motion.js';
import { initSheetCarousel } from './dependencies/test-2-sheet-carousel.js';
import './motion.css';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const rollEasing = 'cubic-bezier(.215,.61,.355,1)';

// The case's word masks and purple-to-ink roll, scoped to a disposable slide.
// Unlike the long-page initializer, this has no observers or global listeners.
export function revealSlide(root, grouped = false) {
  const animations = [];
  const cleanups = [];
  if (!root || reduced.matches) return () => {};
  const scope = grouped ? root.querySelector('.group-stage.active') : root;
  const headings = [...scope.querySelectorAll(grouped ? 'h3' : 'h1')];
  for (const heading of headings) {
    const original = heading.innerHTML;
    const label = heading.textContent.replace(/\s+/g, ' ').trim();
    heading.setAttribute('aria-label', label);
    const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const fragment = document.createDocumentFragment();
      for (const part of node.textContent.split(/(\s+)/)) {
        if (/^\s*$/.test(part)) fragment.append(document.createTextNode(part));
        else {
          const mask = document.createElement('span');
          mask.className = 't2-roll-word';
          mask.setAttribute('aria-hidden', 'true');
          const inner = document.createElement('span');
          inner.textContent = part;
          mask.append(inner);
          fragment.append(mask);
        }
      }
      node.replaceWith(fragment);
    }
    const ink = getComputedStyle(heading).color;
    let lineTop = null;
    let wordIndex = 0;
    for (const word of heading.querySelectorAll('.t2-roll-word')) {
      const top = word.getBoundingClientRect().top;
      if (lineTop === null || Math.abs(top - lineTop) > 2) { lineTop = top; wordIndex = 0; }
      animations.push(word.firstElementChild.animate([
        { transform: 'translateY(110%)', color: '#6e15b7', offset: 0 },
        { color: '#6e15b7', offset: .35 },
        { transform: 'translateY(0)', color: ink, offset: 1 },
      ], { duration: 800, delay: Math.min(wordIndex++ * 55, 275), easing: rollEasing, fill: 'both' }));
    }
    cleanups.push(() => { heading.innerHTML = original; heading.removeAttribute('aria-label'); });
  }
  // A synchronized body sweep follows the heading, matching the case's reading order.
  const paragraphs = scope.querySelectorAll(grouped ? 'p' : '.subtitle, .cover-subtitle');
  for (const paragraph of paragraphs) {
    if (!paragraph.getClientRects().length) continue;
    const ink = getComputedStyle(paragraph).color;
    const paper = getComputedStyle(root).backgroundColor;
    const gradient = `linear-gradient(90deg, ${ink} 0% 33%, #6e15b7 42%, #a1a1a1 49%, #fff 55%, ${paper} 66% 100%)`;
    paragraph.classList.add('t2-shimmer-copy');
    animations.push(paragraph.animate([
      { backgroundImage: gradient, backgroundPosition: '100% 0' },
      { backgroundImage: gradient, backgroundPosition: '0% 0' },
    ], { duration: 850, delay: 700, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'both' }));
    cleanups.push(() => paragraph.classList.remove('t2-shimmer-copy'));
  }
  const artwork = grouped ? null : root.querySelector('.cover-image, .architecture-art, .split-media > .picture');
  if (artwork) animations.push(artwork.animate([
    { opacity: 0, transform: 'translateY(28px)' },
    { opacity: 1, transform: 'translateY(0)' },
  ], { duration: 1100, delay: 150, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'both' }));
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    animations.forEach(animation => animation.cancel());
    cleanups.forEach(cleanup => cleanup());
  };
  Promise.allSettled(animations.map(animation => animation.finished)).then(finish);
  return finish;
}

export function initScrollMotion(root) {
  const sections = [...root.querySelectorAll('.story-section')];
  const foundation = root.querySelector('[data-story-id="18D"]');
  if (foundation) {
    foundation.id = 'foundations';
    const heading = foundation.querySelector('h1');
    if (heading) heading.id = 't2-foundations-title';
  }
  const impact = root.querySelector('[data-story-id="08D"]');
  if (impact) {
    impact.id = 'impact';
    const heading = impact.querySelector('h1');
    if (heading) heading.id = 't2-impact-title';
  }

  // Reuse the actual portfolio implementations. They retain native scrolling,
  // reverse scrubbing, viewport recalculation, and reduced-motion fallbacks.
  initSheetCarousel();
  initTextMotion({
    headingSelector: '.scroll-story .slide-content h1:not(.family-title), .scroll-story .point h3',
    paragraphSelector: '.scroll-story .subtitle, .scroll-story .cover-subtitle, .scroll-story .point p, .scroll-story .scroll-demo-copy p',
    concurrentBlockSelector: '.story-section',
  });

  // The case's restrained image arrival, observed once instead of tied to a timer.
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const element = entry.target;
      if (!reduced.matches) element.animate([
        { opacity: 0, transform: 'translateY(28px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ], { duration: 1100, easing: 'cubic-bezier(.16,1,.3,1)' });
      observer.unobserve(element);
    }
  }, { threshold: .2 });
  root.querySelectorAll('.cover-image, .architecture-art, .split-media > .picture').forEach(element => observer.observe(element));

  // Offscreen recordings cannot keep playing as the reader leaves their panel.
  const mediaObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => { if (!entry.isIntersecting) entry.target.pause(); });
  }, { threshold: .4 });
  root.querySelectorAll('video').forEach(video => mediaObserver.observe(video));
  let frame = 0;
  const update = () => {
    frame = 0;
    for (const section of sections) {
      const id = section.dataset.storyId;
      if (id !== '01' && !section.classList.contains('story-statement')) continue;
      const rect = section.getBoundingClientRect();
      const progress = Math.max(0, Math.min(1, (72 - rect.top) / Math.max(1, rect.height * .7)));
      section.style.setProperty('--story-departure', reduced.matches ? 0 : progress);
    }
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule, { passive: true });
  reduced.addEventListener('change', schedule);
  schedule();
}
