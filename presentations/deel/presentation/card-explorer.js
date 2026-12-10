import { assets, findSlide } from './slides.mjs';
import { initIssueTilt } from './issue-tilt.js';

const details = {
  issue: { label: 'Issue', points: findSlide('06A').points },
  sheet: { label: 'Construction sheet', points: [
    { title: 'Enable visual recognition', body: 'Combine drawing previews with sheet numbers and titles for faster identification.' },
    { title: 'Make document status explicit', body: "Surface the document's current status without requiring users to open the drawing." },
    { title: 'Provide operational context', body: 'Expose relevant disciplines and associated work directly on the card.' },
  ] },
  inspection: { label: 'Inspection', points: [
    { title: 'Make progress immediately visible', body: 'Surface inspection status, deadlines and unresolved issue counts at a glance.' },
    { title: 'Expose nested information', body: 'Preview associated issues and their individual statuses without an additional navigation step.' },
    { title: 'Preserve spatial context', body: 'Identify where the inspection takes place, from building level to specific zone.' },
  ] },
  rfi: { label: 'RFI', points: [
    { title: 'Surface conversation activity', body: 'Show reply count alongside status and deadline to communicate where the request stands.' },
    { title: 'Connect questions to documentation', body: 'Reference associated construction drawings directly within the card.' },
    { title: 'Clarify cross-disciplinary ownership', body: 'Expose involved disciplines and the responsible person at a glance.' },
  ] },
};
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const artwork = (id, tag = 'figure') => `<${tag} class="picture" data-asset="${id}"><img src="${assets[id].src}" alt="${escape(assets[id].alt)}" draggable="false" /></${tag}>`;
const thumbnail = id => `<span class="eyebrow card-supporting-label">${details[id].label}</span>${artwork(id, 'span')}`;
function expanded(id) {
  const sides = id === 'sheet' ? ['left', 'right', 'bottom'] : ['left', 'bottom', 'right'];
  return `${artwork(id)}<ol class="card-anatomy-callouts" aria-label="${details[id].label} card details">${details[id].points.map((point, i) => `<li class="card-anatomy-callout callout-${sides[i]}"><span class="card-anatomy-marker">${String(i + 1).padStart(2, '0')}</span><div class="card-anatomy-label"><h4>${escape(point.title)}</h4><p>${escape(point.body)}</p></div></li>`).join('')}</ol>`;
}
export function renderCardExplorer() {
  return `<div class="card-anatomy t2-card-diagram" data-card="issue"><div class="card-anatomy-plate" id="expanded-work-card" role="region" aria-label="Selected work card" aria-live="polite">${expanded('issue')}</div></div><div class="card-supporting" aria-label="Choose a card to explore">${['sheet', 'inspection', 'rfi'].map(id => `<div class="t2-card-gallery-item"><button type="button" class="card-select" data-card-select="${id}" aria-label="Explore ${details[id].label}" aria-controls="expanded-work-card">${thumbnail(id)}</button></div>`).join('')}</div>`;
}

export function initCardExplorer(root) {
  const slide = root.querySelector('.layout-cards');
  if (!slide) return () => {};
  const anatomy = slide.querySelector('.card-anatomy');
  const plate = slide.querySelector('.card-anatomy-plate');
  const supporting = slide.querySelector('.card-supporting');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const controller = new AbortController();
  const animations = new Set();
  let selected = 'issue';
  let stopTilt = initIssueTilt(slide, details[selected].label);
  function animate(element, frames, options) {
    const animation = element.animate(frames, options);
    animations.add(animation);
    animation.finished.then(() => { animation.cancel(); animations.delete(animation); }, () => {});
    return animation;
  }
  supporting.addEventListener('click', event => {
    const button = event.target.closest('[data-card-select]');
    if (!button) return;
    const next = button.dataset.cardSelect;
    stopTilt();
    button.dataset.cardSelect = selected;
    button.setAttribute('aria-label', `Explore ${details[selected].label}`);
    button.innerHTML = thumbnail(selected);
    selected = next;
    anatomy.dataset.card = selected;
    plate.innerHTML = expanded(selected);
    stopTilt = initIssueTilt(slide, details[selected].label);
    if (!reduced.matches) {
      animate(plate, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' });
      animate(button, [{ opacity: .25 }, { opacity: 1 }], { duration: 300 });
    }
  }, { signal: controller.signal });

  // Time-driven entrance: scrolling only triggers it, never scrubs or stalls it.
  const arrivals = reduced.matches ? [] : [anatomy, ...supporting.children].map((element, index) => {
    const animation = animate(element, [
      { transform: 'translateY(55cqw)', opacity: 0 },
      { transform: 'translateY(0)', opacity: 1 },
    ], { duration: 1000, delay: 180 + index * 140, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'both' });
    animation.pause();
    return animation;
  });
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= .55)) return;
    if (!reduced.matches) arrivals.forEach(animation => animation.play());
    observer.disconnect();
  }, { threshold: .55 });
  observer.observe(slide);
  reduced.addEventListener('change', () => {
    if (reduced.matches) animations.forEach(animation => animation.cancel());
  }, { signal: controller.signal });
  return () => {
    controller.abort();
    observer.disconnect();
    stopTilt();
    animations.forEach(animation => animation.cancel());
  };
}
