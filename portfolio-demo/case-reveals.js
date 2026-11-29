import { initTextMotion } from '../assets/js/test-2-text-motion.js';

initTextMotion();

(() => {
  if (!('IntersectionObserver' in window) || !Element.prototype.animate) return;
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const grouped = '.card, .test-card, .project-meta > div, .responsibilities > div, .image-placeholder, .next-project, .case-home-notes li';
  const selector = [
    'main h1', 'main h2', 'main h3', 'main p', 'main .label',
    grouped, 'main .chips li', '.expansion-media', '.case-explorations-screen', '.case-home-panel', '.case-home-notes li', 'main .check-list li', 'main .topic-mark',
    '.header .identity', '.header .header-link', '.footer h2',
    '.contact-footer .footer-next-copy > *', '.contact-footer .footer-contact h3', '.contact-footer .footer-copyright', '.footer-contact > a'
  ].join(', ');
  const targets = [...document.querySelectorAll(selector)].filter(element => {
    return !element.hasAttribute('data-text-motion') && !element.matches('.metrics h3') && !element.closest('.case-card-diagram, .case-card-types-gallery') && !element.matches('.problems-section .card') && !element.parentElement.closest(grouped);
  });
  const running = new Set();
  const easing = 'cubic-bezier(.22, 1, .36, 1)';

  function animate(element, frames, timing) {
    const animation = element.animate(frames, { easing, fill: 'backwards', ...timing });
    running.add(animation);
    return animation.finished.catch(() => {}).finally(() => running.delete(animation));
  }

  function reveal(element, immediate = false) {
    if (element.dataset.reveal !== 'pending') return;
    observer.unobserve(element);
    footerObserver.unobserve(element);
    element.dataset.reveal = immediate || preference.matches ? 'complete' : 'playing';
    if (immediate || preference.matches) return;

    const words = [...element.querySelectorAll(':scope > .reveal-word')];
    let animations;
    if (element.classList.contains('reveal-heading')) {
      animations = words.map((word, index) => animate(word, [
        { opacity: 0, transform: 'translateY(.45em)' },
        { opacity: 1, transform: 'translateY(0)' }
      ], { duration: 950, delay: Math.min(index * 55, 385) }));
    } else {
      const isCard = element.matches('.card, .test-card, .image-placeholder');
      const stagger = element.matches(`${grouped}, .chips li, .header-link`);
      const index = stagger ? [...element.parentElement.children].indexOf(element) : 0;
      animations = [animate(element, [
        { opacity: 0, transform: `translateY(${isCard ? 30 : 18}px)` },
        { opacity: 1, transform: 'translateY(0)' }
      ], { duration: isCard ? 1000 : 850, delay: Math.min(index * 100, 300) })];
    }
    Promise.all(animations).then(() => { element.dataset.reveal = 'complete'; });
  }

  const revealIntersecting = entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting && entry.intersectionRatio >= .18) reveal(entry.target);
    });
  };
  const observer = new IntersectionObserver(revealIntersecting, { threshold: .18, rootMargin: '0px 0px -10% 0px' });
  // Footer links can sit below the main reveal boundary at the end of the page.
  const footerObserver = new IntersectionObserver(revealIntersecting, { threshold: .18 });

  targets.forEach(element => {
    if (preference.matches) {
      element.dataset.reveal = 'complete';
      return;
    }
    if (element.matches('h1, h2, h3') && !element.closest(grouped)) {
      // Preserve explicit line breaks, natural wrapping, and a single accessible name.
      element.classList.add('reveal-heading');
      element.setAttribute('aria-label', element.innerText.replace(/\s+/g, ' ').trim());
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach(node => {
        const fragment = document.createDocumentFragment();
        node.textContent.split(/(\s+)/).forEach(token => {
          if (!token.trim()) return fragment.append(token);
          const word = document.createElement('span');
          word.className = 'reveal-word';
          word.setAttribute('aria-hidden', 'true');
          word.textContent = token;
          fragment.append(word);
        });
        node.replaceWith(fragment);
      });
    }
    element.dataset.reveal = 'pending';
    // Previously passed content stays visible on restored scroll positions or deep links.
    if (element.getBoundingClientRect().bottom <= 0) reveal(element, true);
    else (element.closest('.contact-footer') ? footerObserver : observer).observe(element);
  });

  document.addEventListener('focusin', event => {
    const target = event.target.closest('[data-reveal="pending"]');
    if (target) reveal(target, true);
  });
  preference.addEventListener('change', () => {
    if (!preference.matches) return;
    targets.forEach(element => reveal(element, true));
    running.forEach(animation => animation.cancel());
    observer.disconnect();
    footerObserver.disconnect();
  });
})();
