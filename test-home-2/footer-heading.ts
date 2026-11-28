export function mountFooterHeading(heading: HTMLElement) {
  const text = heading.textContent?.trim() || "";
  heading.setAttribute("aria-label", text);
  heading.replaceChildren(...text.split(/\s+/).flatMap((word, index) => {
    const span = document.createElement("span");
    span.className = "footer-heading-word";
    span.textContent = word;
    span.setAttribute("aria-hidden", "true");
    span.style.setProperty("--word-delay", `${index * 90}ms`);
    return index ? [document.createTextNode(" "), span] : [span];
  }));
  heading.classList.add("footer-heading-ready");
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    heading.classList.add("footer-heading-visible");
    observer.disconnect();
  }, { threshold: 0.75, rootMargin: "0px 0px -8% 0px" });
  observer.observe(heading);
  return {
    dispose() {
      observer.disconnect();
      heading.classList.remove("footer-heading-ready", "footer-heading-visible");
      heading.removeAttribute("aria-label");
      heading.textContent = text;
    },
  };
}
