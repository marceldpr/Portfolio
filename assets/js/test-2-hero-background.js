// Render the hero background before the shared-image transition captures the page.
// This lightweight entry stays independent of the deferred case interactions.
(() => {
  function initHelix(reduced, canvas = document.querySelector('.t2-helix')) {
    const context = canvas?.getContext('2d');
    if (!context) return;
    let visible = false;
    let frame = 0;
    let lastDraw = 0;
    let elapsed = 0;
    let pointer = 0;
    let easedPointer = 0;
    function draw(time = 0) {
      frame = 0;
      const active = visible && !document.hidden && !reduced.matches;
      if (active) frame = requestAnimationFrame(draw);
      if (active && time - lastDraw < 32) return;
      if (active) elapsed += Math.min(64, time - lastDraw);
      lastDraw = time;
      easedPointer += (pointer - easedPointer) * .06;
      const width = 900, height = 1100;
      const ratio = Math.min(devicePixelRatio, 2);
      if (canvas.width !== width * ratio) {
        canvas.width = width * ratio;
        canvas.height = height * ratio;
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      const phase = reduced.matches ? 0 : elapsed * .00012 + scrollY * .00025 + easedPointer * .12;
      for (let row = -10; row < 115; row++) {
        const turn = row * .035 + phase;
        for (let col = 0; col < 50; col++) {
          const angle = col / 50 * Math.PI * 2;
          const radius = 210 + 42 * Math.cos(turn * 2);
          const x = 430 + Math.sin(turn) * 190 + Math.cos(angle) * radius;
          const y = 80 + row * 10 + Math.sin(angle) * 45;
          const depth = (Math.sin(angle) + 1) / 2;
          const size = 1 + depth * 2.2;
          context.fillStyle = `rgba(120,120,120,${.15 + depth * .45})`;
          context.beginPath();
          context.moveTo(x, y - size);
          context.lineTo(x + size, y);
          context.lineTo(x, y + size);
          context.lineTo(x - size, y);
          context.closePath();
          context.fill();
        }
      }
    }
    function sync() {
      cancelAnimationFrame(frame);
      frame = 0;
      if (reduced.matches) draw();
      else if (visible && !document.hidden) frame = requestAnimationFrame(draw);
    }
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(canvas);
    canvas.closest('section').addEventListener('pointermove', (event) => {
      pointer = (event.clientX / innerWidth - .5) * 2;
    }, { passive: true });
    document.addEventListener('visibilitychange', sync);
    reduced.addEventListener('change', sync);
    window.addEventListener('resize', sync, { passive: true });
    draw();
  }

  initHelix(matchMedia('(prefers-reduced-motion: reduce)'));
})();
