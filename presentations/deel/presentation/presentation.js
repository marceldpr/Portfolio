import { renderPersonaExplorer, initPersonaExplorers } from './persona-explorer.js';
import { initSheetStack } from './sheet-stack.js';
import { assets, slides, liveRoute, findSlide, buildCount } from './slides.mjs';
import { revealSlide } from './motion.js';
import { initScrollView } from './scroll-view.js';
import { initCoverMotion } from './cover-motion.js';
import { initCardExplorer, renderCardExplorer } from './card-explorer.js';
import { renderInitiativeTimeline } from './initiative-timeline.js';
import { renderSheetGallery, initSheetGalleries } from './sheet-gallery.js';

const $ = selector => document.querySelector(selector);
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const params = new URLSearchParams(location.search);
const staticView = params.get('view') === 'print';
const scrollView = params.get('view') === 'scroll' || !params.has('view') && !params.has('mode');
let stopMotion = () => {};
let stopCardExplorer = () => {};
let stopPersonaExplorers = () => {};
let stopSheetGalleries = () => {};
let stopCoverMotion = () => {};
let stopSheetStack = () => {};
let mode = params.get('mode') === 'review' ? 'review' : 'live';
let index = 0;
let build = 0;
let controlsHidden = false;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const routes = () => mode === 'live' ? liveRoute : slides.map(slide => [slide.id]);
const group = () => routes()[index];
const totalBuilds = () => group().length > 1 ? group().length : buildCount(findSlide(group()[0]));
const activeId = () => group().length > 1 ? group()[build] : group()[0];
const eyebrow = text => `<p class="eyebrow">${escape(text)}</p>`;
const researchIcon = name => {
  const paths = {
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
    risk: '<path d="m10.3 4-8 14a2 2 0 0 0 1.7 3h16a2 2 0 0 0 1.7-3l-8-14a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/>',
    people: '<circle cx="9" cy="6" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2Zm14-18a3 3 0 0 1 0 6m1 4a5 5 0 0 1 4 5v3h-3"/>',
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
};
const points = (items = [], className = '') => `<div class="points ${className}">${items.map((item, i) => `<section class="point"><span class="point-number">${String(i + 1).padStart(2, '0')}</span><h3>${escape(item.title)}</h3><p>${escape(item.body)}</p></section>`).join('')}</div>`;
const flow = (items = [], className = '') => `<ol class="flow ${className}">${items.map((text, i) => `<li><span class="flow-number">${String(i + 1).padStart(2, '0')}</span><span>${escape(text)}</span>${i < items.length - 1 ? '<span class="flow-arrow" aria-hidden="true">→</span>' : ''}</li>`).join('')}</ol>`;
function picture(id, className = '') {
  const asset = assets[id];
  return `<figure class="picture ${className}" data-asset="${id}"><img src="${asset.src}" alt="${escape(asset.alt)}" draggable="false" /></figure>`;
}
function coverPicture() {
  if (staticView) return picture('cover', 'cover-image');
  const asset = assets.cover;
  return `<figure class="picture cover-image" data-asset="cover"><img src="${asset.src}" alt="${escape(asset.alt)}" /><video class="cover-video" muted loop playsinline preload="metadata" poster="${asset.src}" aria-label="TidalHaus construction product animated cover"><source src="${asset.video}" type="video/mp4"></video><button class="cover-motion-toggle" data-cover-motion aria-label="Pause cover animations">Pause animation</button></figure>`;
}
function media(id, label = '', still = false) {
  const asset = assets[id];
  if (!asset.video || still) return picture(id);
  return `<figure class="media" data-asset="${id}">
    <div class="media-surface"><img class="media-still" src="${asset.src}" alt="${escape(asset.alt)}" />
    <video controls playsinline muted preload="metadata" poster="${asset.src}" aria-label="${escape(asset.alt)}"><source src="${asset.video}" type="video/mp4" /></video></div>
    <figcaption><span>${escape(label || 'Portfolio interaction recording')}</span><div><button data-media="replay" aria-label="Replay recording">↻ Replay</button><button data-media="still" aria-pressed="false">Show still</button></div></figcaption>
  </figure>`;
}
function heading(slide) {
  const persona = slide.userStory ? assets[slide.userStory.persona] : null;
  const description = persona
    ? `<div class="user-story"><span class="persona-portrait user-story-avatar"><img src="${escape(persona.src)}" alt="${escape(persona.name)}, ${escape(persona.role)} persona" width="2400" height="1500"></span><p class="subtitle">“${escape(slide.userStory.text)}”</p></div>`
    : slide.subtitle ? `<p class="subtitle">${escape(slide.subtitle)}</p>` : '';
  return `<div class="slide-heading">${eyebrow(slide.eyebrow || slide.chapter)}<h1>${escape(slide.title)}</h1>${description}</div>`;
}
function demo(slide, step, still) {
  if (still) return `<div class="static-demo">${slide.media.map((id, i) => `<section>${picture(id)}<h3>${escape(slide.labels[i])}</h3><p>${escape(slide.details[i])}</p></section>`).join('')}</div>`;
  return `<div class="demo-layout"><div class="demo-stage">${media(slide.media[step], slide.labels[step])}</div><aside class="demo-steps">${slide.labels.map((label, i) => `<button data-step="${i}" class="demo-step ${i === step ? 'current' : ''}" aria-pressed="${i === step}"><span>${escape(label)}</span><p>${escape(slide.details[i])}</p></button>`).join('')}</aside></div>`;
}
function sheetStack(manual = false) {
  const pages = manual ? ['page-1.avif', 'page-2.avif', 'page-3.avif', 'page-8.jpg', 'page-7.jpg', 'page-6.jpg'] : ['Page_02.avif', 'Page_03.avif', 'Page_05.avif', 'Page_06.avif', 'Page_07.avif', 'Page_02.avif', 'Page_03.avif', 'Page_05.avif', 'Page_06.avif'];
  const folder = manual ? 'manual-stack' : 'sheet-stack';
  const label = manual ? 'Six construction project manual pages in two overlapping rows, with requirements in front of vendor lists' : 'Nine construction drawing sheets in three overlapping rows of three';
  return `<figure class="t2-sheet-stack presentation-sheet-stack${manual ? ' presentation-manual-stack' : ''}" role="img" aria-label="${label}">${pages.map(page => `<img src="/assets/img/case-format/${folder}/${page}" width="${manual ? 1530 : 4536}" height="${manual ? 1980 : 3240}" decoding="async" alt="">`).join('')}</figure>`;
}
function content(slide, step = 0, still = false) {
  switch (slide.layout) {
    case 'ai-principles': return `${heading(slide)}<table class="ai-principles-table"><thead><tr>${slide.columns.map(column => `<th scope="col">${escape(column)}</th>`).join('')}</tr></thead><tbody>${slide.rows.map(row => `<tr><th scope="row">${escape(row[0])}</th>${row.slice(1).map(cell => `<td>${escape(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table><h3 class="ai-principles-takeaway">${escape(slide.takeaway)}</h3>`;
    case 'reflection-contact': return `${heading(slide)}<div class="reflection-body"><figure class="knowledge-matrix"><div class="knowledge-quadrants" role="group" aria-label="Four knowledge quadrants">${slide.quadrants.map(quadrant => `<section class="knowledge-quadrant">${eyebrow(quadrant.label)}<h3>${escape(quadrant.title)}</h3><p class="knowledge-quadrant-body">${escape(quadrant.body)}</p></section>`).join('')}</div><figcaption>Rumsfeld Matrix for working with AI</figcaption></figure>${slide.description ? `<div class="reflection-copy">${slide.reflectionHeading ? `<h3>${escape(slide.reflectionHeading)}</h3>` : ''}<p class="reflection-description">${escape(slide.description)}</p></div>` : ''}</div><div class="reflection-contact-row"><h3>${escape(slide.thankYou)}</h3>${slide.contacts.map(contact => `<a href="${escape(contact.href)}">${escape(contact.label)}</a>`).join('')}</div>`;
    case 'sheet-organization-demo': return `${heading(slide)}<div class="sheet-organization-content"><div>${slide.points ? `<div class="sheet-workflow-notes">${slide.points.map(point => `<section>${eyebrow(point.title)}<p>${escape(point.body)}</p></section>`).join('')}</div>` : `<ol class="sheet-organization-steps">${slide.steps.map((step, i) => `<li><span>${String(i + 1).padStart(2, '0')}</span><p>${escape(step)}</p></li>`).join('')}</ol>`}<a class="sheet-prototype-link" href="/prototypes/sheet-extraction/" target="_blank" rel="noopener noreferrer">Explore web prototype <span aria-hidden="true">↗</span></a><button class="sheet-gallery-toggle" data-sheet-gallery-toggle aria-pressed="false">Ⅱ  Pause gallery</button></div>${renderSheetGallery(slide.media.map(id => assets[id]), escape)}</div>`;
    case 'extraction-iterations': return `${heading(slide)}<div class="extraction-iteration-content"><div class="extraction-iteration-notes">${slide.points.map(point => `<section>${eyebrow(point.title)}<p class="extraction-iteration-body">${escape(point.body)}</p></section>`).join('')}${slide.prototypeLink ? `<a class="sheet-prototype-link" ${slide.prototypeLink.href ? `href="${escape(slide.prototypeLink.href)}" target="_blank" rel="noopener noreferrer"` : 'role="link" aria-disabled="true"'}>${escape(slide.prototypeLink.label)} <span aria-hidden="true">↗</span></a>` : ''}</div>${picture(slide.media[0], 'extraction-iteration-image')}</div>`;
    case 'engineering-tradeoffs': {
      const decisions = `<div class="engineering-decisions">${slide.decisions.map(decision => `<section class="engineering-decision">${eyebrow(decision.eyebrow)}${decision.points.map(point => `<div class="engineering-decision-point"><h3>${escape(point.title)}</h3><p>${escape(point.body)}</p></div>`).join('')}</section>`).join('')}</div>`;
      return `${heading(slide)}${slide.sheetStack || slide.manualStack ? `<div class="engineering-with-stack${slide.manualStack ? ' is-manual' : ''}">${decisions}${sheetStack(slide.manualStack)}</div>` : decisions}`;
    }
    case 'initiative-timeline': return `${heading(slide)}${renderInitiativeTimeline()}`;
    case 'section-intro': {
      const steps = `${slide.steps ? `<ol class="execution-steps" start="${slide.stepStart ?? 1}">${slide.steps.map((step, i) => `<li><span class="execution-step-number">${String(i + (slide.stepStart ?? 1)).padStart(2, '0')}</span><div><h3>${escape(step.title)}</h3>${step.body.split('\n\n').map(paragraph => `<p>${escape(paragraph)}</p>`).join('')}</div></li>`).join('')}</ol>` : ''}`;
      return `${heading(slide)}${slide.media ? `<div class="execution-with-media">${steps}${picture(slide.media[0], 'execution-demo')}</div>` : steps}`;
    }
    case 'cover': return `<div class="cover-copy">${eyebrow('TidalHaus / TruScope')}<h1>Beyond<br>feature parity<span class="period">.</span></h1><p class="cover-subtitle">${escape(slide.subtitle)}</p><div class="cover-person"><div class="points"><div class="point cover-author"><img class="cover-avatar" src="/presentations/deel/presentation/media/marcel-avatar.jpg" alt="Portrait of Marcel Rosa" width="48" height="48"><div><h3>${escape(slide.points[0].title)}</h3><p>${escape(slide.points[0].body)}</p></div></div><div class="point"><h3>${escape(slide.points[1].title)}</h3><p class="prepared-for"><span>Prepared for</span><svg class="cover-deel-logo" viewBox="579 785 1844 646" role="img" aria-label="Deel"><image href="/presentations/deel/presentation/media/deel-logo.png" width="3000" height="2215" /></svg></p></div></div></div></div>${coverPicture()}`;
    case 'role': return `<div class="slide-heading">${eyebrow(slide.eyebrow)}<h1>${escape(slide.title)}</h1></div><div class="points two">${slide.points.map(point => `<section class="point"><h3>${escape(point.title)}</h3>${point.body.split('\n\n').map(paragraph => `<p>${escape(paragraph)}</p>`).join('')}</section>`).join('')}</div><dl class="role-facts">${slide.facts.map(([label, value]) => `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>`;
    case 'metrics': return `${heading(slide)}<div class="metrics">${slide.points.map(item => `<div><strong>${item.title}</strong><p>${escape(item.body)}</p></div>`).join('')}</div>`;
    case 'results-summary': return `<div class="slide-heading">${eyebrow(slide.eyebrow)}<h1>${slide.singleLineTitle ? escape(slide.title) : 'Results beyond<br>the redesign.'}</h1></div><div class="summary-metrics">${slide.points.map(item => `<div><strong>${escape(item.title)}</strong><p>${escape(item.body)}</p></div>`).join('')}</div>${slide.takeaway || slide.description ? `<div class="summary-impact"><h3>${escape(slide.takeaway)}</h3><p>${escape(slide.description)}</p></div>` : ''}`;
    case 'activation': return `${heading(slide)}<div class="activation-comparison"><div class="activation-funnel">${slide.funnel.map(item => `<div class="funnel-row"><div class="funnel-label"><span>${escape(item.label)}</span><span><strong>${escape(item.value)}</strong>${item.detail.startsWith('/') ? '' : ' '}${escape(item.detail)}</span></div><div class="funnel-track" aria-hidden="true"><span class="funnel-fill funnel-${item.level}"></span></div></div>`).join('')}</div><div class="signup-before">${eyebrow('Signup before')}<ul>${slide.issues.map(issue => `<li>${escape(issue)}</li>`).join('')}</ul></div></div><div class="activation-decision"><h3>${escape(slide.takeaway)}</h3><p>${escape(slide.description)}</p><strong>${escape(slide.result)}</strong></div>`;
    case 'adoption': return `${picture(slide.media[0], 'adoption-diagram')}<div class="adoption-copy">${heading(slide)}${slide.paragraphs.map(paragraph => `<p>${escape(paragraph)}</p>`).join('')}</div>`;
    case 'pivot': return `${heading(slide)}<div class="pivot-products">${slide.products.map(product => `<section class="pivot-product"><div class="pivot-card">${eyebrow(product.name)}<h3>${escape(product.title)}</h3><dl>${product.platforms.map(([label, description]) => `<div><dt>${escape(label)}</dt><dd>${escape(description)}</dd></div>`).join('')}</dl></div></section>`).join('')}</div>`;
    case 'experience-switching': return `${heading(slide)}<div class="switching-options">${slide.options.map((option, i) => `<section class="switching-option"><h3><span>${String(i + 1).padStart(2, '0')}</span> ${escape(option.title)}</h3><p class="switching-description">${escape(option.description)}</p><div class="switching-detail">${picture(slide.media[i], 'switching-phone')}<div class="switching-tradeoffs"><section>${eyebrow('Benefits')}<ul>${option.benefits.map(item => `<li>${escape(item)}</li>`).join('')}</ul></section><section>${eyebrow('Trade-offs')}<ul>${option.tradeoffs.map(item => `<li>${escape(item)}</li>`).join('')}</ul></section></div></div></section>`).join('')}</div>`;
    case 'homepage-priorities': return `<div class="slide-heading">${eyebrow(slide.chapter)}<h1>${escape(slide.title)}</h1><div class="homepage-intro">${slide.subtitle.split('\n\n').map(paragraph => `<p class="subtitle">${escape(paragraph)}</p>`).join('')}</div></div><div class="homepage-priorities">${picture('home', 'homepage-phone')}<ol class="homepage-notes">${slide.points.map((point, i) => `<li><span class="homepage-note-number">${String(i + 1).padStart(2, '0')}</span><div><h3>${escape(point.title)}</h3><p>${escape(point.body)}</p></div></li>`).join('')}</ol></div>`;
    case 'ai-foundations': return `${heading(slide)}<div class="ai-foundations-grid">${slide.points.map((point, i) => `<section class="ai-foundation-card">${eyebrow(`${String(i + 1).padStart(2, '0')} / ${point.eyebrow}`)}<h3>${escape(point.title)}</h3><p class="ai-foundation-body">${escape(point.body)}</p></section>`).join('')}</div>`;
    case 'personas': return `${heading(slide)}<p class="persona-description">${escape(slide.description)}</p>${renderPersonaExplorer(slide, assets, escape)}`;
    case 'cards': return `${heading(slide)}${renderCardExplorer()}`;
    case 'card-families': return `<h1 class="family-title">${escape(slide.title)}</h1><div class="card-families">${slide.families.map((family, row) => `<section class="card-family"><div class="family-copy"><h3>${escape(family.title)}</h3><p>${escape(family.description).replace(escape(family.emphasis), `<strong>${escape(family.emphasis)}</strong>`)}</p></div><div class="family-cards">${slide.media.slice(row * 3, row * 3 + 3).map(id => `<figure class="family-card"><div class="picture"><img src="${escape(assets[id].src)}" alt="${escape(assets[id].alt)}" width="${assets[id].width}" height="${assets[id].height}" draggable="false"></div></figure>`).join('')}</div></section>`).join('')}</div>`;
    case 'card-reveal': return `<div class="reveal-viewport"><div class="reveal-grid">${Array.from({ length: 5 }, (_, column) => `<div class="reveal-column">${slide.media.filter((_, i) => (slide.columnOverrides?.[i] ?? i % 5) === column).map(id => `<figure class="reveal-card"><img src="${escape(assets[id].src)}" alt="${escape(assets[id].alt)}" width="${assets[id].width}" height="${assets[id].height}" loading="lazy"></figure>`).join('')}</div>`).join('')}</div></div>`;
    case 'research': return `${heading(slide)}<div class="research-themes">${slide.themes.map(theme => `<section><h3>${researchIcon(theme.icon)}${escape(theme.title)}</h3><p>${escape(theme.question)}</p></section>`).join('')}</div><table class="research-findings"><thead><tr><th scope="col">User concern</th><th scope="col">Information needed</th><th scope="col">Design implication</th></tr></thead><tbody>${slide.findings.map(finding => `<tr><th scope="row">${escape(finding.concern)}</th><td><div class="research-tags">${finding.information.map(item => `<span>${escape(item)}</span>`).join('')}</div></td><td>${escape(finding.implication)}</td></tr>`).join('')}</tbody></table>`;
    case 'statement': return `<div class="statement-copy">${eyebrow(slide.chapter)}<h1>${escape(slide.title)}</h1>${slide.subtitle ? `<p class="subtitle">${escape(slide.subtitle)}</p>` : ''}</div>${slide.pointsHeading ? `<section class="statement-strategy"><h2>${escape(slide.pointsHeading)}</h2>${points(slide.points, 'three statement-points')}</section>` : points(slide.points, 'three statement-points')}`;
    case 'opportunity': return `<div class="project-setup-copy">${eyebrow(slide.eyebrow || slide.chapter)}<h1>The real work<br>shouldn't have to wait.</h1><p class="subtitle">${escape(slide.subtitle)}</p><div class="project-setup-barriers">${slide.points.map((point, i) => `<section><p class="eyebrow">${String(i + 1).padStart(2, '0')} / Barrier</p><h3>${escape(point.title)}</h3><p>${escape(point.body)}</p></section>`).join('')}</div></div><figure class="project-setup-phone"><svg viewBox="0 0 822 1676" role="img" aria-label="TruScope project setup, guiding users to upload drawings, invite their team, and pin their first issue."><defs><mask id="presentation-project-setup-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="822" height="1676"><rect x="42" y="34" width="738" height="1608" rx="126" fill="white"/><rect x="316" y="59" width="191" height="68" rx="34" fill="black"/></mask></defs><image href="${assets.projectSetupPhone.src}" width="822" height="1676"/><image href="${assets.projectSetupScreen.src}" x="42" y="34" width="738" height="1608" preserveAspectRatio="none" mask="url(#presentation-project-setup-mask)"/></svg></figure>`;
    case 'gate': return `${heading(slide)}${flow(slide.flow, 'gate-flow')}${points(slide.points, 'two compact')}`;
    case 'filter': return `${heading(slide)}<div class="filter-layout"><div class="input-stack">${slide.flow.map(item => `<span>${escape(item)}</span>`).join('')}</div><div class="filter-center"><span>→</span><strong>Curate.<br>Synthesize.<br>Decide.</strong><span>→</span></div><div class="brief-paper">${eyebrow('Structured brief')}<span>The problem</span><span>The constraints</span><span>The experience</span><span>The exceptions</span></div></div>`;
    case 'inputs': return `${heading(slide)}<div class="inputs-grid"><div>${eyebrow('01 / Plain text')}<div class="text-sample"><span># Context</span><span># Requirements</span><span># Constraints</span><span># Edge cases</span></div><p>${escape(slide.points[0].body)}</p></div><div>${eyebrow('02 / Spatial relationships')}<div class="relationship-diagram"><span>Project</span><div><span>Drawings</span><span>Work items</span></div><span>Shared context</span></div><p>${escape(slide.points[1].body)}</p></div></div>`;
    case 'practice': return `${heading(slide)}<div class="practice-layout"><div class="practice-number">${escape(slide.big)}<small>approximate example</small></div>${points(slide.points)}</div>`;
    case 'overnight': return `${heading(slide)}${flow(slide.flow)}<div class="overnight-result"><strong>${escape(slide.big)}</strong>${points(slide.points)}</div>`;
    case 'flow': return `${heading(slide)}${flow(slide.flow)}${points(slide.points, 'two compact')}`;
    case 'loop': return `<div class="statement-copy">${eyebrow('From design intent to implementation')}<h1>${escape(slide.title)}</h1><p class="subtitle">${escape(slide.subtitle)}</p></div>${flow(slide.flow, 'loop-flow')}`;
    case 'comparison': return `${heading(slide)}${points(slide.points, 'three alternatives')}<p class="takeaway">Select once. Keep the ability to intervene.</p>`;
    case 'demo': return `${heading(slide)}${demo(slide, step, still)}`;
    case 'iteration': return `${heading(slide)}<div class="iteration-grid">${points(slide.points)}${media('preview', 'Final interaction / clear step transition', still)}</div>`;
    case 'manual': return `<div class="manual-copy">${heading(slide)}${points(slide.points)}${flow(slide.flow)}</div>${picture('manual', 'manual-page')}`;
    case 'workflow': return `${heading(slide)}<div class="workflow-entities">${slide.points.map((item, i) => `<section><div class="entity-top"><span>${String(i + 1).padStart(2, '0')}</span>${i < 4 ? '<span aria-hidden="true">→</span>' : ''}</div><h3>${escape(item.title)}</h3><p>${escape(item.body)}</p></section>`).join('')}</div><div class="context-line"><span>Source manual</span><span>Project context</span><span>Reviewable work</span></div>`;
    case 'matrix': return `${heading(slide)}<table class="principle-matrix"><thead><tr><th>Design principle</th><th>Sheet extraction</th><th>Manual import</th></tr></thead><tbody>${slide.rows.map(row => `<tr>${row.map((cell, i) => i === 0 ? `<th scope="row">${escape(cell)}</th>` : `<td>${escape(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    case 'qa': return `${heading(slide)}<div class="qa-gallery">${slide.media.map((id, i) => `<section>${picture(id)}<span>${String(i + 1).padStart(2, '0')}</span><h3>${escape(slide.points[i].title)}</h3><p>${escape(slide.points[i].body)}</p></section>`).join('')}</div>`;
    case 'results': return `${heading(slide)}<div class="metrics results-metrics">${slide.points.map(item => `<div><strong>${item.title}</strong><p>${escape(item.body)}</p></div>`).join('')}</div><div class="result-note">${eyebrow('What validation changed')}<p>Extraction. Correction. Transitions.<br>Test findings shaped the final experience.</p></div>`;
    case 'tree': return `<div class="tree-copy">${heading(slide)}<p class="large-note">Context that compounds.<br>Judgment that stays human.</p></div><div class="repository">${eyebrow('Example structure')}<h3>tidalhaus-design-intelligence/</h3><ul>${slide.folders.map((folder, i) => `<li><span>${i === 0 ? '◇' : '└'}</span>${escape(folder)}</li>`).join('')}</ul></div>`;
    case 'instructions': return `<div class="instruction-copy">${heading(slide)}<div class="instruction-principle">Reduce cognitive load.<br>Automate predictable work.<br>Preserve human control.</div></div><div class="code-paper"><div class="file-tab">CLAUDE.md <span>Example excerpt</span></div><pre>${escape(slide.code)}</pre></div>`;
    case 'maturity': return `${heading(slide)}<div class="maturity-levels">${slide.points.map((item, i) => `<section><span class="level-number">0${i + 1}</span><div class="level-bar"></div><h3>${escape(item.title)}</h3><p>${escape(item.body)}</p></section>`).join('')}</div>`;
    case 'sources': return `${heading(slide)}<div class="sources-top">${slide.points.map(item => `<div><h3>${escape(item.title)}</h3><p>${escape(item.body)}</p></div>`).join('')}</div><div class="sources-lines" aria-hidden="true">↓</div><div class="partner">AI design partner<span>Claude Code / Codex</span></div><p class="activities">Research <span>·</span> Design <span>·</span> Prototype <span>·</span> Evaluate</p>`;
    case 'skills': return `${heading(slide)}${points(slide.points, 'three skill-primary')}<div class="skill-secondary">${slide.secondary.map(item => `<span>${escape(item)}</span>`).join('')}</div>`;
    case 'workflow-comparison': return `<div class="workflow-copy">${heading(slide)}<p class="large-note">Less repetitive work.<br>More exploration.<br>Earlier quality checks.</p></div><table class="workflow-table"><thead><tr><th>Previous workflow</th><th>AI-first workflow</th></tr></thead><tbody>${slide.rows.map((row, i) => `<tr><td><span>0${i + 1}</span>${escape(row[0])}</td><td>${escape(row[1])}</td></tr>`).join('')}</tbody></table>`;
    case 'career': return `${heading(slide)}<div class="career-grid">${slide.media.map((id, i) => `<section>${picture(id)}<h3>${escape(slide.points[i].title)}</h3><p>${escape(slide.points[i].body)}</p></section>`).join('')}</div>`;
    case 'close': return `<div class="close-top">${eyebrow('A reflection on TruScope')}<span class="close-mark" aria-hidden="true">↗</span></div><h1>${escape(slide.title)}</h1><p class="subtitle">${escape(slide.subtitle)}</p><div class="close-reflection">${points(slide.points)}</div>`;
    case 'appendix': return `${heading(slide)}<div class="appendix-grid">${picture(slide.media[0])}${points(slide.points)}</div>`;
    case 'people': return `${heading(slide)}${points(slide.points, 'three people-points')}<p class="takeaway">Give people context and ownership.</p>`;
    default: return `${heading(slide)}${points(slide.points)}`;
  }
}
function frame(slide, html, extra = '') {
  return `<article class="slide layout-${slide.layout} ${slide.dark ? 'dark' : ''} ${extra}" data-slide-id="${slide.id}" aria-label="Slide ${slide.id}: ${escape(slide.title)}">${slide.layout === 'cover' && !staticView ? '<canvas class="cover-helix" aria-hidden="true"></canvas>' : ''}<div class="slide-frame"><div class="slide-content">${html}</div></div></article>`;
}
function groupContent(ids, step) {
  const items = ids.map(findSlide);
  const titles = {
    '08A': 'Explore cheaply. Invest with conviction.',
    '08E': 'Make the idea tangible. Then challenge it.',
    '08H': 'Keep the conversation moving through delivery.',
    '18A': 'Build context that carries into the next decision.',
    '18D': 'Make the foundations usable, not just visible.',
  };
  return `<div class="slide-heading">${eyebrow(items[0].chapter)}<h1>${titles[ids[0]]}</h1></div><div class="group-stages stages-${ids.length}">${items.map((slide, i) => `<section class="group-stage ${i <= step ? 'revealed' : ''} ${i === step ? 'active' : ''}" aria-hidden="${i > step}"><span class="group-stage-id">${escape(slide.id)}</span><h3>${escape(slide.title)}</h3><p>${escape(slide.subtitle || slide.points?.[0]?.body || '')}</p>${slide.big ? `<strong>${escape(slide.big)}</strong>` : ''}${slide.status ? `<small>${escape(slide.status)}</small>` : ''}</section>`).join('')}</div><div class="group-progress" aria-label="Build ${step + 1} of ${ids.length}">${ids.map((id, i) => `<span class="${i <= step ? 'complete' : ''}">${escape(id)}</span>`).join('<i aria-hidden="true"></i>')}</div><p class="group-note">${ids[0].startsWith('18') ? 'Example structures and proposed capabilities. Human judgment remains central.' : 'Evolving, candidate-reported practice. Illustrative process; product evidence follows.'}</p>`;
}
function updateURL(replace = true) {
  const url = new URL(location.href);
  url.searchParams.set('mode', mode);
  url.hash = `${activeId()}${group().length === 1 && build ? '/' + build : ''}`;
  history[replace ? 'replaceState' : 'pushState']({}, '', url);
}
function loadLocation() {
  mode = new URLSearchParams(location.search).get('mode') === 'review' ? 'review' : 'live';
  const [id, step] = location.hash.slice(1).split('/');
  const requested = findSlide(id) ? id : '01';
  if (!routes().some(ids => ids.includes(requested))) mode = 'review';
  index = routes().findIndex(ids => ids.includes(requested));
  build = group().length > 1 ? group().indexOf(requested) : Math.max(0, Math.min(Number(step) || 0, totalBuilds() - 1));
}
function render() {
  stopMotion();
  stopCardExplorer();
  stopPersonaExplorers();
  stopSheetGalleries();
  document.querySelectorAll('video').forEach(video => video.pause());
  const ids = group();
  const slide = findSlide(ids[0]);
  $('#stage').innerHTML = ids.length > 1 ? frame({ ...slide, layout: 'group', dark: false, id: activeId() }, groupContent(ids, build)) : frame(slide, content(slide, build));
  $('#counter').textContent = `${String(index + 1).padStart(2, '0')} / ${routes().length}`;
  $('#chapter-label').textContent = slide.chapter;
  $('#overview-label').textContent = findSlide(activeId()).chapter;
  $('#overview-button').setAttribute('aria-label', `Open overview — ${findSlide(activeId()).chapter}`);
  $('#build-label').textContent = totalBuilds() > 1 ? `${build + 1} / ${totalBuilds()} builds` : `ID ${slide.id}`;
  $('#previous').disabled = index === 0 && build === 0;
  $('#next').disabled = index === routes().length - 1 && build === totalBuilds() - 1;
  document.title = `${findSlide(activeId()).title} — Marcel Rosa × Deel`;
  updateURL();
  bindMedia();
  stopMotion = revealSlide($('#stage .slide'), ids.length > 1);
  stopCardExplorer = initCardExplorer($('#stage'));
  stopPersonaExplorers = initPersonaExplorers($('#stage'), assets);
  stopSheetGalleries = initSheetGalleries($('#stage'));
  for (const offset of [-1, 1]) {
    const neighbor = routes()[index + offset];
    if (neighbor) for (const id of findSlide(neighbor[0]).media || []) { const image = new Image(); image.src = assets[id].src; }
  }
}
function move(direction) {
  if (direction > 0) {
    if (build + 1 < totalBuilds()) build++;
    else if (index + 1 < routes().length) { index++; build = 0; }
    else return;
  } else if (build > 0) build--;
  else if (index > 0) { index--; build = totalBuilds() - 1; }
  else return;
  render();
}
function bindMedia() {
  stopSheetStack();
  stopSheetStack = initSheetStack(document);
  stopCoverMotion();
  stopCoverMotion = initCoverMotion(document);
  document.querySelectorAll('.media').forEach(figure => {
    const video = figure.querySelector('video');
    const stillButton = figure.querySelector('[data-media="still"]');
    const showStill = show => {
      if (show) video.pause();
      figure.classList.toggle('show-still', show);
      stillButton.setAttribute('aria-pressed', String(show));
      stillButton.textContent = show ? 'Show video' : 'Show still';
    };
    if (reduced.matches) showStill(true);
    video.addEventListener('error', () => { showStill(true); $('#announcement').textContent = 'The video could not load. Its original still is shown.'; });
    video.querySelector('source').addEventListener('error', () => showStill(true));
    figure.querySelector('[data-media="replay"]').addEventListener('click', () => { showStill(false); video.currentTime = 0; video.play().catch(() => showStill(true)); });
    stillButton.addEventListener('click', () => showStill(!figure.classList.contains('show-still')));
  });
}
function overview() {
  const query = $('#slide-search').value.toLowerCase();
  $('#overview-grid').innerHTML = slides.filter(slide => `${slide.id} ${slide.title} ${slide.chapter}`.toLowerCase().includes(query)).map(slide => `<button class="overview-item ${slide.id === activeId() ? 'selected' : ''}" data-go="${slide.id}" ${slide.id === activeId() ? 'aria-current="step"' : ''}><span>${escape(slide.id)} <small>${escape(slide.chapter)}</small></span><strong>${escape(slide.title)}</strong><em>${liveRoute.some(ids => ids.includes(slide.id)) ? 'Live + review' : 'Review / Q&A'}</em></button>`).join('');
}
function toggleOverview() {
  if ($('#overview').open) $('#overview').close();
  else { $('#slide-search').value = ''; overview(); $('#overview').showModal(); $('#slide-search').focus(); }
}
function toggleControls() {
  controlsHidden = !controlsHidden;
  document.body.classList.toggle('controls-hidden', controlsHidden);
  $('#show-controls').hidden = !controlsHidden;
}
async function fullscreen() {
  try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
  catch { $('#announcement').textContent = 'Fullscreen is unavailable in this browser. Use the browser’s fullscreen command.'; }
}
function renderStatic() {
  document.body.classList.add('print-view');
  $('#stage').innerHTML = slides.map(slide => frame(slide, content(slide, 0, true))).join('');
  const link = document.createElement('a');
  link.className = 'print-instructions';
  link.href = '?mode=review';
  link.textContent = 'Static review · 41 slides · Print / Save as PDF using your browser · Return to presentation';
  document.body.prepend(link);
}
if (staticView) renderStatic();
else if (scrollView) initScrollView({ slides, assets, frame, content, heading, media, escape, bindMedia });
else {
  loadLocation(); render();
  $('#next').addEventListener('click', () => move(1));
  $('#previous').addEventListener('click', () => move(-1));
  $('#overview-button').addEventListener('click', toggleOverview);
  $('#close-overview').addEventListener('click', () => $('#overview').close());
  $('#slide-search').addEventListener('input', overview);
  $('#fullscreen-button').addEventListener('click', fullscreen);
  $('#show-controls').addEventListener('click', toggleControls);
  document.addEventListener('click', event => {
    const go = event.target.closest('[data-go]');
    const step = event.target.closest('[data-step]');
    if (go) {
      const id = go.dataset.go;
      if (!routes().some(ids => ids.includes(id))) mode = 'review';
      index = routes().findIndex(ids => ids.includes(id));
      build = group().length > 1 ? group().indexOf(id) : 0;
      $('#overview').close(); render(); $('#stage').focus();
    }
    if (step) { build = Number(step.dataset.step); render(); }
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input, textarea, select, video, [contenteditable="true"]')) return;
    if ($('#overview').open) return;
    if (event.code === 'Space' && event.target.closest('button,a')) return;
    if (['ArrowRight', 'PageDown', 'Space'].includes(event.code)) { event.preventDefault(); move(1); }
    else if (['ArrowLeft', 'PageUp'].includes(event.code)) { event.preventDefault(); move(-1); }
    else if (event.code === 'Home') { event.preventDefault(); index = 0; build = 0; render(); }
    else if (event.code === 'End') { event.preventDefault(); index = routes().length - 1; build = totalBuilds() - 1; render(); }
    else if (event.code === 'KeyO') toggleOverview();
    else if (event.code === 'KeyF') fullscreen();
    else if (event.code === 'KeyH' || (event.code === 'Escape' && controlsHidden)) toggleControls();
  });
  window.addEventListener('hashchange', () => { loadLocation(); render(); });
  window.addEventListener('popstate', () => { loadLocation(); render(); });
  document.addEventListener('fullscreenchange', () => $('#fullscreen-button').setAttribute('aria-label', document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen'));
  reduced.addEventListener('change', () => { if (reduced.matches) stopMotion(); if (reduced.matches) document.querySelectorAll('.media').forEach(figure => { figure.querySelector('video').pause(); figure.classList.add('show-still'); figure.querySelector('[data-media="still"]').textContent = 'Show video'; figure.querySelector('[data-media="still"]').setAttribute('aria-pressed', 'true'); }); });
}
