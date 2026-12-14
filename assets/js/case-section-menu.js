// Shared reading navigation. Section boundaries stay in the case HTML so the
// same controller works for both the editorial and original case layouts.
function initCaseSectionMenu() {
  const sections = [...document.querySelectorAll('[data-case-section]')];
  if (sections.length < 2 || document.querySelector('.case-section-menu')) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const lifetime = new AbortController();
  const options = { signal: lifetime.signal };
  const end = document.querySelector('[data-case-menu-end]');
  const name = document.body.dataset.caseMenuName || 'Case study';
  const root = document.createElement('div');
  root.className = 'case-section-menu';
  root.dataset.shown = 'false';
  root.dataset.mode = 'phone';
  root.inert = true;
  root.innerHTML = `<nav class="case-section-menu__rail" aria-label="Case sections"></nav>
    <nav class="case-section-menu__phone" aria-label="Case sections">
      <button class="case-section-menu__trigger" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="case-sections-sheet">
        <svg width="16" height="16" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><rect x="1" y="1" width="12" height="3" rx="1"/><rect x="1" y="5.5" width="12" height="3" rx="1" opacity=".75"/><rect x="1" y="10" width="12" height="3" rx="1" opacity=".5"/></svg>
        <span class="case-section-menu__name"></span><span class="case-section-menu__current"></span>
      </button>
      <button class="case-section-menu__step" type="button" data-step="-1"><svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true"><path d="M8 2 4 6 8 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <button class="case-section-menu__step" type="button" data-step="1"><svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true"><path d="m4 2 4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    </nav>`;
  const sheet = document.createElement('dialog');
  sheet.id = 'case-sections-sheet';
  sheet.className = 'case-section-menu__sheet';
  sheet.setAttribute('aria-labelledby', 'case-sections-title');
  sheet.setAttribute('data-lenis-prevent', '');
  sheet.innerHTML = `<div class="case-section-menu__handle" aria-hidden="true"></div>
    <header class="case-section-menu__sheet-header"><h2 id="case-sections-title">Sections</h2>
      <button class="case-section-menu__close" type="button" aria-label="Close sections"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="m3 3 8 8M11 3l-8 8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>
    </header><ol class="case-section-menu__list"></ol>`;
  const rail = root.querySelector('.case-section-menu__rail');
  const list = sheet.querySelector('ol');
  const trigger = root.querySelector('.case-section-menu__trigger');
  const current = root.querySelector('.case-section-menu__current');
  const steps = [...root.querySelectorAll('[data-step]')];
  root.querySelector('.case-section-menu__name').textContent = name;
  const links = sections.map((section, index) => {
    if (!section.id) section.id = `case-section-${index + 1}`;
    const link = document.createElement('a');
    link.href = `#${section.id}`;
    link.className = 'case-section-menu__link';
    const bar = document.createElement('span');
    bar.className = 'case-section-menu__bar';
    bar.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.className = 'case-section-menu__label';
    label.textContent = section.dataset.caseSection;
    link.append(bar, label);
    rail.append(link);
    const item = document.createElement('li');
    const sheetLink = document.createElement('a');
    sheetLink.href = link.getAttribute('href');
    sheetLink.textContent = label.textContent;
    item.append(sheetLink);
    list.append(item);
    for (const anchor of [link, sheetLink]) {
      anchor.addEventListener('click', event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
        event.preventDefault();
        // Let document capture listeners release the existing hero handoff,
        // then keep legacy anchor handlers from starting a second scroll.
        event.stopPropagation();
        closeSheet();
        const top = section.getBoundingClientRect().top + scrollY - 100;
        navigationTarget = section;
        navigationTop = top;
        clearTimeout(navigationTimer);
        navigationTimer = setTimeout(cancelNavigation, 2000);
        window.scrollTo({ top: Math.max(0, top), behavior: reduced.matches ? 'instant' : 'smooth' });
      }, options);
    }
    return { link, sheetLink };
  });
  document.body.append(root, sheet);

  let bounds = [];
  let active = -1;
  let enteredSection = -1;
  let sectionEntryScroll = 0;
  let sectionEntryHeld = false;
  let sectionEntryTimer;
  let frame = 0;
  let scrollTimer;
  let closeTimer;
  let navigationTimer;
  let navigationTarget = null;
  let navigationTop = 0;
  let wasShown = false;

  function cancelNavigation() {
    navigationTarget = null;
    clearTimeout(navigationTimer);
  }

  function closeSheet() {
    if (!sheet.open || sheet.dataset.closing) return;
    trigger.setAttribute('aria-expanded', 'false');
    const finish = () => {
      sheet.close();
      delete sheet.dataset.closing;
      document.documentElement.classList.remove('case-section-menu-open');
      if (root.dataset.shown === 'true' && root.dataset.mode === 'phone') trigger.focus({ preventScroll: true });
    };
    // Unlock immediately so a selected section can begin scrolling.
    document.documentElement.classList.remove('case-section-menu-open');
    if (reduced.matches) finish();
    else {
      sheet.dataset.closing = 'true';
      closeTimer = setTimeout(finish, 120);
    }
  }

  trigger.addEventListener('click', () => {
    cancelNavigation();
    clearTimeout(closeTimer);
    delete sheet.dataset.closing;
    document.dispatchEvent(new Event('portfolio:sections-open'));
    sheet.dataset.theme = root.dataset.theme;
    sheet.showModal();
    document.documentElement.classList.add('case-section-menu-open');
    trigger.setAttribute('aria-expanded', 'true');
  }, options);
  sheet.querySelector('button').addEventListener('click', closeSheet, options);
  sheet.addEventListener('cancel', event => { event.preventDefault(); closeSheet(); }, options);
  sheet.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const focusable = [...sheet.querySelectorAll('button, a[href]')];
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }, options);
  sheet.addEventListener('click', event => {
    const rect = sheet.getBoundingClientRect();
    if (event.target === sheet && (event.clientY < rect.top || event.clientX < rect.left || event.clientX > rect.right)) closeSheet();
  }, options);
  steps.forEach(button => button.addEventListener('click', () => {
    // Use the same anchor path as the rail, including hero-handoff release.
    links[active + Number(button.dataset.step)]?.link.click();
  }, options));

  function measure() {
    const finish = end ? end.getBoundingClientRect().top + scrollY : document.documentElement.scrollHeight;
    const starts = sections.map(section => section.getBoundingClientRect().top + scrollY);
    bounds = starts.map((top, index) => ({ top, end: starts[index + 1] ?? finish }));
    bounds.forEach((bound, index) => links[index].link.style.setProperty('--section-size', String(Math.max(1, bound.end - bound.top))));

    // Measure the actual content gutter, not the full-bleed section background.
    const edges = sections.flatMap(section => {
      const content = [...section.querySelectorAll('h2, .main_subtitle, .main_h4, h3, p')]
        .find(element => element.getBoundingClientRect().width > 0);
      return content ? [content.getBoundingClientRect().left] : [];
    });
    const room = Math.min(...edges) - 32;
    root.dataset.mode = innerWidth < 810 || room < 3 ? 'phone' : room >= 197 ? 'full' : 'bars';
    if (root.dataset.mode !== 'phone') closeSheet();
    // Legacy case images have no intrinsic height in the markup. If a lazy
    // image shifts the destination during a jump, keep the selected section
    // aligned. A user's wheel/touch/key input immediately releases this.
    if (navigationTarget) {
      const top = navigationTarget.getBoundingClientRect().top + scrollY - 100;
      if (Math.abs(top - navigationTop) > 1) {
        navigationTop = top;
        window.scrollTo({ top: Math.max(0, top), behavior: reduced.matches ? 'instant' : 'smooth' });
      }
    }
    update();
  }

  function updateTheme() {
    const phone = root.dataset.mode === 'phone';
    const x = phone ? innerWidth / 2 : 18;
    const y = phone ? innerHeight - 38 : innerHeight / 2;
    const behind = document.elementsFromPoint(x, y).find(element => !root.contains(element) && !sheet.contains(element));
    let element = behind;
    let dark = false;
    while (element) {
      const values = getComputedStyle(element).backgroundColor.match(/[\d.]+/g)?.map(Number);
      if (values && (values.length < 4 || values[3] > .8)) {
        dark = values[0] * .2126 + values[1] * .7152 + values[2] * .0722 < 140;
        break;
      }
      element = element.parentElement;
    }
    root.dataset.theme = dark ? 'dark' : 'light';
  }

  function update() {
    frame = 0;
    if (!bounds.length) return;
    const height = innerHeight;
    const remaining = document.documentElement.scrollHeight - height - scrollY;
    const readingLine = scrollY + height * (.3 + .7 * Math.min(1, Math.max(0, 1 - remaining / height)));
    let next = 0;
    bounds.forEach((bound, index) => { if (bound.top <= readingLine) next = index; });
    // Give each section arrival at least 1.2 seconds of reading time before
    // collapsing after 240px of travel. Hover and focus keep the rail open.
    const entered = readingLine >= bounds[next].top ? next : -1;
    if (entered !== enteredSection) {
      enteredSection = entered;
      sectionEntryScroll = scrollY;
      sectionEntryHeld = entered >= 0;
      clearTimeout(sectionEntryTimer);
      if (entered >= 0) sectionEntryTimer = setTimeout(() => {
        sectionEntryHeld = false;
        queueUpdate();
      }, 1200);
      root.removeAttribute('data-section-collapsed');
      root.toggleAttribute('data-section-entry', entered >= 0);
    } else if (entered >= 0 && Math.abs(scrollY - sectionEntryScroll) >= 240 && !sectionEntryHeld) {
      root.removeAttribute('data-section-entry');
      root.setAttribute('data-section-collapsed', '');
    }
    bounds.forEach((bound, index) => {
      const fill = index < next ? 1 : index > next ? 0 : Math.min(1, Math.max(0, (readingLine - bound.top) / Math.max(1, bound.end - bound.top)));
      links[index].link.style.setProperty('--section-fill', fill.toFixed(4));
    });
    if (next !== active) {
      active = next;
      links.forEach(({ link, sheetLink }, index) => {
        for (const anchor of [link, sheetLink]) {
          if (index === active) anchor.setAttribute('aria-current', 'location');
          else anchor.removeAttribute('aria-current');
        }
      });
      const label = sections[active].dataset.caseSection;
      current.textContent = label;
      trigger.setAttribute('aria-label', `Open sections, ${name}, ${label}`);
      steps.forEach(button => {
        const previous = Number(button.dataset.step) < 0;
        const target = sections[active + Number(button.dataset.step)];
        button.disabled = !target;
        button.setAttribute('aria-label', target ? `${previous ? 'Previous' : 'Next'}: ${target.dataset.caseSection}` : `No ${previous ? 'previous' : 'next'} section`);
      });
    }
    const shown = scrollY > 120 && (!end || end.getBoundingClientRect().top > height * .85);
    if (shown !== wasShown) {
      wasShown = shown;
      root.dataset.shown = String(shown);
      root.inert = !shown;
      if (!shown) closeSheet();
    }
    if (!sheet.open) updateTheme();
  }

  function queueUpdate() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  window.addEventListener('scroll', () => {
    root.dataset.scrolling = 'true';
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => { delete root.dataset.scrolling; }, 400);
    queueUpdate();
  }, { ...options, passive: true });
  window.addEventListener('resize', measure, options);
  for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    window.addEventListener(event, cancelNavigation, { ...options, passive: true });
  }
  window.addEventListener('pageshow', measure, options);
  reduced.addEventListener('change', queueUpdate, options);
  const observer = new ResizeObserver(measure);
  sections.forEach(section => observer.observe(section));
  observer.observe(document.body);
  document.fonts.ready.then(measure);
  measure();
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    lifetime.abort();
    observer.disconnect();
    cancelAnimationFrame(frame);
    clearTimeout(scrollTimer);
    clearTimeout(closeTimer);
    clearTimeout(sectionEntryTimer);
    clearTimeout(navigationTimer);
    root.remove();
    sheet.remove();
    document.documentElement.classList.remove('case-section-menu-open');
  }, options);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initCaseSectionMenu, { once: true });
else initCaseSectionMenu();
