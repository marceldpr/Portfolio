export function renderSheetGallery(items, escape) {
  const group = (column, duplicate = false) => `<div class="sheet-gallery-group"${duplicate ? ' aria-hidden="true" inert' : ''}>${column.map(item => `<figure class="sheet-gallery-card"><img src="${escape(item.src)}" alt="${duplicate ? '' : escape(item.alt)}" width="${item.width}" height="1080" decoding="async" draggable="false"></figure>`).join('')}</div>`;
  return `<div class="sheet-gallery" role="region" aria-label="Animated workflow previews" data-running="false">${[0, 1].map(index => {
    const column = items.filter((_, i) => i % 2 === index);
    const shortColumn = column.length < 3;
    return `<div class="sheet-gallery-window"><div class="sheet-gallery-track${shortColumn ? ' sheet-gallery-track--short' : ''}">${group(column)}${group(column, true)}${shortColumn ? group(column, true) : ''}</div></div>`;
  }).join('')}</div>`;
}

export function initSheetGalleries(root) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  // The portfolio moves five 230×474 phone previews plus 48px gaps in 40s.
  const pixelsPerSecond = (5 * (230 * 1080 / 524 + 48)) / 40;
  const resizeObserver = new ResizeObserver(entries => {
    entries.forEach(({ target }) => {
      target.parentElement.style.animationDuration = `${target.getBoundingClientRect().height / pixelsPerSecond}s`;
    });
  });
  const galleries = [...root.querySelectorAll('.sheet-gallery')].map(gallery => ({
    gallery,
    button: gallery.closest('.slide').querySelector('[data-sheet-gallery-toggle]'),
    visible: false,
    paused: false,
  }));
  const sync = () => galleries.forEach(({ gallery, button, visible, paused }) => {
    gallery.dataset.running = String(visible && !paused && !document.hidden && !reduced.matches);
    gallery.dataset.reduced = String(reduced.matches);
    button.disabled = reduced.matches;
    button.setAttribute('aria-pressed', String(paused || reduced.matches));
    button.textContent = reduced.matches ? 'Gallery motion off' : paused ? '▶  Play gallery' : 'Ⅱ  Pause gallery';
  });
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => { galleries.find(item => item.gallery === entry.target).visible = entry.isIntersecting; });
    sync();
  });
  const handlers = galleries.map(item => {
    const toggle = () => { item.paused = !item.paused; sync(); };
    item.button.addEventListener('click', toggle);
    observer.observe(item.gallery);
    item.gallery.querySelectorAll('.sheet-gallery-group:not([aria-hidden])').forEach(group => resizeObserver.observe(group));
    return () => item.button.removeEventListener('click', toggle);
  });
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', sync);
  sync();
  return () => {
    observer.disconnect();
    resizeObserver.disconnect();
    handlers.forEach(remove => remove());
    document.removeEventListener('visibilitychange', sync);
    reduced.removeEventListener('change', sync);
  };
}
