// The portfolio's test-2-hero-background.js helix, scoped to the cover lifecycle.
export function initCoverMotion(root) {
  const canvas = root.querySelector('.cover-helix');
  const video = root.querySelector('.cover-video');
  const context = canvas?.getContext('2d');
  if (!context || !video) return () => {};
  const cover = canvas.closest('.layout-cover');
  const button = cover.querySelector('[data-cover-motion]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let visible = false;
  let paused = false;
  let frame = 0;
  let lastDraw = 0;
  let elapsed = 0;
  let pointer = 0;
  let easedPointer = 0;
  let disposed = false;
  const active = () => !disposed && visible && !paused && !document.hidden && !reduced.matches;
  function draw(time = 0) {
    frame = 0;
    if (active()) frame = requestAnimationFrame(draw);
    if (active() && time - lastDraw < 32) return;
    if (active()) elapsed += Math.min(64, time - lastDraw);
    lastDraw = time;
    easedPointer += (pointer - easedPointer) * .06;
    const width = 900, height = 1100;
    const ratio = Math.min(devicePixelRatio, 2);
    if (canvas.width !== width * ratio) {
      canvas.width = width * ratio;
      canvas.height = height * ratio;
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const phase = reduced.matches ? 0 : elapsed * .00012 + scrollY * .00025 + easedPointer * .12;
    for (let row = -10; row < 115; row++) {
      const turn = row * .035 + phase;
      for (let col = 0; col < 50; col++) {
        const angle = col / 50 * Math.PI * 2;
        const radius = 210 + 42 * Math.cos(turn * 2);
        const x = 430 + Math.sin(turn) * 190 + Math.cos(angle) * radius;
        const y = 80 + row * 10 + Math.sin(angle) * 45;
        const depth = (Math.sin(angle) + 1) / 2;
        const size = 1 + depth * 2.2;
        context.fillStyle = `rgba(120,120,120,${.15 + depth * .45})`;
        context.beginPath();
        context.moveTo(x, y - size);
        context.lineTo(x + size, y);
        context.lineTo(x, y + size);
        context.lineTo(x - size, y);
        context.closePath();
        context.fill();
      }
    }
  }
  function sync() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (active()) {
      frame = requestAnimationFrame(draw);
      video.play().then(() => { if (!active()) video.pause(); }).catch(() => {});
    } else {
      video.pause();
      if (reduced.matches) draw();
    }
    button.hidden = reduced.matches;
    button.textContent = paused ? 'Play animation' : 'Pause animation';
    button.setAttribute('aria-label', paused ? 'Play cover animations' : 'Pause cover animations');
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && entry.intersectionRatio >= .4;
    sync();
  }, { threshold: [0, .4] });
  observer.observe(video);
  const move = event => { pointer = (event.clientX / innerWidth - .5) * 2; };
  const toggle = () => { paused = !paused; sync(); };
  const fail = () => { video.hidden = true; };
  cover.addEventListener('pointermove', move, { passive: true });
  button.addEventListener('click', toggle);
  video.addEventListener('error', fail);
  video.querySelector('source').addEventListener('error', fail);
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', sync);
  window.addEventListener('resize', sync, { passive: true });
  draw();
  sync();
  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
    observer.disconnect();
    video.pause();
    cover.removeEventListener('pointermove', move);
    button.removeEventListener('click', toggle);
    video.removeEventListener('error', fail);
    video.querySelector('source').removeEventListener('error', fail);
    document.removeEventListener('visibilitychange', sync);
    reduced.removeEventListener('change', sync);
    window.removeEventListener('resize', sync);
  };
}
