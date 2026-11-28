// Let the cover arrive before initializing the case's other WebGL scenes.
// Direct visits initialize immediately, as before.
async function initialize() {
  if (document.documentElement.classList.contains('case-entering')) {
    await new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timeout);
        window.removeEventListener('portfolio:case-ready', finish);
        resolve();
      };
      const timeout = setTimeout(finish, 1500);
      window.addEventListener('portfolio:case-ready', finish, { once: true });
    });
  }
  await import('./test-2.js');
}
initialize();
