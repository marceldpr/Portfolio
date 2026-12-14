export function renderPersonaExplorer(slide, assets, escape) {
  const selected = assets[slide.media[0]];
  return `<div class="persona-explorer" data-persona-explorer><div class="persona-thumbnails" role="group" aria-label="Choose a persona">${slide.media.map((id, index) => {
    const asset = assets[id];
    return `<button type="button" class="persona-thumbnail" data-persona="${id}" aria-pressed="${index === 0}" aria-controls="persona-preview-${slide.id}"><span class="persona-portrait" aria-hidden="true"><img src="${escape(asset.src)}" alt="" width="2400" height="1500"></span><span><strong>${escape(asset.name)}</strong><small>${escape(asset.role)}</small></span></button>`;
  }).join('')}</div><figure class="persona-preview" id="persona-preview-${slide.id}" aria-live="polite"><img src="${escape(selected.src)}" alt="${escape(selected.alt)}" width="2400" height="1500"></figure></div>`;
}

export function initPersonaExplorers(root, assets) {
  const select = event => {
    const button = event.target.closest('[data-persona]');
    if (!button || !root.contains(button)) return;
    const explorer = button.closest('[data-persona-explorer]');
    const asset = assets[button.dataset.persona];
    if (!explorer || !asset) return;
    const image = explorer.querySelector('.persona-preview img');
    image.src = asset.src;
    image.alt = asset.alt;
    explorer.querySelectorAll('[data-persona]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  };
  root.addEventListener('click', select);
  return () => root.removeEventListener('click', select);
}
