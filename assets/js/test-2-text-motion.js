import { groupNarrativeBlocks, isNarrativeText, textCompanionFor } from './case-text-targets.js';

const clamp = (value) => Math.min(1, Math.max(0, value));
const rollEasing = 'cubic-bezier(.215,.61,.355,1)';


function wrapWords(element, className) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach((node) => {
    const fragment = document.createDocumentFragment();
    node.textContent.split(/(\s+)/).forEach((part) => {
      if (/^\s*$/.test(part)) fragment.append(document.createTextNode(part));
      else {
        const word = document.createElement('span');
        word.className = className;
        word.textContent = part;
        fragment.append(word);
      }
    });
    node.replaceWith(fragment);
  });
  return [...element.querySelectorAll(`.${className}`)];
}

function labelHeading(heading) {
  heading.setAttribute('aria-label', heading.innerText.replace(/\s+/g, ' ').trim());
  heading.classList.remove('t2-reveal');
}

function prepareRollingHeading(heading) {
  labelHeading(heading);
  heading.classList.add('t2-text-heading');
  return wrapWords(heading, 't2-roll-word').map((word) => {
    word.setAttribute('aria-hidden', 'true');
    const inner = document.createElement('span');
    inner.textContent = word.textContent;
    word.replaceChildren(inner);
    return { word, inner };
  });
}

function prepareShiftHeading(heading) {
  if (!heading) return [];
  labelHeading(heading);
  heading.classList.add('t2-shift-heading');
  return wrapWords(heading, 't2-shift-word').flatMap((word) => {
    word.setAttribute('aria-hidden', 'true');
    const parts = word.textContent.match(/.{1,4}/gu) || [];
    const chunks = parts.map((part) => {
      const chunk = document.createElement('span');
      chunk.className = 't2-shift-chunk';
      chunk.textContent = part;
      return chunk;
    });
    word.replaceChildren(...chunks);
    return chunks;
  });
}

function prepareLetterHeading(heading) {
  if (!heading) return [];
  labelHeading(heading);
  heading.classList.add('t2-letter-heading');
  return wrapWords(heading, 't2-letter-word').flatMap((word) => {
    word.setAttribute('aria-hidden', 'true');
    const slots = [...word.textContent].map((character) => {
      const slot = document.createElement('span');
      slot.className = 't2-letter-slot';
      const glyph = document.createElement('span');
      glyph.className = 't2-letter-glyph';
      const original = document.createElement('span');
      original.className = 't2-letter-original';
      original.textContent = character;
      const copy = document.createElement('span');
      copy.className = 't2-letter-copy';
      copy.textContent = character;
      glyph.append(original, copy);
      slot.append(glyph);
      return slot;
    });
    word.replaceChildren(...slots);
    return slots.map((slot) => slot.firstElementChild);
  });
}

function paperBehind(element) {
  for (let node = element; node; node = node.parentElement) {
    const color = getComputedStyle(node).backgroundColor;
    if (color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent') return color;
  }
  return '#f2f2f2';
}

export function initTextMotion(options = {}) {
  if (!('IntersectionObserver' in window) || !Element.prototype.animate) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = matchMedia('(min-width: 768px)');
  const isQuickBlock = element => Boolean(options.quickBlockSelector && element.closest(options.quickBlockSelector));
  const sharedIntro = document.documentElement.classList.contains('case-arrived');
  const headingRecords = [...document.querySelectorAll(options.headingSelector || 'main h1, main h2, main h3')]
    .filter(isNarrativeText)
    .filter((heading) => !sharedIntro || !heading.closest('.t2-intro, .case-flip-arrived [data-case-transition="copy"]'))
    .filter((heading) => !heading.classList.contains('t2-sr-only')
      && !['t2-foundations-title', 't2-impact-title', 't2-ai-execution-title'].includes(heading.id))
    .map((heading) => ({ element: heading, elements: [heading], words: [], animations: [], revealed: false, kind: 'heading' }));
  const paragraphSelector = 'main p';
  const paragraphElements = [...document.querySelectorAll(options.paragraphSelector || paragraphSelector)]
    .filter(isNarrativeText)
    .filter((element) => !sharedIntro || !element.closest('.t2-intro, .case-flip-arrived [data-case-transition="copy"]'));
  const paragraphs = groupNarrativeBlocks(paragraphElements).map(elements => ({
    element: elements[0], elements, animations: [], revealed: false, kind: 'paragraph',
  }));
  const claimedLabels = new Set();
  [...headingRecords, ...paragraphs].forEach(part => {
    part.narrativeElements = [...part.elements];
    const label = textCompanionFor(part.element);
    if (label && !claimedLabels.has(label)) {
      claimedLabels.add(label);
      part.elements.unshift(label);
    }
    if (part.kind === 'heading') {
      part.words = part.elements.flatMap(element =>
        prepareRollingHeading(element).map(word => ({ ...word, owner: element })));
    }
  });
  const tables = [...document.querySelectorAll(
    '.project-meta, .t2-project-meta, .t3-project-meta, .case-header__details'
  )].filter(table => !table.closest('[data-text-static], .case-flip-arrived [data-case-transition="copy"]')).map(table => ({
    element: table, elements: [table],
    animations: [], revealed: false, kind: 'table',
  })).filter(table => table.elements.length);
  const foundation = document.getElementById('foundations');
  const shiftChunks = prepareShiftHeading(document.getElementById('t2-foundations-title'));
  const impact = document.getElementById('impact');
  const letters = prepareLetterHeading(document.getElementById('t2-impact-title'));
  let shiftAnimations = [];
  let letterAnimations = [];
  let frame = 0;
  let lastTime = 0;
  let currentResult = null;

  function setHeadingAnimations(record) {
    if (record.revealed && !reduced.matches) return;
    record.animations.forEach((animation) => animation.cancel());
    record.animations = [];
    if (reduced.matches || record.revealed) return;
    let lineTop = null;
    let lineIndex = 0;
    const quick = isQuickBlock(record.element);
    let previousOwner = null;
    record.words.forEach(({ word, inner, owner }) => {
      const ink = getComputedStyle(owner).color;
      if (owner !== previousOwner) { lineTop = null; lineIndex = 0; }
      previousOwner = owner;
      const top = word.getBoundingClientRect().top;
      if (lineTop === null || Math.abs(top - lineTop) > 2) { lineTop = top; lineIndex = 0; }
      const animation = inner.animate([
        { transform: 'translateY(110%)', color: '#6e15b7', offset: 0 },
        { color: '#6e15b7', offset: .35 },
        { transform: 'translateY(0)', color: ink, offset: 1 },
      ], { duration: quick ? 420 : 800, delay: Math.min(lineIndex++ * (quick ? 20 : 55), quick ? 80 : 275), easing: rollEasing, fill: 'both' });
      animation.pause();
      animation.currentTime = 0;
      record.animations.push(animation);
    });
  }

  function setTableAnimation(record) {
    if (record.revealed && !reduced.matches) return;
    record.animations.forEach(animation => animation.cancel());
    record.animations = [];
    if (reduced.matches || record.revealed) return;
    // Reveal the actual table surface, so borders and divider images travel
    // through the same soft wipe as the labels and values.
    const mask = 'linear-gradient(90deg, #000 0% 33%, transparent 66% 100%)';
    const animation = record.element.animate([
      { maskImage: mask, maskSize: '300% 100%', maskRepeat: 'no-repeat', maskPosition: '100% 0' },
      { maskImage: mask, maskSize: '300% 100%', maskRepeat: 'no-repeat', maskPosition: '0% 0' },
    ], { duration: 900, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'both' });
    animation.pause();
    animation.currentTime = 0;
    record.animations = [animation];
  }

  function setParagraphAnimation(record) {
    if (record.revealed && !reduced.matches) return;
    record.animations.forEach(animation => animation.cancel());
    record.animations = [];
    record.elements.forEach(element => element.classList.remove('t2-shimmer-copy'));
    if (reduced.matches || record.revealed) return;
    const surface = record.element.closest('[data-text-reveal-group="block"]');
    if (surface) {
      // One opacity animation reveals the complete surface, with no paragraph sweeps.
      const animation = surface.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 550, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'both',
      });
      animation.pause();
      animation.currentTime = 0;
      record.animations = [animation];
      return;
    }
    // Every paragraph shares one duration and clock, so the sweep crosses the
    // whole block together instead of restarting at each paragraph break.
    const lineCharacters = Math.max(...record.elements.map(element => {
      const fontSize = parseFloat(getComputedStyle(element).fontSize);
      return Math.min(element.textContent.length, element.clientWidth / (fontSize * .48));
    }));
    const duration = Math.max(650, Math.min(1100, lineCharacters / 65 * 1000));
    record.animations = record.elements.map(element => {
      const ink = getComputedStyle(element).color;
      const paper = paperBehind(element);
      const gradient = `linear-gradient(90deg, ${ink} 0% 33%, #6e15b7 42%, #a1a1a1 49%, #fff 55%, ${paper} 66% 100%)`;
      element.classList.add('t2-shimmer-copy');
      const animation = element.animate([
        { backgroundImage: gradient, backgroundPosition: '100% 0' },
        { backgroundImage: gradient, backgroundPosition: '0% 0' },
      ], {
        duration: isQuickBlock(record.element) ? 380 : Math.max(500, Math.min(duration * (options.paragraphDurationScale ?? 1), options.paragraphMaxDuration ?? Infinity)),
        delay: options.paragraphDelay ?? 0,
        easing: 'cubic-bezier(.4,0,.2,1)',
        fill: 'both',
      });
      animation.pause();
      animation.currentTime = 0;
      return animation;
    });
  }

  // Schedule complete reading blocks, not independent titles across a row.
  // Keep the existing heading roll followed by one synchronized body sweep.
  const narrativeParts = [...headingRecords, ...paragraphs];
  const parts = [...narrativeParts, ...tables];
  const partForElement = new Map(parts.flatMap(part =>
    (part.elements || [part.element]).map(element => [element, part])));
  const orderedElements = narrativeParts.flatMap(part => part.narrativeElements).sort((a, b) =>
    a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
  const records = groupNarrativeBlocks(orderedElements).map(elements => {
    const blockParts = [...new Set(elements.map(element => partForElement.get(element)))];
    return {
      element: elements[0], elements: blockParts.flatMap(part => part.elements),
      parts: blockParts, revealed: false,
    };
  }).concat(tables.map(part => ({
    element: part.element, elements: part.elements, parts: [part], revealed: false,
  })));
  const active = new Set();
  let queueFrame = 0;
  const elementsFor = record => record.elements || [record.element];
  const animationsFor = record => record.parts.flatMap(part => part.animations);
  function sequenceBlock(record) {
    // Opt-in complete groups start their label, title, and body together.
    if (record.element.closest('[data-text-reveal-group="all"]')) return;
    let offset = 0;
    record.parts.forEach(part => {
      let end = offset;
      part.animations.forEach(animation => {
        const timing = animation.effect.getTiming();
        animation.effect.updateTiming({ delay: timing.delay + offset });
        end = Math.max(end, animation.effect.getComputedTiming().endTime);
      });
      offset = end;
    });
  }
  const setState = (record, state) => elementsFor(record).forEach(element => {
    element.dataset.textState = state;
  });
  function boundsFor(record) {
    const rects = elementsFor(record).map(element => element.getBoundingClientRect())
      .filter(rect => rect.width && rect.height);
    if (!rects.length) return record.element.getBoundingClientRect();
    const left = Math.min(...rects.map(rect => rect.left));
    const right = Math.max(...rects.map(rect => rect.right));
    const top = Math.min(...rects.map(rect => rect.top));
    const bottom = Math.max(...rects.map(rect => rect.bottom));
    return { left, right, top, bottom, width: right - left, height: bottom - top };
  }

  // Horizontal slides can be inside the browser viewport but clipped by their
  // carousel window. Wait until most of the reading block is actually visible.
  function carouselVisibility(record) {
    const window = record.element.closest(
      '.t2-sheet-carousel[data-scroll-carousel] .t2-sheet-carousel-viewport, ' +
      '.has-horizontal-notes .case-home-notes-window'
    );
    if (!window) return 1;
    const rect = boundsFor(record);
    const clip = window.getBoundingClientRect();
    const width = Math.max(0, Math.min(rect.right, clip.right, innerWidth)
      - Math.max(rect.left, clip.left, 0));
    return width / Math.max(1, Math.min(rect.width, clip.width));
  }

  records.forEach((record, index) => {
    elementsFor(record).forEach(element => {
      element.dataset.textMotion = partForElement.get(element).kind;
      if (element.dataset.textMotion === 'table') {
        element.querySelectorAll('.t2-reveal, .t3-reveal, .case-reveal, [data-reveal]').forEach(row => {
          row.classList.remove('t2-reveal', 't3-reveal', 'case-reveal');
          row.removeAttribute('data-reveal');
        });
      }
      element.dataset.textState = 'waiting';
      element.dataset.textBlock = String(index);
      // Avoid combining a parent fade/slide with the text's own reveal.
      for (let node = element; node && !node.matches('main, body'); node = node.parentElement) {
        if (node.querySelector('img, video, object, canvas, picture')) break;
        node.classList.remove('t2-reveal', 't3-reveal', 'case-reveal');
        node.removeAttribute('data-reveal');
      }
    });
  });

  function finish(record) {
    record.revealed = true;
    setState(record, 'complete');
    elementsFor(record).forEach(element => element.classList.remove('t2-shimmer-copy'));
    animationsFor(record).forEach(animation => animation.cancel());
    record.parts.forEach(part => {
      part.revealed = true;
      part.animations = [];
    });
    active.delete(record);
    elementsFor(record).forEach(element => observer.unobserve(element));
  }

  function advanceQueue() {
    queueFrame = 0;
    if (document.hidden) return;
    // Fast scroll and restored positions must never leave earlier copy hidden
    // or make the reader wait for animations that are no longer on screen.
    active.forEach(record => {
      if (boundsFor(record).bottom <= 0 || carouselVisibility(record) === 0) finish(record);
    });
    const visible = [];
    records.forEach(record => {
      if (record.revealed) return;
      const rect = boundsFor(record);
      if (!rect.width || !rect.height) return;
      if (reduced.matches || rect.bottom <= 0) finish(record);
      else if (rect.top < innerHeight * .9 && rect.bottom > 0
          && rect.right > 0 && rect.left < innerWidth && carouselVisibility(record) >= .65) {
        visible.push({ record, rect });
      }
    });
    if (active.size || !visible.length) return;
    // Visual reading order adapts to stacked mobile layouts and desktop columns.
    visible.sort((a, b) => Math.abs(a.rect.top - b.rect.top) > 8
      ? a.rect.top - b.rect.top : a.rect.left - b.rect.left
        || records.indexOf(a.record) - records.indexOf(b.record));
    const first = visible[0].record;
    const concurrentGroup = options.concurrentBlockSelector
      && first.element.closest(options.concurrentBlockSelector);
    // Only visible blocks in this opted-in carousel share a start time.
    const batch = concurrentGroup
      ? visible.filter(({ record }) => record.element.closest(options.concurrentBlockSelector) === concurrentGroup)
        .map(({ record }) => record)
      : [first];
    const startTime = document.timeline.currentTime;
    batch.forEach(record => {
      active.add(record);
      record.revealed = true;
      record.parts.forEach(part => { part.revealed = true; });
      setState(record, 'playing');
      elementsFor(record).forEach(element => observer.unobserve(element));
      const animations = animationsFor(record);
      const completed = animations.map(animation => animation.finished);
      animations.forEach(animation => {
        animation.play();
        animation.startTime = startTime;
      });
      Promise.allSettled(completed).then(() => {
        finish(record);
        scheduleQueue();
      });
    });
  }

  function scheduleQueue() {
    if (!queueFrame) queueFrame = requestAnimationFrame(advanceQueue);
  }

  const observer = new IntersectionObserver(scheduleQueue, {
    threshold: [0, .65, 1], rootMargin: '0px 0px -10% 0px',
  });

  function configureScrub() {
    [...shiftAnimations, ...letterAnimations].forEach((animation) => animation.cancel());
    shiftAnimations = [];
    letterAnimations = [];
    currentResult = null;
    if (reduced.matches || !desktop.matches) return;
    let top = null;
    let index = 0;
    shiftAnimations = shiftChunks.map((chunk) => {
      const wordTop = chunk.getBoundingClientRect().top;
      if (top === null || Math.abs(wordTop - top) > 2) { top = wordTop; index = 0; }
      const distance = Math.min(index++ * .28, 1.5);
      const animation = chunk.animate([
        { transform: `translateX(${distance}em)` }, { transform: 'translateX(0)' },
      ], { duration: 1000, fill: 'both' });
      animation.pause();
      return animation;
    });
    const order = letters.map((_, index) => index).sort((a, b) =>
      Math.sin((a + 1) * 127.1) - Math.sin((b + 1) * 127.1));
    const ranks = new Map(order.map((value, index) => [value, index]));
    letterAnimations = letters.map((glyph, index) => {
      const delay = ranks.get(index) * 50;
      const animation = glyph.animate([
        { opacity: 0, transform: 'translateY(0)' },
        { opacity: 1, transform: 'translateY(100%)' },
      ], { duration: 700, delay, fill: 'both', easing: 'cubic-bezier(.45,0,.55,1)' });
      animation.pause();
      return animation;
    });
  }

  function updateScroll(now) {
    frame = 0;
    if (document.hidden || reduced.matches || !desktop.matches) return;
    if (foundation) {
      const progress = clamp((innerHeight - foundation.getBoundingClientRect().top) / innerHeight);
      shiftAnimations.forEach((animation) => { animation.currentTime = progress * 1000; });
    }
    if (!impact || !letterAnimations.length) return;
    const target = clamp((innerHeight - impact.getBoundingClientRect().top) / innerHeight);
    const elapsed = lastTime ? Math.min(64, now - lastTime) : 16;
    lastTime = now;
    if (currentResult === null) currentResult = target;
    currentResult += (target - currentResult) * (1 - Math.exp(-elapsed / 160));
    if (Math.abs(target - currentResult) < .0005) currentResult = target;
    const totalDuration = 700 + Math.max(0, letters.length - 1) * 50;
    letterAnimations.forEach((animation) => { animation.currentTime = currentResult * totalDuration; });
    if (currentResult !== target) frame = requestAnimationFrame(updateScroll);
  }

  function scheduleScroll() {
    if (!frame) frame = requestAnimationFrame(updateScroll);
  }

  function configure() {
    headingRecords.forEach(setHeadingAnimations);
    paragraphs.forEach(setParagraphAnimation);
    tables.forEach(setTableAnimation);
    records.filter(record => !record.revealed).forEach(sequenceBlock);
    configureScrub();
    if (reduced.matches) active.forEach(finish);
    scheduleQueue();
    scheduleScroll();
  }

  headingRecords.forEach(setHeadingAnimations);
  paragraphs.forEach(setParagraphAnimation);
  tables.forEach(setTableAnimation);
  records.forEach(sequenceBlock);
  configureScrub();
  records.forEach(record => elementsFor(record).forEach(element => observer.observe(element)));
  reduced.addEventListener('change', configure);
  desktop.addEventListener('change', () => { configureScrub(); scheduleScroll(); });
  window.addEventListener('scroll', scheduleScroll, { passive: true });
  window.addEventListener('scroll', scheduleQueue, { passive: true });
  document.addEventListener('visibilitychange', scheduleQueue);
  window.addEventListener('pageshow', scheduleQueue);
  document.addEventListener('focusin', event => {
    const record = records.find(record => elementsFor(record).some(element => element.contains(event.target)));
    if (record) { finish(record); scheduleQueue(); }
  });
  window.addEventListener('resize', configure, { passive: true });
  document.addEventListener('visibilitychange', scheduleScroll);
  document.fonts.ready.then(configure);
  scheduleScroll();
}
