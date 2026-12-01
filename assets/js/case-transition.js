// Parser-blocking on purpose: destination names must exist before its first
// paint, when the browser captures the shared-element transition.
(() => {
  let entry;
  try {
    entry = JSON.parse(sessionStorage.getItem('portfolio-case-entry') || 'null');
  } catch { /* Ordinary links remain usable without session storage. */ }
  const arriving = entry && entry.href === location.pathname && Date.now() - entry.at < 15000;
  if (arriving) {
    document.documentElement.classList.add('case-arrived');
    if (entry.animate) document.documentElement.classList.add('case-entering');
    if (entry.animate && entry.variant === 'flip') {
      document.documentElement.classList.add('case-flip', 'case-flip-arrived');
    }
    try { sessionStorage.removeItem('portfolio-case-entry'); } catch { /* Optional state. */ }
  }
  function finishEntrance() {
    document.documentElement.classList.remove('case-entering', 'case-flip');
    window.dispatchEvent(new Event('portfolio:case-ready'));
  }
  let transitionSeen = false;
  window.addEventListener('pagereveal', (event) => {
    transitionSeen = true;
    if (!event.viewTransition) { finishEntrance(); return; }
    if (!arriving || !entry.animate) { event.viewTransition.skipTransition(); return; }
    event.viewTransition.finished.finally(finishEntrance);
  });
  window.addEventListener('pageshow', () => {
    // Navigation can skip its transition (for example after a slow load).
    requestAnimationFrame(() => {
      if (!transitionSeen) finishEntrance();
    });
  });
  window.addEventListener('pageswap', (event) => {
    if (event.viewTransition && !document.documentElement.classList.contains('case-leaving')) {
      event.viewTransition.skipTransition();
    }
  });
  document.addEventListener('DOMContentLoaded', () => {
    if (!arriving) return;
    // Keep the experimental gallery as the return destination for this visit.
    document.querySelectorAll('[data-case-transition="header"] a, .t2-header a, .t3-header a, .navigation_prj a').forEach((link) => {
      if (link.pathname === '/') link.href = '/#work-section';
    });
  });
})();
