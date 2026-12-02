const element = document.querySelector<HTMLElement>(".contact-footer");
if (element) {
  const year = element.querySelector<HTMLElement>("[data-footer-year]");
  if (year) year.textContent = String(new Date().getFullYear());
  let disposed = false;
  let footer: { dispose(): void } | undefined;
  const observer = new IntersectionObserver(async entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    try {
      const { mountFooterWater } = await import("../test-home-2/footer-water");
      if (!disposed) footer = mountFooterWater(element);
    } catch (error) {
      console.warn("Footer animation unavailable:", error);
    }
  }, { rootMargin: "500px 0px" });
  observer.observe(element);
  if (import.meta.hot) import.meta.hot.dispose(() => {
    disposed = true;
    observer.disconnect();
    footer?.dispose();
  });
}
