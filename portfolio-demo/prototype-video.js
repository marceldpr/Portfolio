(() => {
  const video = document.querySelector('[data-autoplay-on-view]');
  if (!video) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let visible = false;
  let userPaused = false;
  const sync = () => {
    if (visible && !document.hidden && !userPaused && !reduced.matches) {
      video.play().catch(() => {});
    } else if (!video.paused) {
      video.pause();
    }
  };
  video.muted = true;
  video.addEventListener('pause', () => {
    if (visible && !document.hidden && !video.ended && !reduced.matches) userPaused = true;
  });
  video.addEventListener('play', () => { userPaused = false; });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && entry.intersectionRatio >= .35;
    sync();
  }, { threshold: [0, .35] }).observe(video);
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', sync);
})();
