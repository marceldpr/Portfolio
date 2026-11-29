const clamp = (value) => Math.max(0, Math.min(1, value));
const mix = (from, to, progress) => from + (to - from) * progress;
const ease = (start, end, value) => {
  const t = clamp((value - start) / (end - start));
  return t * t * (3 - 2 * t);
};

export function initHeroDepth() {
  const intro = document.querySelector('.t2-intro');
  const content = intro?.querySelector('.t2-intro-content');
  const source = intro?.querySelector('.t2-intro-cover');
  const sourceVideo = source?.querySelector('video');
  const destination = document.querySelector('.t2-summary-video');
  const track = document.querySelector('.t2-summary-media-track');
  if (!intro || !content || !sourceVideo || !destination || !track) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = matchMedia('(max-width: 767px)');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return;
  canvas.className = 't2-hero-flight';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  document.body.append(canvas);

  const front = document.createElement('canvas');
  const cover = new Image();
  const back = new Image();
  let frame = 0;
  let captured = false;
  let viewportWidth = 0;
  let viewportHeight = 0;

  function reset() {
    canvas.hidden = true;
    intro.removeAttribute('data-depth-transition');
    source.removeAttribute('data-flight-away');
    destination.removeAttribute('data-flight-pending');
    for (const name of ['y', 'decoration']) {
      intro.style.removeProperty(`--hero-recede-${name}`);
    }
    captured = false;
  }

  function update() {
    frame = 0;
    const summary = destination.closest('.t2-summary');
    const usePoster = mobile.matches && cover.complete && cover.naturalWidth > 0;
    const enabled = !reduced.matches && (usePoster || sourceVideo.readyState >= 2)
      && back.complete && back.naturalWidth > 0
      && (summary.hasAttribute('data-scroll-video') || summary.hasAttribute('data-summary-autoplay'));
    if (!enabled) { reset(); return; }

    const from = source.getBoundingClientRect();
    const to = destination.getBoundingClientRect();
    const start = Math.max(0, scrollY + from.top - 120);
    const end = scrollY + track.getBoundingClientRect().top - 120;
    // Scroll positions can round down to a whole pixel on Safari.
    const progress = scrollY >= end - 1 ? 1 : clamp((scrollY - start) / Math.max(1, end - start));
    const active = progress > 0 && progress < 1;
    const textStart = Math.max(0, scrollY + intro.getBoundingClientRect().top + content.offsetTop - 120);
    const textShift = Math.max(0, scrollY - textStart);
    intro.toggleAttribute('data-depth-transition', textShift > 0);

    // Hold the text at its original size while the hero's bottom edge rises
    // over it. Clipping makes the following section cover it from below.
    intro.style.setProperty('--hero-recede-y', `${textShift}px`);
    intro.style.setProperty('--hero-recede-decoration', `${.32 * (1 - ease(0, .6, progress))}`);

    if (!active) {
      source.toggleAttribute('data-flight-away', progress === 1);
      destination.toggleAttribute('data-flight-pending', progress === 0);
      canvas.hidden = true;
      captured = false;
      return;
    }
    if (!captured) {
      // A decoded poster remains drawable while iOS pauses or seeks the video.
      const image = usePoster ? cover : sourceVideo;
      front.width = usePoster ? cover.naturalWidth : sourceVideo.videoWidth;
      front.height = usePoster ? cover.naturalHeight : sourceVideo.videoHeight;
      try {
        front.getContext('2d').drawImage(image, 0, 0);
      } catch {
        reset();
        return;
      }
      captured = true;
    }
    if (viewportWidth !== innerWidth || viewportHeight !== innerHeight) {
      viewportWidth = innerWidth;
      viewportHeight = innerHeight;
      const dpr = Math.min(devicePixelRatio, 2);
      canvas.width = Math.round(innerWidth * dpr);
      canvas.height = Math.round(innerHeight * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    context.clearRect(0, 0, innerWidth, innerHeight);

    // One rigid foreground card crosses the section boundary, then expands
    // into the destination. The source and destination rectangles match exactly
    // at both ends, including when reversing or resizing the page.
    // Hold the picture steady for the first part of the text's departure.
    const pictureProgress = clamp((progress - .27) / .73);
    const travel = ease(0, 1, pictureProgress);
    const arc = Math.sin(Math.PI * pictureProgress);
    const scale = 1 - .12 * arc;
    const width = mix(from.width, to.width, travel) * scale;
    const height = mix(from.height, to.height, travel) * scale;
    const x = mix(from.left + from.width / 2, to.left + to.width / 2, travel);
    const targetTop = Math.max(120, to.top);
    const y = mix(120 + from.height / 2, targetTop + to.height / 2, travel)
      + Math.min(96, innerHeight * .1) * arc;
    const crossfade = ease(.62, .91, progress);

    context.save();
    context.translate(x, y);
    context.rotate(-.045 * arc);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(front, -width / 2, -height / 2, width, height);
    if (crossfade > 0) {
      context.globalAlpha = crossfade;
      context.drawImage(back, -width / 2, -height / 2, width, height);
    }
    context.restore();
    // Hide the real media only after its replacement has been painted.
    source.setAttribute('data-flight-away', '');
    destination.setAttribute('data-flight-pending', '');
    canvas.hidden = false;
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  back.addEventListener('load', schedule);
  back.src = destination.poster;
  cover.addEventListener('load', schedule);
  cover.src = sourceVideo.poster;
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  window.addEventListener('pageshow', schedule);
  sourceVideo.addEventListener('loadeddata', schedule);
  destination.addEventListener('loadedmetadata', schedule);
  reduced.addEventListener('change', schedule);
  mobile.addEventListener('change', () => { reset(); schedule(); });
  new ResizeObserver(schedule).observe(track);
  document.fonts.ready.then(schedule);
  schedule();
}
