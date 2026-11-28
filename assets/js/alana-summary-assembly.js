import artworkSource from '../img/alana-ds/design-system-summary.svg?raw';

const namespace = 'http://www.w3.org/2000/svg';
const entrances = ['bottom', 'right', 'left', 'top'];
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };

export function mountSummaryAssembly(preference) {
  const figure = document.querySelector('.ds-summary-assembly');
  const original = figure?.querySelector('img');
  if (!original) return;

  const svg = new DOMParser().parseFromString(artworkSource, 'image/svg+xml').documentElement;
  const layers = [...svg.children].filter(element => element.localName !== 'defs');
  // Four UI cards, followed by the avatar and its selection frame.
  if (svg.localName !== 'svg' || layers.length !== 32) return;
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', original.alt);
  const pieces = entrances.map((direction, index) => {
    const wrapper = document.createElementNS(namespace, 'g');
    wrapper.dataset.summaryPiece = direction;
    layers[index].replaceWith(wrapper);
    wrapper.append(layers[index]);
    return wrapper;
  });
  const avatar = document.createElementNS(namespace, 'g');
  avatar.dataset.summaryAvatar = '';
  layers[4].replaceWith(avatar);
  avatar.append(...layers.slice(4));
  figure.dataset.state = 'waiting';
  figure.replaceChildren(svg);

  const boxes = pieces.map(piece => piece.getBBox());
  const avatarBox = avatar.getBBox();
  const centerX = avatarBox.x + avatarBox.width / 2;
  const centerY = avatarBox.y + avatarBox.height / 2;
  const lifetime = new AbortController();
  let frame = 0;
  let previousTime = 0;
  let floatTime = 0;
  let unitsPerPixel = 1;
  let origins = [];
  let autoScroll = null;
  let autoPlayed = false;
  let lastScroll = scrollY;
  let entranceScroll = 0;
  let settledScroll = 0;
  figure.dataset.autoScroll = 'idle';

  function measure() {
    const rect = figure.getBoundingClientRect();
    if (!rect.width) return;
    unitsPerPixel = svg.viewBox.baseVal.width / rect.width;
    const documentTop = rect.top + scrollY;
    entranceScroll = documentTop - innerHeight * .86;
    settledScroll = Math.min(documentTop - innerHeight * .34, document.documentElement.scrollHeight - innerHeight);
    // Measure entrances at the scroll range's start, so stopping or reversing
    // scroll leaves every component at precisely the same position.
    origins = boxes.map((box, index) => {
      const left = rect.left + box.x / unitsPerPixel;
      const right = left + box.width / unitsPerPixel;
      const top = innerHeight * .9 + box.y / unitsPerPixel;
      const bottom = top + box.height / unitsPerPixel;
      switch (entrances[index]) {
        case 'bottom': return [innerWidth * .12, Math.max(80, innerHeight - top + 80)];
        case 'right': return [innerWidth - left + 80, -innerHeight * .15];
        case 'left': return [-right - 80, innerHeight * .12];
        default: return [-innerWidth * .12, -bottom - 80];
      }
    });
    schedule();
  }

  function drift(index, amount) {
    // Noticeable but calm: independent 5–7 second cycles around each resting point.
    const speed = .85 + index * .12;
    return [
      Math.sin(floatTime * speed) * 7 * (index % 2 ? -1 : 1) * unitsPerPixel * amount,
      Math.sin(floatTime * speed * .77) * 10 * unitsPerPixel * amount,
    ];
  }

  function render(now) {
    frame = 0;
    if (!origins.length) return;
    if (autoScroll) {
      const elapsed = now - autoScroll.started;
      const travel = smooth(elapsed / 1000);
      window.scrollTo({ top: autoScroll.from + (settledScroll - autoScroll.from) * travel, behavior: 'instant' });
      // Give the assembled artwork a moment to settle before accepting more downward input.
      if (elapsed >= 1280) stopAutoScroll('complete');
    }
    const rect = figure.getBoundingClientRect();
    const progress = preference.matches ? 1 : clamp((innerHeight * .9 - rect.top) / (innerHeight * .52));
    const visible = rect.bottom > 0 && rect.top < innerHeight;
    const floating = progress === 1 && visible && !document.hidden && !preference.matches;
    if (floating && previousTime) floatTime += Math.min((now - previousTime) / 1000, .05);
    previousTime = floating ? now : 0;
    if (progress === 0 || preference.matches) floatTime = 0;
    const floatAmount = preference.matches ? 0 : smooth((progress - .9) / .1);

    pieces.forEach((piece, index) => {
      const local = clamp((progress - index * .045) / .865);
      const remaining = (1 - local) ** 3;
      const [x, y] = origins[index];
      const [floatX, floatY] = drift(index, floatAmount);
      piece.setAttribute('transform', `translate(${x * unitsPerPixel * remaining + floatX} ${y * unitsPerPixel * remaining + floatY})`);
    });
    // A short growth-and-fade interval, also entirely controlled by scroll.
    const avatarProgress = clamp((progress - .32) / .30);
    const avatarScale = .08 + .92 * (1 - (1 - avatarProgress) ** 3);
    const [floatX, floatY] = drift(4, floatAmount * .6);
    avatar.setAttribute('opacity', String(smooth(avatarProgress)));
    avatar.setAttribute('transform', `translate(${centerX + floatX} ${centerY + floatY}) scale(${avatarScale}) translate(${-centerX} ${-centerY})`);
    figure.dataset.progress = progress.toFixed(3);
    figure.dataset.state = progress === 1 ? 'assembled' : progress === 0 ? 'waiting' : 'assembling';
    figure.dataset.floating = String(floating);
    if (floating || autoScroll) frame = requestAnimationFrame(render);
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(render);
  }
  function startAutoScroll() {
    if (autoScroll || autoPlayed || preference.matches || document.hidden) return;
    autoPlayed = true;
    autoScroll = {
      started: performance.now(),
      from: Math.min(scrollY, entranceScroll + innerHeight * .12),
    };
    figure.dataset.autoScroll = 'running';
    schedule();
  }
  function stopAutoScroll(state = 'cancelled') {
    if (!autoScroll) return;
    autoScroll = null;
    lastScroll = scrollY;
    figure.dataset.autoScroll = state;
  }
  function onScroll() {
    const current = scrollY;
    if (!autoScroll) {
      if (current <= Math.max(0, entranceScroll - innerHeight * .4)) {
        autoPlayed = false;
        figure.dataset.autoScroll = 'idle';
      }
      if (current > lastScroll && lastScroll < entranceScroll && current >= entranceScroll) startAutoScroll();
    }
    lastScroll = current;
    schedule();
  }
  function onWheel(event) {
    if (event.ctrlKey) return;
    if (autoScroll && event.deltaY < 0) {
      stopAutoScroll();
      return;
    }
    // Catch a large wheel gesture before it can skip past the assembly.
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
    if (delta > 0 && scrollY < entranceScroll && scrollY + delta >= entranceScroll
        && scrollY > entranceScroll - innerHeight * .3) startAutoScroll();
    if (autoScroll) event.preventDefault();
  }
  function onKeyDown(event) {
    if (!autoScroll || event.ctrlKey || event.metaKey || event.altKey
        || event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (['Escape', 'ArrowUp', 'PageUp', 'Home'].includes(event.key)) {
      stopAutoScroll();
      return;
    }
    if (['ArrowDown', 'PageDown', 'End', ' '].includes(event.key)) event.preventDefault();
  }
  const options = { signal: lifetime.signal };
  window.addEventListener('scroll', onScroll, { ...options, passive: true });
  window.addEventListener('wheel', onWheel, { ...options, passive: false });
  window.addEventListener('touchmove', event => { if (autoScroll) event.preventDefault(); }, { ...options, passive: false });
  window.addEventListener('keydown', onKeyDown, options);
  window.addEventListener('resize', () => { stopAutoScroll(); measure(); }, options);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopAutoScroll();
    schedule();
  }, options);
  preference.addEventListener('change', () => {
    if (preference.matches) stopAutoScroll();
    schedule();
  }, options);
  const resizeObserver = new ResizeObserver(measure);
  resizeObserver.observe(figure);
  resizeObserver.observe(document.body);
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    cancelAnimationFrame(frame);
    resizeObserver.disconnect();
    lifetime.abort();
  }, options);
  measure();
}
