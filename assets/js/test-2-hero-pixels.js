const clamp = (value) => Math.max(0, Math.min(1, value));
const smooth = (start, end, value) => {
  const t = clamp((value - start) / (end - start));
  return t * t * (3 - 2 * t);
};
const noise = (value) => {
  const seed = Math.sin(value * 127.1 + 311.7) * 43758.5453;
  return seed - Math.floor(seed);
};

export function initHeroPixels() {
  const source = document.querySelector('.t2-intro-cover');
  const sourceVideo = source?.querySelector('video');
  const destination = document.querySelector('.t2-summary-video');
  const track = document.querySelector('.t2-summary-media-track');
  if (!sourceVideo || !destination || !track) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const flight = document.createElement('canvas');
  const context = flight.getContext('2d');
  if (!context) return;
  flight.className = 't2-hero-flight';
  flight.setAttribute('aria-hidden', 'true');
  flight.hidden = true;
  document.body.append(flight);
  const front = document.createElement('canvas');
  const back = new Image();
  const frontPixels = document.createElement('canvas');
  const backPixels = document.createElement('canvas');
  const columns = 7;
  frontPixels.width = frontPixels.height = columns;
  backPixels.width = backPixels.height = columns;
  const formations = new Map();
  function growthFrames(sourceColumn) {
    if (formations.has(sourceColumn)) return formations.get(sourceColumn);
    const key = (column, row) => row * 32 + column;
    const cell = (id) => ({ column: id % 32, row: Math.floor(id / 32) });
    const neighbours = (id, diagonal = false) => {
      const { column, row } = cell(id);
      const offsets = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      if (diagonal) offsets.push([-1, -1], [1, -1], [-1, 1], [1, 1]);
      return offsets.map(([x, y]) => [column + x, row + y])
        .filter(([x, y]) => x >= 0 && x < sourceColumn + columns && y >= 0 && y < columns)
        .map(([x, y]) => key(x, y));
    };
    const allNeighbours = (id) => neighbours(id, true);
    const occupied = new Set();
    for (let row = 0; row < columns; row++) {
      for (let column = 0; column < columns; column++) occupied.add(key(sourceColumn + column, row));
    }
    const revealed = new Set();
    const visited = new Set(occupied);
    const frames = [];
    let time = 0;
    let growthTip = null;
    let burstRemaining = 0;
    const capture = () => frames.push({ time, cells: [...occupied].map((id) => ({
      ...cell(id), destination: sourceColumn ? cell(id).column < columns : revealed.has(id),
      exposedSides: 4 - neighbours(id).filter((neighbour) => occupied.has(neighbour)).length,
    })) });
    const connected = () => {
      const reached = new Set();
      const queue = [occupied.values().next().value];
      while (queue.length) {
        const id = queue.pop();
        if (reached.has(id)) continue;
        reached.add(id);
        for (const neighbour of allNeighbours(id)) {
          if (occupied.has(neighbour) && !reached.has(neighbour)) queue.push(neighbour);
        }
      }
      return reached.size === occupied.size;
    };
    capture();
    // Several neighbouring edges grow at different rates. Keep the body connected
    // and its area constant, without a prescribed route or a floating particle.
    for (let step = 0; step < (sourceColumn || columns) * columns; step++) {
      if (!sourceColumn) {
        const frontier = revealed.size ? [...new Set([...revealed].flatMap(allNeighbours))] : [key(3, 3)];
        const next = frontier.filter((id) => !revealed.has(id))
          .sort((a, b) => noise(a + step * 11) - noise(b + step * 11))[0];
        revealed.add(next);
      } else {
        const frontier = [...new Set([...occupied].flatMap(allNeighbours))]
          .filter((id) => !visited.has(id) && cell(id).column < sourceColumn);
        const score = (id) => {
          const position = cell(id);
          const touchingSides = neighbours(id).filter((other) => occupied.has(other)).length;
          // Nearby cells respond together in short, uneven bursts, then another
          // edge takes over. A curved bias avoids straight rows sweeping across.
          const branchRow = 3 + Math.sin(position.column * .8 + sourceColumn) * 1.6;
          const tipDistance = growthTip && burstRemaining > 0
            ? Math.hypot(position.column - growthTip.column, position.row - growthTip.row) : 0;
          const diagonalHop = noise(step * 13) > .65 && touchingSides === 0;
          return position.column * .24 + Math.abs(position.row - branchRow) * .32
            + tipDistance * .9 + noise(id + step * 19) * 2.4
            - touchingSides * .28 - (diagonalHop ? 2.4 : 0);
        };
        frontier.sort((a, b) => score(a) - score(b));
        let advanced = false;
        for (const next of frontier) {
          occupied.add(next);
          const trailing = [...occupied].filter((id) => id !== next && cell(id).column >= columns);
          const retreatScore = (id) => {
            const position = cell(id);
            const edge = 4 - neighbours(id).filter((other) => occupied.has(other)).length;
            const contour = Math.sin(position.column * 1.1 + position.row * .8 + step * .17);
            return position.column * .38 + edge * .9 + contour * 1.8
              + Math.abs(position.row - 3) * .25 + noise(id + step * 23) * 1.8;
          };
          trailing.sort((a, b) => retreatScore(b) - retreatScore(a));
          for (const previous of trailing) {
            occupied.delete(previous);
            if (connected()) { advanced = true; break; }
            occupied.add(previous);
          }
          if (advanced) {
            visited.add(next);
            growthTip = cell(next);
            break;
          }
          occupied.delete(next);
        }
        if (!advanced) break;
      }
      burstRemaining--;
      if (burstRemaining <= 0) {
        // A longer pause lets one branch settle before the next begins.
        time += 1.6 + noise(step * 7) * 1.8;
        burstRemaining = 2 + Math.floor(noise(step * 17) * 3);
        growthTip = null;
      } else {
        time += .3 + noise(step * 7) * .6;
      }
      capture();
    }
    for (const frame of frames) frame.time /= time || 1;
    formations.set(sourceColumn, frames);
    return frames;
  }
  let frame = 0;
  let flying = false;
  let viewportWidth = 0;
  let viewportHeight = 0;

  function hopOuterPixels(tiles, progress) {
    // Brief, held grid hops during travel only; all cells return before landing.
    if (progress < .19 || progress > .83) return;
    // Detached pixels and diagonal buds have separate, irregular rhythms.
    const beat = [.19, .28, .43, .54, .71].filter((point) => progress >= point).length - 1;
    const branchBeat = [.19, .34, .46, .63, .76].filter((point) => progress >= point).length - 1;
    const count = noise(beat * 29) > .5 ? 2 : 1;
    const candidates = tiles.filter((tile) => tile.cell.exposedSides >= 2)
      .sort((a, b) => noise(a.cell.column + a.cell.row * 17 + beat * 31)
        - noise(b.cell.column + b.cell.row * 17 + beat * 31));
    let hopped = 0;
    for (const tile of candidates) {
      const directions = [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, -2], [2, -2], [-2, 2], [2, 2]];
      directions.sort((a, b) => noise(a[0] + a[1] * 7 + beat * 13)
        - noise(b[0] + b[1] * 7 + beat * 13));
      for (const [dx, dy] of directions) {
        const x = tile.x + dx * tile.tileWidth;
        const y = tile.y + dy * tile.tileHeight;
        if (x < 0 || y < 120 || x + tile.tileWidth > innerWidth || y + tile.tileHeight > innerHeight - 16) continue;
        // A whole empty cell separates the detached pixel from its neighbours.
        const clear = tiles.every((other) => other === tile
          || x + tile.tileWidth * 2 <= other.x + 1
          || x >= other.x + other.tileWidth + tile.tileWidth - 1
          || y + tile.tileHeight * 2 <= other.y + 1
          || y >= other.y + other.tileHeight + tile.tileHeight - 1);
        if (!clear) continue;
        tile.x = x;
        tile.y = y;
        tile.exposedSides = 4;
        tile.detached = true;
        hopped++;
        break;
      }
      if (hopped === count) break;
    }
    // Hold a few diagonal landings with corner-only contact. Protect
    // their neighbours so later moves cannot erase the visible diagonal pair.
    const anchors = new Set();
    let diagonalLandings = 0;
    const branches = [...candidates].sort((a, b) => noise(a.cell.column + a.cell.row * 11 + branchBeat * 37)
      - noise(b.cell.column + b.cell.row * 11 + branchBeat * 37));
    const branchCount = 1 + Math.floor(noise(branchBeat * 41) * 3);
    for (const tile of branches) {
      if (tile.detached || anchors.has(tile)) continue;
      const directions = [[-1, -1], [1, 1], [-1, 1], [1, -1],
        [-2, -1], [2, 1], [-2, 1], [2, -1],
        [-1, -2], [1, 2], [-1, 2], [1, -2],
        [-2, -2], [2, 2], [-2, 2], [2, -2]];
      if (branchBeat % 2) directions.reverse();
      for (const [dx, dy] of directions) {
        const x = tile.x + dx * tile.tileWidth;
        const y = tile.y + dy * tile.tileHeight;
        if (x < 0 || y < 120 || x + tile.tileWidth > innerWidth || y + tile.tileHeight > innerHeight - 16) continue;
        const corners = [];
        const clear = tiles.every((other) => {
          if (other === tile) return true;
          const gapX = Math.max(other.x - x - tile.tileWidth, x - other.x - other.tileWidth);
          const gapY = Math.max(other.y - y - tile.tileHeight, y - other.y - other.tileHeight);
          if (other.detached) return gapX >= tile.tileWidth - 1 || gapY >= tile.tileHeight - 1;
          if (Math.abs(gapX) < 1 && Math.abs(gapY) < 1) corners.push(other);
          // Reject overlap and side-to-side contact, allowing only corners.
          return gapX > 1 || gapY > 1 || (gapX >= -1 && gapY >= -1);
        });
        if (!clear || !corners.length) continue;
        tile.x = x;
        tile.y = y;
        tile.exposedSides = 4;
        tile.diagonal = true;
        anchors.add(tile);
        for (const corner of corners) anchors.add(corner);
        diagonalLandings++;
        break;
      }
      if (diagonalLandings === branchCount) break;
    }
    // Removing a cell also exposes the edges of the pixels it leaves behind.
    for (const tile of tiles) {
      if (tile.exposedSides === 4) continue;
      const adjacent = tiles.filter((other) => other !== tile && (
        (Math.abs(other.y - tile.y) < 1 && Math.abs(Math.abs(other.x - tile.x) - tile.tileWidth) < 1)
        || (Math.abs(other.x - tile.x) < 1 && Math.abs(Math.abs(other.y - tile.y) - tile.tileHeight) < 1)
      )).length;
      tile.exposedSides = Math.max(tile.exposedSides, 4 - adjacent);
    }
  }

  function drawTile(image, pixels, tile, x, y, width, height, opacity, pixelation) {
    if (opacity <= 0) return;
    context.imageSmoothingEnabled = true;
    context.globalAlpha = opacity * (1 - pixelation);
    context.drawImage(image, tile.column * image.width / columns, tile.row * image.height / columns,
      image.width / columns, image.height / columns, x, y, width, height);
    if (pixelation > 0) {
      context.imageSmoothingEnabled = false;
      context.globalAlpha = opacity * pixelation;
      context.drawImage(pixels, tile.column, tile.row, 1, 1, x, y, width, height);
    }
  }

  function update() {
    frame = 0;
    const enabled = !reduced.matches && sourceVideo.readyState >= 2 && back.complete && back.naturalWidth > 0
      && destination.closest('.t2-summary').hasAttribute('data-scroll-video');
    if (!enabled) {
      flight.hidden = true;
      source.removeAttribute('data-flight-away');
      destination.removeAttribute('data-flight-pending');
      flying = false;
      return;
    }
    const from = source.getBoundingClientRect();
    const to = destination.getBoundingClientRect();
    const start = Math.max(0, scrollY + from.top - 120);
    const end = scrollY + track.getBoundingClientRect().top - 120;
    const progress = clamp((scrollY - start) / Math.max(1, end - start));
    const active = progress > 0 && progress < 1;
    source.toggleAttribute('data-flight-away', progress > 0);
    destination.toggleAttribute('data-flight-pending', progress < 1);
    flight.hidden = !active;
    if (!active) {
      flying = false;
      return;
    }
    if (!flying) {
      front.width = sourceVideo.videoWidth;
      front.height = sourceVideo.videoHeight;
      front.getContext('2d').drawImage(sourceVideo, 0, 0);
      frontPixels.getContext('2d').drawImage(front, 0, 0, columns, columns);
      flying = true;
    }
    if (viewportWidth !== innerWidth || viewportHeight !== innerHeight) {
      viewportWidth = innerWidth;
      viewportHeight = innerHeight;
      const dpr = Math.min(devicePixelRatio, 2);
      flight.width = Math.round(innerWidth * dpr);
      flight.height = Math.round(innerHeight * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    context.clearRect(0, 0, innerWidth, innerHeight);
    const pixelation = smooth(.02, .24, progress) * (1 - smooth(.78, .99, progress));
    const width = from.width / columns;
    const sourceColumn = from.left - to.left < width ? 0 : Math.max(columns, Math.round((from.left - to.left) / width));
    const frames = growthFrames(sourceColumn);
    const growth = smooth(.08, .92, progress);
    const formation = frames.findLast((frame) => frame.time <= growth) || frames[0];
    const tiles = formation.cells.map((cell) => {
      const atDestination = cell.destination;
      const tile = { column: atDestination ? cell.column : Math.max(0, Math.min(columns - 1, cell.column - sourceColumn)), row: cell.row };
      const tileWidth = (atDestination ? to.width : from.width) / columns;
      const tileHeight = (atDestination ? to.height : from.height) / columns;
      let x;
      if (atDestination) x = to.left + cell.column * tileWidth;
      else if (cell.column >= sourceColumn) x = from.left + (cell.column - sourceColumn) * tileWidth;
      else {
        // Fill the gutter with full-size neighbours so the chain stays connected.
        x = to.left + to.width + (cell.column - columns) * tileWidth;
      }
      const y = 120 + cell.row * tileHeight;
      return { cell, atDestination, tile, x, y, tileWidth, tileHeight, exposedSides: cell.exposedSides };
    });
    hopOuterPixels(tiles, progress);
    for (const { cell, atDestination, tile, x, y, tileWidth, tileHeight, exposedSides } of tiles) {
      drawTile(atDestination ? back : front, atDestination ? backPixels : frontPixels,
        tile, x, y, tileWidth + .3, tileHeight + .3, 1, pixelation);
      // Every exposed edge is pale; projecting tips are lightest. Blend back to
      // the untouched image as the pixels resolve at either end of the transition.
      if (exposedSides > 0) {
        context.fillStyle = '#fff';
        context.globalAlpha = pixelation * Math.min(.85,
          .42 + exposedSides * .1 + noise(cell.column + cell.row * 17) * .1);
        context.fillRect(x, y, tileWidth + .3, tileHeight + .3);
      }
    }
    context.globalAlpha = 1;
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  back.addEventListener('load', () => {
    backPixels.getContext('2d').drawImage(back, 0, 0, columns, columns);
    schedule();
  });
  back.src = destination.poster;
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('pageshow', schedule);
  sourceVideo.addEventListener('loadeddata', schedule);
  destination.addEventListener('loadedmetadata', schedule);
  reduced.addEventListener('change', schedule);
  new ResizeObserver(schedule).observe(track);
  document.fonts.ready.then(schedule);
  schedule();
}
