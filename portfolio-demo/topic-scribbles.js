(() => {
  if (!window.lottie) return;
function initSketches(reduced) {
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
  document.querySelectorAll('svg.topic-mark').forEach((fallback, index) => {
    const container = document.createElement('div');
    container.className = 'topic-mark';
    container.setAttribute('aria-hidden', 'true');
    const drawing = document.createElement('div');
    drawing.className = 'topic-mark-animation';
    fallback.replaceWith(container);
    fallback.classList.replace('topic-mark', 'topic-mark-fallback');
    container.append(fallback, drawing);
    const animation = lottie.loadAnimation({
      container: drawing,
      renderer: 'svg',
      loop: true,
      autoplay: false,
      path: `./assets/scribbles/scribble-${[11, 3, 8][index]}.json`,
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

initSketches(matchMedia('(prefers-reduced-motion: reduce)'));
})();
