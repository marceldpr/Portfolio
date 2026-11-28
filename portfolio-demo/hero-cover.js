(() => {
  const video = document.querySelector('.hero-cover video');
  if (!video) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let visible = false;
  const sync = () => {
    if (visible && !document.hidden && !reduced.matches) {
      video.play().catch(() => {});
    } else {
      video.pause();
      if (reduced.matches) video.currentTime = 0;
    }
  };
  // Disable native autoplay before applying visibility and motion preferences.
  video.autoplay = false;
  sync();
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }, { threshold: 0 }).observe(video);
  reduced.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
})();
