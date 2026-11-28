import { mountFooterWater } from "../test-home-2/footer-water";

const element = document.querySelector<HTMLElement>(".contact-footer");
if (element) {
  const footer = mountFooterWater(element);
  const year = element.querySelector<HTMLElement>("[data-footer-year]");
  if (year) year.textContent = String(new Date().getFullYear());
  if (import.meta.hot) import.meta.hot.dispose(() => footer.dispose());
}
