// Automatic, constant-speed gallery scroll and exit.
// Motion changes only presentation; every image is available without animation.
export function initCardReveal(root, onComplete) {
  const section = root.querySelector('[data-story-id="06C"]');
  if (!section) return;
  const viewport = section.querySelector('.reveal-viewport');
  const grid = section.querySelector('.reveal-grid');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = matchMedia('(max-width: 767px)');
  const clamp = value => Math.max(0, Math.min(1, value));
  const duration = 1500;
  let frame = 0;
  let elapsed = 0;
  let previousTime = 0;
  let visible = false;
  let travel = 0;

  function measure() {
    const enabled = !reduced.matches && !mobile.matches;
    section.toggleAttribute('data-card-reveal', enabled);
    if (enabled) {
      travel = Math.max(0, grid.offsetHeight - viewport.clientHeight) + viewport.clientHeight * .9;
    } else {
      cancelAnimationFrame(frame);
      frame = 0;
      grid.style.removeProperty('transform');
    }
    if (enabled) {
      render(clamp(elapsed / duration));
      play();
    }
  }
  function render(progress) {
    const exitDistance = Math.min(grid.offsetHeight, viewport.clientHeight) + 48;
    const offset = viewport.clientHeight * .9 - (travel + exitDistance) * progress;
    grid.style.transform = `translateY(${offset}px)`;
  }
  function tick(time) {
    frame = 0;
    if (!visible || !section.hasAttribute('data-card-reveal')) return;
    // Clamp the delta so a background tab cannot skip the sequence.
    if (previousTime) elapsed += Math.min(64, time - previousTime);
    previousTime = time;
    render(clamp(elapsed / duration));
    if (elapsed < duration) frame = requestAnimationFrame(tick);
    else onComplete?.();
  }
  function play() {
    if (visible && !frame && elapsed < duration && section.hasAttribute('data-card-reveal')) {
      previousTime = 0;
      frame = requestAnimationFrame(tick);
    }
  }
  const observer = new IntersectionObserver(([entry]) => {
    const entering = entry.isIntersecting && entry.intersectionRatio >= .55;
    if (entering && !visible) {
      elapsed = 0;
      visible = true;
      render(0);
      // Preload the whole sequence before its lower cards arrive.
      section.querySelectorAll('img').forEach(image => { image.loading = 'eager'; });
      play();
    } else if (!entering) {
      visible = false;
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }, { threshold: [0, .55] });
  observer.observe(section);
  section.querySelectorAll('img').forEach(image => image.addEventListener('load', measure, { once: true }));
  addEventListener('resize', measure, { passive: true });
  reduced.addEventListener('change', measure);
  mobile.addEventListener('change', measure);
  document.fonts.ready.then(measure);
  measure();
}
