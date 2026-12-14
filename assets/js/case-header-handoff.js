import '../css/case-header-handoff.css';

const smooth = value => value * value * (3 - 2 * value);

// Alana Platform's gesture capture, formation-paced travel, and release behavior.
export function initHeaderHandoff({ section, getBoundary, reduced, getScroller = () => null, isReady = () => true }) {
  if (!section) return;
  const lifetime = new AbortController();
  const cue = document.createElement('div');
  cue.className = 'case-scroll-cue';
  cue.hidden = true;
  cue.innerHTML = '<span role="status">Revealing summary…</span><progress max="1" value="0" aria-label="Summary transition"></progress><button type="button">Skip</button>';
  document.body.append(cue);
  const meter = cue.querySelector('progress');
  let holding = false;
  let passed = Boolean(location.hash);
  let stoppedScroller = null;
  let timeout;
  let frame = 0;
  let previousTime = 0;
  let progress = 0;
  let from = 0;
  let commandedScroll = scrollY;
  let lastScroll = scrollY;
  let touchY = null;
  const boundary = () => Math.round(Math.max(0, Math.min(getBoundary(), document.documentElement.scrollHeight - innerHeight)));
  const entrance = () => Math.min(180, Math.max(80, boundary() * .15));
  const available = () => !reduced.matches && !passed;

  function release(complete = false) {
    holding = false;
    passed ||= complete;
    clearTimeout(timeout);
    cancelAnimationFrame(frame);
    frame = 0;
    cue.hidden = true;
    stoppedScroller?.start();
    stoppedScroller = null;
    section.dataset.handoffState = complete ? 'complete' : 'idle';
    lastScroll = scrollY;
  }

  function position() {
    const next = Math.round(from + (boundary() - from) * smooth(progress));
    commandedScroll = next;
    if (Math.abs(scrollY - next) > .5) {
      getScroller()?.scrollTo(next, { immediate: true, force: true });
      window.scrollTo({ top: next, behavior: 'instant' });
    }
    lastScroll = next;
  }

  function tick(now) {
    frame = 0;
    if (!holding) return;
    const delta = Math.max(0, (now - previousTime) / 1000);
    previousTime = now;
    // Quicker travel with the same gentle settling at the summary.
    const remaining = 1 - progress;
    progress = remaining < .0005 ? 1 : progress + Math.min(remaining * (1 - Math.exp(-delta / .16)), delta / 1.8);
    meter.value = progress;
    position();
    if (progress === 1 && isReady()) release(true);
    else frame = requestAnimationFrame(tick);
  }

  function start() {
    if (!available() || holding) return;
    holding = true;
    progress = 0;
    from = Math.min(scrollY, lastScroll, boundary());
    const scroller = getScroller();
    scroller?.scrollTo(from, { immediate: true, force: true });
    if (scroller && !scroller.isStopped) {
      stoppedScroller = scroller;
      scroller.stop();
    }
    cue.hidden = false;
    section.dataset.handoffState = 'holding';
    previousTime = performance.now();
    // Never leave scrolling locked if a media asset cannot finish loading.
    timeout = setTimeout(() => release(true), 10000);
    position();
    frame = requestAnimationFrame(tick);
  }

  function gesture(event, delta) {
    if (delta < 0) { release(); return; }
    if (!delta || !available()) return;
    if (holding || scrollY < boundary() && scrollY + delta >= entrance()) {
      if (event.cancelable) event.preventDefault();
      event.stopImmediatePropagation();
      start();
    }
  }

  const options = { signal: lifetime.signal };
  window.addEventListener('wheel', event => {
    if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
    gesture(event, event.deltaY * unit);
  }, { ...options, capture: true, passive: false });
  window.addEventListener('touchstart', event => {
    touchY = event.touches.length === 1 ? event.touches[0].clientY : null;
  }, { ...options, passive: true });
  window.addEventListener('touchmove', event => {
    if (touchY === null || event.touches.length !== 1) return;
    const y = event.touches[0].clientY;
    const delta = touchY - y;
    touchY = y;
    gesture(event, delta);
  }, { ...options, capture: true, passive: false });
  window.addEventListener('keydown', event => {
    if (event.target.closest('input,textarea,select,[contenteditable="true"]')) return;
    if (event.key === 'Escape' || event.key === 'End') { release(true); return; }
    if (['ArrowUp', 'PageUp', 'Home'].includes(event.key) || event.code === 'Space' && event.shiftKey) {
      release();
      return;
    }
    if (event.target.closest('button,a')) return;
    if (event.key === 'ArrowDown') gesture(event, 40);
    if (event.key === 'PageDown' || event.code === 'Space') gesture(event, innerHeight * .9);
  }, { ...options, capture: true });
  window.addEventListener('scroll', () => {
    const current = scrollY;
    if (holding) {
      if (current < commandedScroll - 3) release();
      else if (Math.abs(current - commandedScroll) > 1) position();
      return;
    }
    if (available() && current >= entrance() && lastScroll < entrance()) start();
    else {
      if (current < boundary() * .2 && lastScroll >= boundary() * .2) {
        passed = false;
        section.dataset.handoffState = 'idle';
      }
      lastScroll = current;
    }
  }, { ...options, passive: true });
  document.addEventListener('click', event => {
    if (event.target.closest('a[href]')) release(true);
  }, { ...options, capture: true });
  document.addEventListener('portfolio:sections-open', () => release(true), options);
  cue.querySelector('button').addEventListener('click', () => release(true), options);
  reduced.addEventListener('change', () => { if (reduced.matches) release(true); }, options);
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); }, options);
  window.addEventListener('pagehide', event => {
    release();
    if (!event.persisted) { lifetime.abort(); cue.remove(); }
  }, options);
  section.dataset.handoffState = 'idle';
  return { isHolding: () => holding, destroy() { release(); lifetime.abort(); cue.remove(); } };
}
