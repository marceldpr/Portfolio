// Holo Pass-inspired tilt, applied only to the selected card artwork.
export function initIssueTilt(root, label = 'Issue') {
  const card = root.querySelector('.card-anatomy-plate > .picture');
  if (!card) return () => {};
  const plate = card.parentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pointer = matchMedia('(hover: hover) and (pointer: fine)');
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let visible = false;
  let frame = 0;
  let previous = 0;
  let started = performance.now();
  let lastInput = -Infinity;
  let x = 0;
  let y = 0;
  let targetX = 0;
  let targetY = 0;
  const clamp = value => Math.max(-1, Math.min(1, value));
  // Same twelve-second rhythm: rest, explore, lean left, lean right, settle.
  const poses = [[0, 0, 0], [2, 0, 0], [3.5, .25, -.35], [5, -.2, .15], [6.3, -.85, 0], [7.5, -.8, 0], [9.2, .85, -.08], [10, .8, 0], [11.5, 0, 0], [12, 0, 0]];

  function tick(now) {
    frame = 0;
    if (!visible || reduced.matches || !pointer.matches || document.hidden) return;
    const dt = Math.min((now - (previous || now)) / 1000, .05);
    previous = now;
    if (now - lastInput > 10000) {
      const time = (Math.max(0, now - started) / 1000) % 12;
      const index = poses.findIndex(pose => pose[0] > time);
      const a = poses[index - 1];
      const b = poses[index];
      const t = (time - a[0]) / (b[0] - a[0]);
      const eased = t * t * (3 - 2 * t);
      targetX = a[1] + (b[1] - a[1]) * eased;
      targetY = a[2] + (b[2] - a[2]) * eased;
    }
    const smoothing = 1 - Math.exp(-14 * dt);
    x += (targetX - x) * smoothing;
    y += (targetY - y) * smoothing;
    card.style.setProperty('--issue-tilt-x', `${-y * 10}deg`);
    card.style.setProperty('--issue-tilt-y', `${x * 18}deg`);
    const amount = Math.min(1, Math.hypot(x, y));
    card.style.setProperty('--issue-light-x', `${50 - x * 40}%`);
    card.style.setProperty('--issue-light-y', `${50 - y * 40}%`);
    card.style.setProperty('--issue-light-angle', `${90 + Math.atan2(y, x) * 180 / Math.PI}deg`);
    card.style.setProperty('--issue-light-opacity', String(amount));
    card.style.setProperty('--issue-shadow-x', `${-x * .55}cqw`);
    card.style.setProperty('--issue-shadow-y', `${.3 - y * .35}cqw`);
    card.style.setProperty('--issue-shadow-blur', `${.55 + amount * .45}cqw`);
    card.style.setProperty('--issue-shadow-opacity', String(.045 + amount * .035));
    frame = requestAnimationFrame(tick);
  }
  function configure() {
    cancelAnimationFrame(frame);
    frame = 0;
    previous = 0;
    const enabled = !reduced.matches && pointer.matches;
    card.classList.toggle('issue-tilt', enabled);
    if (enabled) {
      card.tabIndex = 0;
      card.setAttribute('aria-label', `${label} card. Move the pointer or use arrow keys to tilt; press Escape to reset.`);
      if (visible && !document.hidden) frame = requestAnimationFrame(tick);
    } else {
      card.removeAttribute('tabindex');
      card.removeAttribute('aria-label');
      x = y = targetX = targetY = 0;
      card.style.removeProperty('--issue-tilt-x');
      card.style.removeProperty('--issue-tilt-y');
    }
  }
  function input() {
    lastInput = performance.now();
    started = lastInput + 10000;
  }
  function reset() {
    input();
    targetX = targetY = 0;
  }
  card.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    const rect = plate.getBoundingClientRect();
    input();
    targetX = clamp((event.clientX - rect.left) / rect.width * 2 - 1);
    targetY = clamp((event.clientY - rect.top) / rect.height * 2 - 1);
  }, options);
  card.addEventListener('pointerleave', reset, options);
  card.addEventListener('blur', reset, options);
  card.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'Escape'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    input();
    if (event.key === 'ArrowLeft') targetX = clamp(targetX - .2);
    if (event.key === 'ArrowRight') targetX = clamp(targetX + .2);
    if (event.key === 'ArrowUp') targetY = clamp(targetY - .2);
    if (event.key === 'ArrowDown') targetY = clamp(targetY + .2);
    if (event.key === 'Home' || event.key === 'Escape') reset();
  }, options);
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && entry.intersectionRatio >= .8;
    if (visible) started = performance.now();
    configure();
  }, { threshold: [0, .8] });
  observer.observe(card);
  reduced.addEventListener('change', configure, options);
  pointer.addEventListener('change', configure, options);
  document.addEventListener('visibilitychange', configure, options);
  configure();
  return () => {
    controller.abort();
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
}
