const escape = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const phases = [
  ['Discovery', 'Curated context'],
  ['Exploration', '~2h prototypes'],
  ['Validation', '24–48h cycles'],
  ['Development', 'Live prototypes'],
  ['Release', 'Continuous iteration'],
];

// Positions show overlapping work across phases, not a calendar duration.
const activities = [
  [330, 150, 240, 'discovery', 'Curate research'],
  [576, 150, 240, 'design', 'Rough prototype'],
  [822, 150, 240, 'design', 'Validate extraction'],
  [1368, 150, 186, 'design', 'Test & refine'],
  [502, 205, 314, 'cross', 'Technical feasibility'],
  [948, 205, 360, 'design', 'High-fidelity prototype'],
  [1134, 260, 286, 'cross', 'Live handoff + build'],
  [446, 370, 240, 'discovery', 'Curate client insight'],
  [692, 370, 224, 'design', 'Rough prototype'],
  [922, 370, 240, 'design', 'Validate import'],
  [1382, 370, 172, 'design', 'Review & QA'],
  [586, 425, 314, 'cross', 'Scope & align'],
  [1066, 425, 306, 'design', 'High-fidelity prototype'],
  [1208, 480, 286, 'cross', 'Live handoff + build'],
  [576, 590, 594, 'cross', 'Overnight feedback · AI-assisted synthesis'],
  [1068, 645, 492, 'cross', 'Continuous design–engineering iteration'],
];

export function renderInitiativeTimeline() {
  return `<figure class="initiative-timeline">
    <svg viewBox="0 0 1600 760" preserveAspectRatio="xMinYMin meet" role="img" aria-label="Parallel product initiatives from discovery to release">
      <desc>Sheet extraction and task and inspection import progress through discovery, exploration, validation, development and release. Shared interaction patterns connect the initiatives. Overnight feedback, AI-assisted synthesis and continuous design–engineering iteration support both tracks.</desc>
      <rect class="timeline-panel" width="1600" height="760" rx="26"/>
      ${phases.map(([title, subtitle], index) => `<text class="timeline-phase" x="${453 + index * 246}" y="62" text-anchor="middle">${escape(title)}</text><text class="timeline-phase-detail" x="${453 + index * 246}" y="96" text-anchor="middle">${escape(subtitle)}</text>`).join('')}
      <path class="timeline-rule" d="M24 130H1560 M24 350H1560 M24 570H1560"/>
      ${Array.from({ length: 6 }, (_, index) => `<path class="timeline-guide" d="M${330 + index * 246} 130V570"/>`).join('')}
      <text class="timeline-track" x="30" y="178"><tspan x="30">01 / SHEET</tspan><tspan x="30" dy="31">EXTRACTION</tspan></text>
      <text class="timeline-track" x="30" y="398"><tspan x="30">02 / TASK &amp;</tspan><tspan x="30" dy="31">INSPECTION IMPORT</tspan></text>
      <text class="timeline-track timeline-collaboration" x="30" y="622"><tspan x="30">CONTINUOUS</tspan><tspan x="30" dy="29">COLLABORATION</tspan></text>
      <path class="timeline-connection" d="M976 260V330H1044V364"/>
      <text class="timeline-phase-detail" x="1060" y="330">Shared interaction patterns</text>
      ${activities.map(([x, y, width, category, label]) => `<g><rect class="timeline-${category}" x="${x}" y="${y}" width="${width}" height="46" rx="9"/><text class="timeline-activity" x="${x + width / 2}" y="${y + 30}" text-anchor="middle">${escape(label)}</text></g>`).join('')}
      ${[['discovery', 'Customer discovery'], ['cross', 'Cross-functional work'], ['design', 'Design & validation']].map(([category, label], index) => `<rect class="timeline-${category}" x="${30 + index * 382}" y="720" width="20" height="20" rx="4"/><text class="timeline-legend" x="${62 + index * 382}" y="738">${escape(label)}</text>`).join('')}
    </svg>
  </figure>`;
}
