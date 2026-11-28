import artworkUrl from '../img/alana-ds/design-system-three-principles.svg?url';

export function mountPrinciplesReveal(preference) {
  const figure = document.querySelector('.ds-principles-reveal');
  const original = figure?.querySelector('img');
  if (!original || preference.matches || !('IntersectionObserver' in window)) return;

  // Load only near this section; the original image remains the failure fallback.
  const loader = new IntersectionObserver(async entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    loader.disconnect();
    try {
      const response = await fetch(artworkUrl);
      if (!response.ok) return;
      const source = await response.text();
      if (preference.matches) return;
      const svg = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
      const layers = [...svg.children].filter(element => element.localName !== 'defs');
      if (svg.localName !== 'svg' || layers.length !== 42) return;
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', original.alt);
      // Original paint order: background, consistency, behavior, composition.
      const panels = [[1, 18], [18, 32], [32, 42]].map(([start, end], index) => {
        const panel = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        panel.dataset.principlePanel = String(index + 1);
        panel.setAttribute('opacity', '0');
        layers[start].replaceWith(panel);
        panel.append(...layers.slice(start, end));
        return panel;
      });
      original.replaceWith(svg);
      const animations = new Set();
      const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          const panel = entry.target;
          observer.unobserve(panel);
          const rise = 28 * svg.viewBox.baseVal.width / svg.getBoundingClientRect().width;
          panel.dataset.revealState = 'revealing';
          const animation = panel.animate([
            { opacity: 0, transform: `translateY(${rise}px)` },
            { opacity: 1, transform: 'translateY(0px)' },
          ], {
            duration: 900, delay: panel.dataset.principlePanel === '2' ? 140 : 0,
            easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'both',
          });
          animations.add(animation);
          animation.finished.then(() => {
            panel.setAttribute('opacity', '1');
            panel.dataset.revealState = 'visible';
            animations.delete(animation);
            animation.cancel();
          }).catch(() => {});
        });
      }, { threshold: .12, rootMargin: '0px 0px -64px 0px' });
      panels.forEach(panel => observer.observe(panel));
      preference.addEventListener('change', event => {
        if (!event.matches) return;
        observer.disconnect();
        panels.forEach(panel => {
          panel.setAttribute('opacity', '1');
          panel.dataset.revealState = 'visible';
        });
        animations.forEach(animation => animation.cancel());
        animations.clear();
      });
    } catch {
      // Network or SVG parsing failures leave the original accessible artwork visible.
    }
  }, { rootMargin: '400px 0px' });
  loader.observe(figure);
}
