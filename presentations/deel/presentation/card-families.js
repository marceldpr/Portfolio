// Follow the outgoing gallery with the selected cards, then their explanation.
export function initCardFamilies(root) {
  const section = root.querySelector('[data-story-id="06D"]');
  if (!section) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = matchMedia('(max-width: 767px)');
  const cards = [...section.querySelectorAll('.family-card .picture')];
  const scene = section.querySelector('.card-families');
  const text = [...section.querySelectorAll('.family-title, .family-copy')];
  // Measured from Skiper 32's rendered entrance: Y, Z, X tilt, and
  // completion point. Preserve its depth/rotation relationship, scaled to
  // this scene, and play its scroll progression automatically in one second.
  const entrances = [
    [2150, -450, -45, .7],
    [1720, -720, -67, 1],
    [1380, -380, -38, .8],
    [1890, -890, -82, .9],
    [2540, -540, -53, 1],
    [1760, -760, -71, 1],
    [1420, -420, -42, .75],
    [1950, -950, -89, .85],
    [1480, -480, -48, .7],
  ];
  let visible = false;
  let animations = [];

  function reset() {
    animations.forEach(animation => animation.cancel());
    animations = [];
  }
  function configure() {
    // Arm the hidden starting state before scrolling can expose this section.
    // IntersectionObserver runs after layout, so hiding only in enter() flashes
    // the final layout for a frame during the automatic handoff.
    section.toggleAttribute('data-card-families-motion', !reduced.matches && !mobile.matches);
    reset();
    if (visible) enter();
  }
  function enter() {
    reset();
    if (reduced.matches || mobile.matches) return;
    const scale = scene.clientHeight / 863;
    scene.style.setProperty('--family-perspective', `${200 * scale}px`);
    cards.forEach((card, index) => {
      const [y, z, tilt, completion] = entrances[index];
      animations.push(card.animate([
        { transform: `translateY(${y * scale}px) translateZ(${z * scale}px) rotateX(${tilt}deg)`, opacity: 0 },
        { transform: 'translateY(0) translateZ(0) rotateX(0deg)', opacity: 1 },
      ], { duration: 1000 * completion, easing: 'linear', fill: 'both' }));
    });
    text.forEach(element => animations.push(element.animate([
      { transform: 'translateY(12px)', opacity: 0 },
      { transform: 'translateY(0)', opacity: 1 },
    ], { duration: 400, delay: 1000, easing: 'ease-out', fill: 'both' })));
  }
  const observer = new IntersectionObserver(([entry]) => {
    const entering = entry.isIntersecting && entry.intersectionRatio >= .55;
    if (entering && !visible) {
      visible = true;
      section.querySelectorAll('img').forEach(image => { image.loading = 'eager'; });
      enter();
    } else if (!entering) {
      visible = false;
      reset();
    }
  }, { threshold: [0, .55] });
  configure();
  observer.observe(section);
  reduced.addEventListener('change', configure);
  mobile.addEventListener('change', configure);
}
