(() => {
  const section = document.querySelector('.case-homepage');
  const notes = section?.querySelector('.case-home-notes');
  if (!notes) return;

  const stage = document.createElement('div');
  stage.className = 'case-home-stage';
  const viewport = document.createElement('div');
  viewport.className = 'case-home-notes-window';
  stage.append(section.querySelector('.case-homepage-device'), viewport);
  viewport.append(notes);
  section.append(stage);

  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  let enabled = false;
  let distance = 1;
  let entryHold = 0;
  let frame = 0;

  function render() {
    frame = 0;
    if (!enabled) return;
    const progress = Math.max(0, Math.min(1, (110 - section.getBoundingClientRect().top - entryHold) / distance));
    // Hold each pair briefly at either end of the scroll range.
    const slide = Math.max(0, Math.min(1, (progress - .2) / .6));
    const gap = parseFloat(getComputedStyle(notes).columnGap) || 0;
    notes.style.setProperty('--notes-offset', `${-slide * (viewport.clientWidth + gap)}px`);
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  function layout() {
    enabled = innerWidth > 800 && innerHeight >= 700 && !preference.matches;
    section.classList.toggle('has-horizontal-notes', enabled);
    if (enabled && stage.offsetHeight > innerHeight - 140) {
      enabled = false;
      section.classList.remove('has-horizontal-notes');
    }
    if (enabled) {
      distance = innerHeight * .9;
      // Give incoming scroll momentum more room before the first pair starts moving.
      entryHold = innerHeight * .12;
      section.style.setProperty('--notes-scroll-height', `${stage.offsetHeight + entryHold + distance}px`);
      // The scroll transition itself reveals both pairs; avoid a second entrance animation.
      notes.querySelectorAll('[data-reveal]').forEach(element => {
        element.dataset.reveal = 'complete';
        element.getAnimations().forEach(animation => animation.cancel());
      });
    } else {
      section.style.removeProperty('--notes-scroll-height');
      notes.style.removeProperty('--notes-offset');
    }
    render();
  }

  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', layout);
  preference.addEventListener('change', layout);
  new ResizeObserver(layout).observe(stage);
  document.fonts.ready.then(layout);
  layout();
})();
