(() => {
  const section = document.querySelector('.problems-section');
  if (!section || !Element.prototype.animate) return;
  const stage = section.querySelector('.problem-stage');
  const cards = [...section.querySelectorAll('.problem-card-slot')];
  const counter = section.querySelector('.problem-step');
  const desktop = matchMedia('(min-width: 1024px) and (min-height: 720px)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let animations = [];
  let frame = 0;
  const clamp = value => Math.min(1, Math.max(0, value));

  function update() {
    frame = 0;
    if (!animations.length) return;
    const padding = parseFloat(getComputedStyle(section).paddingTop);
    const top = parseFloat(getComputedStyle(stage).top);
    const distance = section.clientHeight - padding - stage.offsetHeight;
    const progress = clamp((top - section.getBoundingClientRect().top - padding) / distance);
    animations.forEach(animation => { animation.currentTime = progress * 1000; });
    const active = progress < .12 ? 1 : progress < .39 ? 2 : progress < .66 ? 3 : 4;
    counter.textContent = `0${active} — 04`;
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  function configure() {
    animations.forEach(animation => animation.cancel());
    animations = [];
    const enabled = desktop.matches && !reduced.matches;
    section.classList.toggle('has-problem-stack', enabled);
    if (enabled) {
      animations = cards.map((card, index) => {
        const resting = { transform: 'translateY(0)' };
        const waiting = { transform: 'translateY(100vh)' };
        const start = .12 + (index - 1) * .27;
        const frames = index === 0 ? [resting, resting] : [
          { ...waiting, offset: 0 },
          { ...waiting, offset: start, easing: 'cubic-bezier(.25,.46,.45,.94)' },
          { ...resting, offset: start + .20 },
          { ...resting, offset: 1 }
        ];
        const animation = card.animate(frames, { duration: 1000, fill: 'both' });
        animation.pause();
        return animation;
      });
    }
    schedule();
  }
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  desktop.addEventListener('change', configure);
  reduced.addEventListener('change', configure);
  configure();
})();
