(() => {
  const grid = document.querySelector('.problems-section .card-grid');
  if (!grid || !Element.prototype.animate) return;
  const cards = [...grid.querySelectorAll('.card')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const completed = new Set();
  let active = null;
  let previousY = scrollY;
  let touchY = null;
  const cue = document.createElement('button');
  cue.className = 'problem-continue';
  cue.type = 'button';
  cue.textContent = 'Continue ↓';
  cue.hidden = true;
  document.body.append(cue);

  function groups() {
    const headerHeight = document.querySelector('.header').offsetHeight;
    const available = innerHeight - headerHeight - 48;
    if (grid.offsetHeight <= available) return [cards];
    // On smaller screens, keep only the current row in view.
    return cards.reduce((rows, card) => {
      const row = rows.find(items => items[0].offsetTop === card.offsetTop);
      if (row) row.push(card);
      else rows.push([card]);
      return rows;
    }, []);
  }

  function boundary(group) {
    const first = group[0];
    const height = Math.max(...group.map(card => card.offsetHeight));
    const groupHeight = group.length === cards.length ? grid.offsetHeight : height;
    const inset = Math.max(document.querySelector('.header').offsetHeight + 20, (innerHeight - groupHeight) / 2);
    return Math.max(0, scrollY + first.getBoundingClientRect().top - inset);
  }

  function finish() {
    if (!active) return;
    const { group, animations, timer, resume } = active;
    active = null;
    clearTimeout(timer);
    animations.forEach(animation => animation.cancel());
    group.forEach(card => { card.dataset.reveal = 'complete'; completed.add(card); });
    cue.hidden = true;
    if (resume) window.alanaPageScroller?.start();
    previousY = scrollY;
  }

  function hold(group, position) {
    const scroller = window.alanaPageScroller;
    const resume = Boolean(scroller && !scroller.isStopped);
    active = { group, animations: [], timer: null, position, resume };
    scroller?.scrollTo(position, { immediate: true, force: true });
    if (resume) scroller.stop();
    window.scrollTo({ top: position, behavior: 'instant' });
    cue.hidden = false;
    group.forEach((card, index) => {
      card.dataset.reveal = 'playing';
      const animation = card.animate([
        { opacity: 0, transform: 'translateY(24px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ], { duration: 500, delay: index * 400, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
      active.animations.push(animation);
    });
    const current = active;
    Promise.all(current.animations.map(animation => animation.finished.catch(() => {})))
      .then(() => { if (active === current) finish(); });
    // Always release even if animation frames stall or the tab is suspended.
    current.timer = setTimeout(finish, 2100);
  }

  function onScroll() {
    if (active) {
      if (scrollY < active.position - 3) finish();
      else if (Math.abs(scrollY - active.position) > 1) {
        window.scrollTo({ top: active.position, behavior: 'instant' });
      }
      return;
    }
    if (reduced.matches) return;
    const next = groups().find(group => group.some(card => !completed.has(card)));
    if (next) {
      const position = boundary(next);
      if (scrollY > previousY && previousY <= position && scrollY >= position) hold(next, position);
    }
    previousY = scrollY;
  }

  function sync() {
    finish();
    groups().forEach(group => {
      const passed = scrollY >= boundary(group);
      group.forEach(card => {
        if (reduced.matches || passed || completed.has(card)) {
          completed.add(card);
          card.dataset.reveal = 'complete';
        } else card.dataset.reveal = 'pending';
      });
    });
    previousY = scrollY;
  }

  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('wheel', event => {
    if (!active || event.ctrlKey) return;
    if (event.deltaY < 0) finish();
    else if (event.deltaY > 0) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, { passive: false, capture: true });
  addEventListener('touchstart', event => { touchY = event.touches[0]?.clientY; }, { passive: true });
  addEventListener('touchmove', event => {
    const y = event.touches[0]?.clientY;
    if (active && touchY != null && event.touches.length === 1) {
      if (y > touchY) finish();
      else event.preventDefault();
    }
    touchY = y;
  }, { passive: false });
  addEventListener('keydown', event => {
    if (!active || event.target.closest('input,textarea,select,[contenteditable="true"]')) return;
    if (['Escape','End','Home','ArrowUp','PageUp','Tab'].includes(event.key) || (event.code === 'Space' && event.shiftKey)) finish();
    else if (!event.target.closest('a,button') && (['ArrowDown','PageDown'].includes(event.key) || event.code === 'Space')) event.preventDefault();
  });
  document.addEventListener('click', event => { if (event.target.closest('a[href]')) finish(); }, { capture: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) finish(); });
  document.addEventListener('portfolio:sections-open', finish);
  cue.addEventListener('click', finish);
  addEventListener('resize', sync, { passive: true });
  reduced.addEventListener('change', sync);
  sync();
})();
