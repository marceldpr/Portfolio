const clamp = (value) => Math.max(0, Math.min(1, value));
const ease = (value) => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};
const mix = (from, to, progress) => from + (to - from) * progress;

export function initHeroRibbon() {
  const source = document.querySelector('.t2-intro-cover');
  const sourceVideo = source?.querySelector('video');
  const destination = document.querySelector('.t2-summary-video');
  const track = document.querySelector('.t2-summary-media-track');
  if (!sourceVideo || !destination || !track) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return;
  canvas.className = 't2-hero-flight';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  document.body.append(canvas);

  const front = document.createElement('canvas');
  const back = new Image();
  let frame = 0;
  let captured = false;
  let viewportWidth = 0;
  let viewportHeight = 0;

  function drawRibbon(image, x, y, width, height, progress, entering) {
    // A shallow, fixed bow gives the image stiffness without a travelling wave.
    // Its full size and opacity remain constant throughout the sweep.
    const bend = Math.sin(Math.PI * progress);
    const direction = entering ? -1 : 1;
    const curve = (u) => direction * bend * height * (
      .025 * 4 * u * (1 - u)
      + .02 * (u - .5)
    );
    const strips = 80;
    const stripWidth = width / strips;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    for (let index = 0; index < strips; index++) {
      const u = index / strips;
      const shift = curve(u);
      const slope = (curve((index + 1) / strips) - shift) / stripWidth;
      context.save();
      context.translate(x + index * stripWidth, y + shift);
      context.transform(1, slope, 0, 1, 0, 0);
      // Cover the antialiased edge of each strip, including fractional scroll positions.
      const overlap = index === strips - 1 ? 0 : 2;
      context.drawImage(image, u * image.width, 0,
        image.width / strips + overlap * image.width / width, image.height,
        0, 0, stripWidth + overlap, height);
      context.restore();
    }
  }

  function update() {
    frame = 0;
    const enabled = !reduced.matches && sourceVideo.readyState >= 2
      && back.complete && back.naturalWidth > 0
      && destination.closest('.t2-summary').hasAttribute('data-scroll-video');
    if (!enabled) {
      canvas.hidden = true;
      source.removeAttribute('data-flight-away');
      destination.removeAttribute('data-flight-pending');
      captured = false;
      return;
    }

    const from = source.getBoundingClientRect();
    const to = destination.getBoundingClientRect();
    const start = Math.max(0, scrollY + from.top - 120);
    const end = scrollY + track.getBoundingClientRect().top - 120;
    const progress = clamp((scrollY - start) / Math.max(1, end - start));
    const active = progress > 0 && progress < 1;
    source.toggleAttribute('data-flight-away', progress > 0);
    destination.toggleAttribute('data-flight-pending', progress < 1);
    canvas.hidden = !active;
    if (!active) {
      captured = false;
      return;
    }

    if (!captured) {
      front.width = sourceVideo.videoWidth;
      front.height = sourceVideo.videoHeight;
      front.getContext('2d').drawImage(sourceVideo, 0, 0);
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

    if (progress < .46) {
      const departure = ease(progress / .46);
      const x = mix(from.left, innerWidth + 32, departure);
      drawRibbon(front, x, 120, from.width, from.height, departure, false);
    } else if (progress > .54) {
      // Re-enter from beyond the bottom-left corner and rise into the summary slot.
      const arrival = ease((progress - .54) / .46);
      const x = mix(-to.width - 32, to.left, arrival);
      const y = mix(innerHeight + 32, Math.max(120, to.top), arrival);
      drawRibbon(back, x, y, to.width, to.height, arrival, true);
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  back.addEventListener('load', schedule);
  back.src = destination.poster;
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  window.addEventListener('pageshow', schedule);
  sourceVideo.addEventListener('loadeddata', schedule);
  destination.addEventListener('loadedmetadata', schedule);
  reduced.addEventListener('change', schedule);
  new ResizeObserver(schedule).observe(track);
  document.fonts.ready.then(schedule);
  schedule();
}
