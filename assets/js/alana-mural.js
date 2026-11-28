import muralSource from '../img/alana-ds/mural-recolored.svg?raw';

const svgNamespace = 'http://www.w3.org/2000/svg';

// Original top-level paint order: backgrounds first, then overlapping artwork.
// A background and its character share a displacement, without clipping details
// such as the pencil, balloon, speech bubble, or astronaut helmet to a rectangle.
const pieceForLayer = [4, 6, 7, 8, 9, 10, 3, 5, 2, 1, 2, 3, 4, 5, 7, 10, 6, 8, 9];
const entrances = [
  [-1, -.25], [-.8, .7], [-.35, -1], [-.25, 1], [.25, -1],
  [.3, 1], [1, -.6], [1, .15], [1, -.15], [.8, 1],
];

export function mountMuralAssembly(preference) {
  const figure = document.querySelector('.mural-assembly');
  if (!figure) return;

  const canvas = figure.querySelector('.mural-canvas');
  const originalImage = canvas.querySelector('img');
  const svg = new DOMParser().parseFromString(muralSource, 'image/svg+xml').documentElement;
  if (svg.localName !== 'svg') return;

  svg.id = 'alana-mural-art';
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', originalImage.alt);
  svg.querySelector('style').textContent = svg.querySelector('style').textContent
    .replace(/\.st\d+\b/g, (selector) => `#alana-mural-art ${selector}`);

  const layers = [...svg.children].filter((element) => element.localName !== 'defs');
  if (layers.length !== pieceForLayer.length) return;

  const pieces = layers.map((layer, index) => {
    const wrapper = document.createElementNS(svgNamespace, 'g');
    wrapper.dataset.muralPiece = String(pieceForLayer[index]);
    layer.replaceWith(wrapper);
    wrapper.append(layer);
    return wrapper;
  });

  originalImage.loading = 'eager';
  const clamp = (value) => Math.max(0, Math.min(1, value));
  let frame = 0;

  function render() {
    frame = 0;
    const bounds = canvas.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    // Assemble while entering the viewport; every position is reversible.
    const progress = preference.matches ? 1
      : clamp((viewportHeight * .9 - bounds.top) / (viewportHeight * .52));
    const assembled = progress === 1;
    const artwork = assembled ? originalImage : svg;
    if (canvas.firstElementChild !== artwork) canvas.replaceChildren(artwork);
    figure.dataset.state = assembled ? 'assembled' : progress === 0 ? 'waiting' : 'assembling';
    if (assembled || !bounds.width) return;

    const unitsPerPixel = 8192 / bounds.width;
    pieces.forEach((piece) => {
      const index = Number(piece.dataset.muralPiece) - 1;
      const localProgress = clamp((progress - index * .018) / .838);
      const remaining = (1 - localProgress) ** 2;
      const [directionX, directionY] = entrances[index];
      const x = directionX * window.innerWidth * unitsPerPixel * remaining;
      const y = directionY * viewportHeight * unitsPerPixel * remaining;
      piece.setAttribute('transform', `translate(${x} ${y})`);
      piece.setAttribute('opacity', String(clamp(localProgress / .2)));
    });
  }

  function scheduleRender() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  window.addEventListener('scroll', scheduleRender, { passive: true });
  window.addEventListener('resize', scheduleRender);
  preference.addEventListener('change', scheduleRender);
  // Keep the scroll mapping accurate when fonts or images above finish loading.
  const resizeObserver = new ResizeObserver(scheduleRender);
  resizeObserver.observe(document.body);
  resizeObserver.observe(canvas);
  render();
}
