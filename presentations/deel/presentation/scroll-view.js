import { initPersonaExplorers } from './persona-explorer.js';
import { initScrollMotion } from './motion.js';
import { initCardReveal } from './card-reveal.js';
import { initCardFamilies } from './card-families.js';
import { initCardExplorer } from './card-explorer.js';
import { initSheetGalleries } from './sheet-gallery.js';

export function initScrollView({ slides, assets, frame, content, heading, media, escape, bindMedia }) {
  const $ = selector => document.querySelector(selector);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = matchMedia('(max-width: 767px)');
  let current = 0;
  let scheduled = false;
  let anchor = { id: slides[0].id, fraction: 0, panel: 0 };
  document.body.classList.add('scroll-view');
  $('#stage').classList.add('scroll-story');

  const demo = slide => `${heading(slide)}<div class="t2-sheet-carousel-viewport"><div class="t2-sheet-carousel-track">${slide.media.map((id, i) => `<section class="scroll-demo-panel" data-panel="${i}">${media(id, slide.labels[i])}<div class="scroll-demo-copy"><h3>${escape(slide.labels[i])}</h3><p>${escape(slide.details[i])}</p></div></section>`).join('')}</div></div><div class="scroll-demo-progress" data-text-static>${slide.labels.map((label, i) => `<button data-scroll-step="${i}" aria-label="Go to ${escape(label)}">${escape(label)}</button>`).join('')}</div>`;
  $('#stage').innerHTML = slides.map(slide => `<section class="story-section ${slide.layout === 'demo' ? 't2-sheet-carousel' : ''} ${slide.dark ? 'story-statement' : ''}" id="story-${slide.id}" data-story-id="${slide.id}" aria-label="${escape(slide.title)}"><div class="story-pin ${slide.layout === 'demo' ? 't2-sheet-carousel-stage' : ''}">${frame(slide, slide.layout === 'demo' ? demo(slide) : content(slide))}</div></section>`).join('');
  // Load only nearby stills and recordings on the long page.
  $('#stage').querySelectorAll('img').forEach((image, i) => { if (i > 0) image.loading = 'lazy'; });
  $('#stage').querySelectorAll('video').forEach(video => { video.preload = 'none'; });
  bindMedia();
  const sections = [...document.querySelectorAll('.story-section')];
  const configureMobile = () => sections.forEach(section => section.classList.toggle('story-mobile', mobile.matches));
  configureMobile();
  mobile.addEventListener('change', configureMobile);
  initScrollMotion($('#stage'));
  initCardFamilies($('#stage'));
  initCardExplorer($('#stage'));
  initPersonaExplorers($('#stage'), assets);
  initSheetGalleries($('#stage'));
  initCardReveal($('#stage'), () => go('06D', 'instant'));

  const urlFor = id => {
    const url = new URL(location.href);
    url.searchParams.delete('mode');
    url.searchParams.set('view', 'scroll');
    url.hash = id;
    return url;
  };
  function update() {
    scheduled = false;
    sections.forEach(section => {
      const pinned = section.hasAttribute('data-scroll-carousel') && !mobile.matches;
      const active = Number(section.dataset.carouselPanel || 1) - 1;
      section.querySelectorAll('.scroll-demo-panel').forEach((panel, step) => {
        panel.inert = pinned && step !== active;
      });
    });
    const midpoint = innerHeight * .5;
    const found = sections.findIndex(section => {
      const rect = section.getBoundingClientRect();
      return rect.top <= midpoint && rect.bottom > midpoint;
    });
    if (found >= 0) current = found;
    const section = sections[current];
    const slide = slides[current];
    anchor = {
      id: slide.id,
      fraction: Math.max(0, -section.getBoundingClientRect().top / section.offsetHeight),
      panel: Number(section.dataset.carouselPanel || 1) - 1,
    };
    $('#counter').textContent = `${String(current + 1).padStart(2, '0')} / ${slides.length}`;
    $('#chapter-label').textContent = slide.chapter;
    $('#overview-label').textContent = slide.chapter;
    $('#overview-button').setAttribute('aria-label', `Open overview — ${slide.chapter}`);
    $('#overview-grid').querySelectorAll('[data-scroll-go]').forEach(item => {
      const selected = item.dataset.scrollGo === slide.id;
      item.classList.toggle('selected', selected);
      if (selected) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    $('#build-label').textContent = section.hasAttribute('data-scroll-carousel') && !mobile.matches
      ? `Scroll to explore · ${section.dataset.carouselPanel || 1} / 3`
      : '';
    $('#previous').disabled = current === 0;
    $('#next').disabled = current === slides.length - 1;
    if (location.hash !== '#' + slide.id) history.replaceState({}, '', urlFor(slide.id));
  }
  const schedule = () => { if (!scheduled) { scheduled = true; requestAnimationFrame(update); } };
  function go(id, behavior = reduced.matches ? 'auto' : 'smooth') {
    const target = sections.find(section => section.dataset.storyId === id);
    if (target) window.scrollTo({ top: scrollY + target.getBoundingClientRect().top, behavior });
  }
  function move(direction) {
    const section = sections[current];
    if (section.hasAttribute('data-scroll-carousel') && !mobile.matches) {
      const active = Number(section.dataset.carouselPanel || 1) - 1;
      if (active + direction >= 0 && active + direction < 3) {
        goPanel(section, active + direction);
        return;
      }
    }
    go(slides[Math.max(0, Math.min(slides.length - 1, current + direction))].id);
  }
  function goPanel(section, step) {
    // Match the case carousel's measured scroll positions, including its middle hold.
    const stepDistance = Math.min(1000, innerHeight);
    const middleDistance = Math.min(700, innerHeight * .75);
    const position = scrollY + section.getBoundingClientRect().top + 160 + step * stepDistance
      + (step >= 1 ? middleDistance : 0);
    window.scrollTo({ top: position, behavior: reduced.matches ? 'auto' : 'smooth' });
  }
  const overview = () => {
    const query = $('#slide-search').value.toLowerCase();
    $('#overview-grid').innerHTML = slides.filter(slide => `${slide.id} ${slide.title} ${slide.chapter}`.toLowerCase().includes(query)).map(slide => `<button class="overview-item ${slide.id === slides[current].id ? 'selected' : ''}" data-scroll-go="${slide.id}" ${slide.id === slides[current].id ? 'aria-current="step"' : ''}><span>${escape(slide.id)} <small>${escape(slide.chapter)}</small></span><strong>${escape(slide.title)}</strong><em>Scroll to section</em></button>`).join('');
  };
  const openOverview = () => { $('#slide-search').value = ''; overview(); $('#overview').showModal(); $('#slide-search').focus(); };
  const toggleControls = () => {
    const hidden = document.body.classList.toggle('controls-hidden');
    $('#show-controls').hidden = !hidden;
  };
  const fullscreen = async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
    catch { $('#announcement').textContent = 'Use your browser’s fullscreen command.'; }
  };
  $('#overview-button').addEventListener('click', openOverview);
  $('#close-overview').addEventListener('click', () => $('#overview').close());
  $('#slide-search').addEventListener('input', overview);
  $('#previous').addEventListener('click', () => move(-1));
  $('#next').addEventListener('click', () => move(1));
  $('#fullscreen-button').addEventListener('click', fullscreen);
  $('#show-controls').addEventListener('click', toggleControls);
  document.addEventListener('click', event => {
    const jump = event.target.closest('[data-scroll-go]');
    if (jump) { $('#overview').close(); go(jump.dataset.scrollGo); }
    const step = event.target.closest('[data-scroll-step]');
    if (step) goPanel(step.closest('.story-section'), Number(step.dataset.scrollStep));
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || $('#overview').open
      || event.target.closest('input, textarea, select, video, [contenteditable="true"]')) return;
    // Space/PageUp/PageDown keep their native scrolling behavior in this view.
    if (event.code === 'ArrowRight') { event.preventDefault(); move(1); }
    else if (event.code === 'ArrowLeft') { event.preventDefault(); move(-1); }
    else if (event.code === 'KeyO') openOverview();
    else if (event.code === 'KeyF') fullscreen();
    else if (event.code === 'KeyH' || event.code === 'Escape' && document.body.classList.contains('controls-hidden')) toggleControls();
  });
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', () => {
    // The case recalculates sticky distances on resize. Restore the same section
    // and demo state after those measurements, including fullscreen changes.
    const saved = { ...anchor, panel: Number(sections[current].dataset.carouselPanel || 1) - 1 };
    requestAnimationFrame(() => {
      const section = sections.find(item => item.dataset.storyId === saved.id);
      const top = scrollY + section.getBoundingClientRect().top;
      const pinned = section.hasAttribute('data-scroll-carousel') && !mobile.matches;
      const offset = pinned
        ? 160 + saved.panel * Math.min(1000, innerHeight)
          + (saved.panel >= 1 ? Math.min(700, innerHeight * .75) : 0)
        : saved.fraction * section.offsetHeight;
      window.scrollTo({ top: top + offset, behavior: 'auto' });
      schedule();
    });
  }, { passive: true });
  const mutation = new MutationObserver(schedule);
  sections.forEach(section => mutation.observe(section, { attributes: true, attributeFilter: ['data-carousel-panel', 'data-scroll-carousel'] }));
  reduced.addEventListener('change', () => {
    if (reduced.matches) document.querySelectorAll('.media').forEach(figure => {
      figure.querySelector('video').pause();
      figure.classList.add('show-still');
      const button = figure.querySelector('[data-media="still"]');
      button.textContent = 'Show video';
      button.setAttribute('aria-pressed', 'true');
    });
    schedule();
  });
  document.addEventListener('fullscreenchange', () => $('#fullscreen-button').setAttribute('aria-label', document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen'));
  addEventListener('hashchange', event => go(new URL(event.newURL).hash.slice(1).split('/')[0], 'auto'));
  const requested = location.hash.slice(1).split('/')[0];
  document.fonts.ready.then(() => { if (requested) go(requested, 'auto'); schedule(); });
  // Reconfiguration can change a pinned section's height. Keep deep links accurate.
  requestAnimationFrame(() => { if (requested) go(requested, 'auto'); schedule(); });
  history.replaceState({}, '', urlFor(requested || '01'));
  schedule();
}
