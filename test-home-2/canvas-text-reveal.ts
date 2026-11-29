// Canvas equivalents of test-2-text-motion.js, for the folding paper texture.
const clamp = (value: number) => Math.max(0, Math.min(1, value));

function bezier(progress: number, x1: number, y1: number, x2: number, y2: number) {
  const sample = (t: number, a: number, b: number) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
  let low = 0;
  let high = 1;
  for (let step = 0; step < 16; step++) {
    const t = (low + high) / 2;
    if (sample(t, x1, x2) < progress) low = t;
    else high = t;
  }
  return sample((low + high) / 2, y1, y2);
}

export function copyRevealDuration(text: string, width: number, fontSize: number) {
  return Math.max(700, Math.min(text.length, width / (fontSize * .48)) / 23 * 1000);
}

export function paintRollingHeading(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, elapsed: number) {
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  let prefix = "";
  text.split(/\s+/).forEach((word, index) => {
    const progress = clamp((elapsed - index * 70) / 800);
    const eased = bezier(progress, .215, .61, .355, 1);
    const inkProgress = clamp((eased - .35) / .65);
    const left = x + ctx.measureText(prefix).width;
    const width = ctx.measureText(word).width;
    ctx.save();
    ctx.beginPath();
    ctx.rect(left - size * .04, y - size, width + size * .08, size * 1.24);
    ctx.clip();
    ctx.fillStyle = `rgb(${110 * (1 - inkProgress)} ${21 * (1 - inkProgress)} ${183 * (1 - inkProgress)})`;
    ctx.fillText(word, left, y + size * 1.32 * (1 - eased));
    ctx.restore();
    prefix += word + " ";
  });
  ctx.restore();
}

export function paintShimmerCopy(ctx: CanvasRenderingContext2D, text: string, x: number, y: number,
  width: number, size: number, elapsed: number, paper: string, duration = copyRevealDuration(text, width, size), ink = "#000000") {
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const progress = clamp((elapsed - 450) / duration);
  if (progress >= 1) ctx.fillStyle = ink;
  else {
    const shift = 2 * width * (1 - bezier(progress, .4, 0, .2, 1));
    const gradient = ctx.createLinearGradient(x - shift, 0, x - shift + width * 3, 0);
    for (const [stop, color] of [[0, ink], [.33, ink], [.42, "#6e15b7"], [.49, "#a1a1a1"], [.55, "#ffffff"], [.66, paper], [1, paper]] as const) {
      gradient.addColorStop(stop, color);
    }
    ctx.fillStyle = gradient;
  }
  ctx.fillText(text, x, y);
  ctx.restore();
}
