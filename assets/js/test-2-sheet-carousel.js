export function initSheetCarousel() {
  document.querySelectorAll('.t2-sheet-carousel').forEach(initCarousel);
}

function initCarousel(section) {
  const stage = section.querySelector('.t2-sheet-carousel-stage');
  const track = section.querySelector('.t2-sheet-carousel-track');
  const panels = [...track.children];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const enoughHeight = matchMedia('(min-height: 650px)');
  let motion;
  let stepDistance = 0;
  let middleDistance = 0;
  let top = 0;
  let frame = 0;
  let index = -1;
  let transitionStart = 0;
  let transitionFrom = 0;
  let transitioning = false;
  let middleHoldUntil = 0;
  let holdTimer = 0;
  const scrollDistanceScale = .7;
  const finalHoldScale = .55;
  const hold = 160 * scrollDistanceScale;
  const transitionDuration = 900;
  const middlePause = 1100;
  const middleIndex = Math.floor(panels.length / 2);

  function update(now) {
    frame = 0;
    if (!motion) return;
    const rect = section.getBoundingClientRect();
    const scrollDistance = top - rect.top - hold;
    const middleTravel = Math.max(0, Math.min(middleDistance, scrollDistance - stepDistance * middleIndex));
    const progress = Math.max(0, Math.min(panels.length - 1, (scrollDistance - middleTravel) / stepDistance));
    // A small buffer keeps trackpad jitter from reversing a transition.
    let next = index < 0 || Math.abs(progress - index) > .6 ? Math.round(progress) : index;
    const visible = rect.top < innerHeight && rect.bottom > top;
    if (visible && index >= 0) {
      // Visit each panel, even when one scroll gesture crosses two thresholds.
      next = index + Math.sign(next - index);
      if (index === middleIndex && (transitioning || now < middleHoldUntil)) next = index;
    }
    if (next !== index) {
      const initializing = index < 0;
      clearTimeout(holdTimer);
      middleHoldUntil = 0;
      index = next;
      transitionFrom = Number(motion.currentTime) || 0;
      transitionStart = now;
      transitioning = !initializing;
      if (initializing) motion.currentTime = index / (panels.length - 1) * 1000;
      section.dataset.carouselPanel = String(index + 1);
    }
    if (transitioning) {
      const amount = Math.min(1, (now - transitionStart) / transitionDuration);
      const target = index / (panels.length - 1) * 1000;
      const eased = amount * amount * (3 - 2 * amount);
      motion.currentTime = transitionFrom + (target - transitionFrom) * eased;
      transitioning = amount < 1;
      if (transitioning) schedule();
      else if (index === middleIndex) {
        // Start the pause only once the middle panel is fully in place.
        middleHoldUntil = now + middlePause;
        holdTimer = window.setTimeout(schedule, middlePause);
      }
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  function configure() {
    clearTimeout(holdTimer);
    middleHoldUntil = 0;
    motion?.cancel();
    motion = null;
    index = -1;
    transitioning = false;
    const enabled = !reduced.matches && enoughHeight.matches;
    section.toggleAttribute('data-scroll-carousel', enabled);
    if (!enabled) {
      section.style.removeProperty('--carousel-height');
      return;
    }
    const distance = panels.at(-1).offsetLeft - panels[0].offsetLeft;
    stepDistance = Math.min(1000, innerHeight) * scrollDistanceScale;
    middleDistance = Math.min(700, innerHeight * .75) * scrollDistanceScale;
    // Keep the final panel pinned while the remaining scroll momentum passes.
    // This reading space is separate from the horizontal transition distance.
    const finalHoldDistance = Math.max(900, innerHeight * 1.25) * finalHoldScale;
    top = parseFloat(getComputedStyle(stage).top);
    section.style.setProperty('--carousel-height', `${stage.offsetHeight + stepDistance * (panels.length - 1) + middleDistance + finalHoldDistance + hold * 2}px`);
    motion = track.animate([
      { transform: 'translateX(0)' },
      { transform: `translateX(${-distance}px)` },
    ], { duration: 1000, fill: 'both', easing: 'linear' });
    motion.pause();
    schedule();
  }

  // Native vertical scrolling selects the snapped panel. Never capture wheel,
  // touch, or keyboard input: continuous trackpad momentum must always exit.
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', configure, { passive: true });
  reduced.addEventListener('change', configure);
  enoughHeight.addEventListener('change', configure);
  configure();
}
