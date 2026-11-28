import illustrationSource from '../img/alana-ds/illustration-scenes.svg?raw';

export function mountIllustrationScenes(preference) {
  if (preference.matches || !('IntersectionObserver' in window)) return;
  mountScene(document.querySelector('.illustration-scenes > .illustration-scenes-canvas'), illustrationSource, preference, 2, 'alana-illustration-scenes');
}

function mountScene(canvas, source, preference, rows, scopeId) {
  if (!canvas) return;

  const originalImage = canvas.querySelector('img');
  const svg = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
  if (svg.localName !== 'svg') return;

  // Keep the imported SVG's styles and paint references local to this artwork.
  svg.querySelectorAll('[id]').forEach((element) => {
    const id = element.id;
    const scopedId = `${scopeId}-${id}`;
    for (const node of svg.querySelectorAll('*')) {
      for (const attribute of [...node.attributes]) {
        const value = attribute.value.replaceAll(`url(#${id})`, `url(#${scopedId})`);
        attribute.value = value === `#${id}` ? `#${scopedId}` : value;
      }
    }
    const style = svg.querySelector('style');
    style.textContent = style.textContent.replaceAll(`url(#${id})`, `url(#${scopedId})`);
    element.id = scopedId;
  });
  svg.id = scopeId;
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', originalImage.alt);
  const style = svg.querySelector('style');
  style.textContent = style.textContent.replace(/\.cls-\d+\b/g, (selector) => `#${scopeId} ${selector}`);

  const blocks = [...svg.children].filter((element) => element.localName === 'g')
    .flatMap((layer) => [...layer.children]);
  const rowHeight = svg.viewBox.baseVal.height / rows;
  const lift = svg.viewBox.baseVal.height * (100 / 3090);
  originalImage.loading = 'eager';
  canvas.replaceChildren(svg);
  // Each source group is a complete block, including its floating details.
  const orderedBlocks = blocks.map((block) => ({ block, bounds: block.getBBox() }))
    .sort((a, b) => {
      const rowA = Math.floor((a.bounds.y + a.bounds.height / 2) / rowHeight);
      const rowB = Math.floor((b.bounds.y + b.bounds.height / 2) / rowHeight);
      return rowA - rowB || a.bounds.x - b.bounds.x;
    }).map(({ block }) => block);
  orderedBlocks.forEach((block, index) => {
    block.dataset.illustrationBlock = String(index + 1);
    block.setAttribute('opacity', '0');
  });
  canvas.dataset.state = 'waiting';
  let animations = [];

  function settle() {
    canvas.replaceChildren(originalImage);
    animations.forEach((animation) => animation.cancel());
    animations = [];
    canvas.dataset.state = 'complete';
  }

  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    if (preference.matches) { settle(); return; }
    canvas.dataset.state = 'revealing';
    animations = orderedBlocks.map((block, index) => block.animate([
      { opacity: 0, transform: `translateY(${lift}px)` },
      { opacity: 1, transform: 'translateY(0)' },
    ], { duration: 360, delay: index * 360, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'both' }));
    Promise.all(animations.map((animation) => animation.finished)).then(settle).catch(() => {
      // Switching to reduced motion cancels the sequence and shows the full image.
    });
  }, { threshold: .2, rootMargin: '0px 0px -48px 0px' });
  observer.observe(canvas);
  preference.addEventListener('change', (event) => {
    if (!event.matches) return;
    observer.disconnect();
    settle();
  });
}
