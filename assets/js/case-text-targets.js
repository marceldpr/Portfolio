// Narrative text shares one reveal. Cards, diagrams, UI, and captions keep
// their own presentation instead of animating each line independently.
export const textContainers = [
  'figure', 'figcaption', 'svg', 'button', 'nav', '[aria-hidden="true"]',
  'footer', '.contact-footer', '.footer-next-case', '.t3-next', '.t2-summary-tags', '.chips',
  '[data-text-static]', '.project-meta', '.t3-meta', '.case-header__meta',
  '.card', '.test-card', '.image-placeholder', '.responsibilities',
  '.case-card-diagram', '.case-card-types-gallery', '.case-card-callouts',
  '.decision-comparison', '.governance-rules', '.metrics', '.brand-framework',
  '.t2-foundation-card', '.t2-home-notes', '.t2-card-callouts',
  '.t3-journey-map', '.t3-journey-cards', '.t3-flow',
].join(',');

const labels = [
  '.label', '.eyebrow', '.t3-eyebrow', '.t3-label', '.t2-kicker',
  '.t2-summary-label', '.summary-note', '.t2-summary-note', '.outcome-note',
  '.diagram-caption', '.case-header__brand', '.footer-copyright',
].join(',');

// Small section labels belong to the heading/body they introduce, including
// numbered gutters whose text lives in a sibling wrapper.
const companionLabels = [
  '.label', '.eyebrow', '.t3-eyebrow', '.t3-label', '.t2-kicker',
  '.t2-summary-label', '.t2-ai-step', '.t2-ai-barrier-label',
  '[data-text-reveal-label]', '.case-home-notes li > span',
  '.t2-home-notes li > span', '.t3-walkthrough-steps li > span',
].join(',');

export function textCompanionFor(element) {
  const previous = element.previousElementSibling
    || (element === element.parentElement.firstElementChild
      ? element.parentElement.previousElementSibling : null);
  return previous?.matches(companionLabels) && !previous.matches('[data-text-static]')
    && !previous.parentElement.closest(textContainers) ? previous : null;
}

export function isNarrativeText(element) {
  return !element.closest(textContainers) && !element.matches(`${labels}, ${companionLabels}`);
}

function explicitRevealGroup(element) {
  const group = element?.closest('[data-text-reveal-group]');
  return group && (element.matches('p') || ['all', 'sequence'].includes(group.dataset.textRevealGroup)) ? group : null;
}

// Consecutive narrative elements in one column form a reading block, including
// its heading. Columns, media, and excluded UI remain boundaries without wrappers.
export function groupNarrativeBlocks(elements) {
  const blocks = [];
  const explicitGroups = new Map();
  elements.forEach(element => {
    // Explicit groups can cross columns; body-only groups keep headings separate.
    const group = explicitRevealGroup(element);
    if (group) {
      if (!explicitGroups.has(group)) {
        const block = [];
        explicitGroups.set(group, block);
        blocks.push(block);
      }
      explicitGroups.get(group).push(element);
      return;
    }
    const previous = blocks.at(-1);
    const last = previous?.at(-1);
    const layout = getComputedStyle(element.parentElement);
    const separateColumns = element.parentElement.matches('.t3-three-columns, .t3-two-columns')
      || layout.display.includes('grid')
      || layout.display.includes('flex') && !layout.flexDirection.startsWith('column');
    const lastIsGrouped = explicitRevealGroup(last);
    if (!lastIsGrouped && !separateColumns && last?.nextElementSibling === element) previous.push(element);
    else blocks.push([element]);
  });
  return blocks;
}
