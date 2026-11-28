(() => {
  const metrics = [...document.querySelectorAll('.metrics h3')];
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  if (!metrics.length || preference.matches || !('IntersectionObserver' in window)) return;

  const records = metrics.map(element => {
    const label = element.textContent.trim();
    const value = Number(label.match(/\d+/)[0]);
    const display = document.createElement('span');
    display.setAttribute('aria-hidden', 'true');
    display.textContent = label.replace(/\d+/, '0');
    element.setAttribute('aria-label', label);
    element.replaceChildren(display);
    return { element, display, label, value, frame: 0 };
  });

  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      observer.unobserve(entry.target);
      const record = records.find(item => item.element === entry.target);
      const start = performance.now();
      const tick = now => {
        const progress = Math.min((now - start) / 1600, 1);
        const value = Math.round(record.value * (1 - Math.pow(1 - progress, 3)));
        record.display.textContent = record.label.replace(/\d+/, String(value));
        if (progress < 1) record.frame = requestAnimationFrame(tick);
      };
      record.frame = requestAnimationFrame(tick);
    });
  }, { threshold: .6, rootMargin: '0px 0px -8% 0px' });

  records.forEach(({ element }) => observer.observe(element));
  preference.addEventListener('change', () => {
    if (!preference.matches) return;
    observer.disconnect();
    records.forEach(record => {
      cancelAnimationFrame(record.frame);
      record.display.textContent = record.label;
    });
  });
})();
