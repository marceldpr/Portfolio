(() => {
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const header = document.querySelector('.header');
  const sections = [...document.querySelectorAll('[data-header-theme]')];
  const lenis = window.Lenis ? new window.Lenis({ duration: 1, smoothWheel: !preference.matches, autoRaf: true }) : null;
  window.alanaPageScroller = lenis;
  let scheduled = false;
  function updateHeader() {
    scheduled = false;
    const sampleY = header.getBoundingClientRect().height / 2;
    const section = sections.find(element => {
      const box = element.getBoundingClientRect();
      return box.top <= sampleY && box.bottom > sampleY;
    });
    header.classList.toggle('is-light', !section || section.dataset.headerTheme === 'light');
    header.classList.toggle('is-black', Boolean(section?.classList.contains('lessons-section')));
  }
  function scheduleUpdate() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(updateHeader);
  }
  addEventListener('scroll', scheduleUpdate, { passive: true });
  addEventListener('resize', scheduleUpdate);
  addEventListener('load', scheduleUpdate);
  preference.addEventListener('change', () => {
    if (lenis) lenis.options.smoothWheel = !preference.matches;
  });
  document.querySelector('.footer-mark').addEventListener('click', event => {
    if (!lenis || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    lenis.scrollTo(0, { immediate: preference.matches });
  });
  updateHeader();
})();
