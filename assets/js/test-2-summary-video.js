import Lenis from 'lenis';

export function initSummaryVideo() {
  const section = document.querySelector('.t2-summary');
  const video = section?.querySelector('video');
  if (!video) return;
  const grid = section.querySelector('.t2-summary-grid');
  const track = section.querySelector('.t2-summary-media-track');
  const media = section.querySelector('.t2-summary-media');
  const copy = section.querySelector('.t2-summary-copy');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = matchMedia('(max-width: 767px)');
  let enabled = false;
  let distance = 0;
  let frame = 0;
  let targetTime = 0;
  let scroller;
  let previousTop = Infinity;
  let playRequested = false;

  function seek() {
    // Coalesce trackpad events while the browser decodes the previous seek.
    if (enabled && !mobile.matches && !video.seeking && Math.abs(video.currentTime - targetTime) > .015) {
      video.currentTime = targetTime;
    }
  }

  function update() {
    frame = 0;
    if (!enabled) return;
    if (mobile.matches) {
      const rect = track.getBoundingClientRect();
      const entrance = innerHeight * .75;
      // Finish a partial downward gesture with the artwork and its copy together.
      if (rect.top < previousTop && previousTop >= entrance && rect.top < entrance && rect.top > 120) {
        scroller?.scrollTo(scrollY + rect.top - 120, { duration: .65, lock: true });
      }
      previousTop = rect.top;
      if (rect.top < innerHeight * .5 && rect.bottom > 100 && !document.hidden) {
        if (!playRequested && !video.ended) {
          playRequested = true;
          video.play().catch(() => { video.controls = true; });
        }
      } else {
        video.pause();
        playRequested = false;
      }
      return;
    }
    const start = grid.getBoundingClientRect().top;
    const progress = Math.max(0, Math.min(1, (120 - start) / distance));
    // Seek to the last decodable frame and hold it before the sticky area exits.
    targetTime = progress * Math.max(0, video.duration - 1 / 30);
    seek();
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  function configure() {
    enabled = !reduced.matches && Number.isFinite(video.duration) && !video.error;
    section.toggleAttribute('data-scroll-video', enabled && !mobile.matches);
    section.toggleAttribute('data-summary-autoplay', enabled && mobile.matches);
    video.controls = !enabled;
    section.style.removeProperty('--summary-scroll-height');
    section.style.removeProperty('--summary-copy-top');
    if (enabled && mobile.matches) {
      scroller ??= new Lenis({ autoRaf: true, smoothWheel: false });
      schedule();
      return;
    }
    scroller?.destroy();
    scroller = null;
    playRequested = false;
    video.pause();
    if (!enabled) return;
    distance = Math.max(1600, innerHeight * 2);
    const contentHeight = Math.max(media.offsetHeight, copy.offsetHeight);
    section.style.setProperty('--summary-scroll-height', `${contentHeight + distance + 160}px`);
    // Tall copy scrolls into view before holding; no text is clipped on short screens.
    section.style.setProperty('--summary-copy-top', `${Math.min(120, innerHeight - copy.offsetHeight - 48)}px`);
    schedule();
  }

  video.addEventListener('loadedmetadata', configure);
  video.addEventListener('seeked', seek);
  video.addEventListener('error', configure);
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', configure, { passive: true });
  reduced.addEventListener('change', configure);
  mobile.addEventListener('change', configure);
  document.addEventListener('visibilitychange', schedule);
  new ResizeObserver(configure).observe(copy);
  document.fonts.ready.then(configure);
  configure();
}
