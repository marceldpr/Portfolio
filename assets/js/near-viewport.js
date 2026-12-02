// Keep the original artwork visible if an optional animation cannot load.
export function whenNearViewport(selector, initialize) {
  const element = document.querySelector(selector);
  if (!element) return;
  const load = () => Promise.resolve().then(initialize).catch(error => {
    console.warn('Optional animation unavailable:', selector, error);
  });
  if (!('IntersectionObserver' in window)) return;
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    void load();
  }, { rootMargin: '500px 0px' });
  observer.observe(element);
}
