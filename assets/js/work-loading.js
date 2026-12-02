// Set the loading state before the page paints, including direct Works links.
(() => {
  const page = document.documentElement;
  page.dataset.workState = 'loading';
  const timeout = window.setTimeout(() => {
    window.dispatchEvent(new Event('work-fallback'));
  }, 20000);

  window.addEventListener('work-ready', () => {
    if (page.dataset.workState !== 'loading') return;
    clearTimeout(timeout);
    page.dataset.workState = 'ready';
  }, { once: true });

  window.addEventListener('work-fallback', () => {
    clearTimeout(timeout);
    page.dataset.workState = 'fallback';
    const work = document.querySelector('.selected-work');
    if (work) work.dataset.fallback = 'true';
  });
})();
